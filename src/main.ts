import { FileSystemAdapter, getLanguage, Notice, Plugin, TAbstractFile } from "obsidian";
import { initLocaleFromLanguage, t } from "./i18n";
import { IgnoreManager } from "./ignore/ignoreManager";
import { formatDuration, formatSpeed } from "./rclone/progressParser";
import {
  DEVICE_SETTINGS_STORAGE_KEY,
  mergeLoadedSettings,
  splitSettings,
} from "./settingsStore";
import { AutoSyncScheduler } from "./sync/autoSyncScheduler";
import { SyncManager } from "./sync/syncManager";
import {
  DEFAULT_SETTINGS,
  LocalDeviceSettings,
  OverlapEvent,
  RclonePluginSettings,
  SyncResult,
  SyncRunOptions,
  SyncTrigger,
} from "./types";
import { SyncProgressModal } from "./ui/progressModal";
import { RcloneSettingTab } from "./ui/settingsTab";
import { SyncStatusBar } from "./ui/statusBar";

export default class RcloneSyncPlugin extends Plugin {
  settings: RclonePluginSettings = { ...DEFAULT_SETTINGS };
  ignoreManager!: IgnoreManager;
  syncManager!: SyncManager;
  private scheduler!: AutoSyncScheduler;
  private statusBar!: SyncStatusBar;
  private ribbonIconEl: HTMLElement | null = null;
  private unsubscribeSync: (() => void) | null = null;

  async onload(): Promise<void> {
    initLocaleFromLanguage(getLanguage());
    await this.loadSettings();

    this.ignoreManager = new IgnoreManager(
      () => this.getVaultBasePath(),
      () => this.settings.ignoreFileName,
      () => this.app.vault.configDir,
    );

    this.syncManager = new SyncManager({
      getSettings: () => this.settings,
      getVaultPath: () => this.getVaultBasePath(),
      getIgnoreFilePath: () => this.ignoreManager.getExistingPath(),
    });

    this.scheduler = new AutoSyncScheduler(
      () => this.settings,
      this.syncManager,
      () => this.app.vault.configDir,
    );

    // Ribbon button for manual sync
    this.ribbonIconEl = this.addRibbonIcon("refresh-cw", t("ribbon.syncNow"), () => {
      this.triggerSync("manual");
    });

    // Bottom status bar item
    const statusBarItemEl = this.addStatusBarItem();
    this.statusBar = new SyncStatusBar(statusBarItemEl, () => {
      this.openProgressModal();
    });

    // Subscribe UI & notifications to SyncManager events
    this.unsubscribeSync = this.syncManager.subscribe({
      onStateChange: (state, currentRun, pending) => {
        this.statusBar.update(state, currentRun, pending, this.syncManager.getLastResult());
        this.ribbonIconEl?.toggleClass("rclone-ribbon-syncing", state !== "idle");
      },
      onProgress: (progress, currentRun) => {
        this.statusBar.updateProgress(
          progress,
          this.syncManager.getPendingRequest(),
          currentRun.dryRun,
        );
      },
      onOverlap: (event) => this.handleOverlap(event),
      onSyncComplete: (result) => this.handleSyncComplete(result),
    });

    // Register commands (Obsidian automatically prefixes plugin ID and name)
    this.addCommand({
      id: "sync-now",
      name: t("cmd.syncNow"),
      callback: () => this.triggerSync("manual"),
    });

    this.addCommand({
      id: "open-progress",
      name: t("cmd.openProgress"),
      callback: () => this.openProgressModal(),
    });

    this.addCommand({
      id: "cancel-sync",
      name: t("cmd.cancelSync"),
      callback: () => {
        if (this.syncManager.cancelCurrentSync(true)) {
          new Notice(t("notice.cancelling"));
        } else {
          new Notice(t("notice.noActiveSync"));
        }
      },
    });

    this.addCommand({
      id: "dry-run",
      name: t("cmd.dryRun"),
      callback: () => {
        this.triggerSync("manual", { dryRun: true });
        this.openProgressModal();
      },
    });

    this.addCommand({
      id: "bisync-resync",
      name: t("cmd.bisyncResync"),
      callback: () => {
        this.triggerSync("manual", { mode: "bisync", resync: true });
        this.openProgressModal();
      },
    });

    // Settings tab
    this.addSettingTab(new RcloneSettingTab(this.app, this));

    // Register vault change listeners & start auto-sync only after workspace finishes loading
    this.app.workspace.onLayoutReady(() => {
      const onVaultChange = (file: TAbstractFile) => {
        this.scheduler.notifyFileChange(file.path);
      };
      this.registerEvent(this.app.vault.on("create", onVaultChange));
      this.registerEvent(this.app.vault.on("modify", onVaultChange));
      this.registerEvent(this.app.vault.on("delete", onVaultChange));
      this.registerEvent(this.app.vault.on("rename", onVaultChange));

      this.scheduler.start();
    });
  }

  onunload(): void {
    this.unsubscribeSync?.();
    this.unsubscribeSync = null;
    this.scheduler?.dispose();
    this.syncManager?.dispose();
  }

  triggerSync(trigger: SyncTrigger, options: SyncRunOptions = {}): void {
    if (!this.settings.remotePath.trim()) {
      if (trigger === "manual") {
        new Notice(t("notice.noRemotePath"), 5000);
      }
      return;
    }
    this.syncManager.requestSync(trigger, options);
  }

  openProgressModal(): void {
    new SyncProgressModal(this.app, this.syncManager).open();
  }

  async loadSettings(): Promise<void> {
    const rawShared = (await this.loadData()) as Partial<RclonePluginSettings> | null;
    const rawLocal = this.app.loadLocalStorage(
      DEVICE_SETTINGS_STORAGE_KEY,
    ) as Partial<LocalDeviceSettings> | null;

    const { settings, migratedLegacyLocalFields } = mergeLoadedSettings(rawShared, rawLocal);
    this.settings = settings;

    if (migratedLegacyLocalFields) {
      await this.saveSettings();
    }
  }

  async saveSettings(): Promise<void> {
    const { shared, local } = splitSettings(this.settings);
    this.app.saveLocalStorage(DEVICE_SETTINGS_STORAGE_KEY, local);
    await this.saveData(shared);
    this.scheduler?.reconfigure();
  }

  private getVaultBasePath(): string {
    const adapter = this.app.vault.adapter;
    if (adapter instanceof FileSystemAdapter) {
      return adapter.getBasePath();
    }
    throw new Error(t("notice.desktopOnly"));
  }

  private handleOverlap(event: OverlapEvent): void {
    // Auto triggers (interval / file-change) are handled silently without interrupting the user
    if (event.incomingTrigger !== "manual") {
      return;
    }

    const { progress, startedAt } = event.currentRun;
    const pct = progress.percentage !== null ? `${progress.percentage}%` : t("phase.scanningShort");
    const speed = progress.speed > 0 ? ` · ${formatSpeed(progress.speed)}` : "";
    const elapsed = formatDuration((Date.now() - startedAt) / 1000);

    if (event.action === "queued") {
      new Notice(t("notice.overlapQueued", { pct, speed, elapsed }), 6500);
    } else if (event.action === "already-queued") {
      new Notice(t("notice.overlapAlreadyQueued", { pct, speed }), 5500);
    }
  }

  private handleSyncComplete(result: SyncResult): void {
    const duration = (result.durationMs / 1000).toFixed(1);

    if (result.cancelled) {
      if (result.trigger === "manual") {
        new Notice(t("notice.syncCancelled"), 4000);
      }
      return;
    }

    if (!result.success) {
      const hint = result.needsBisyncResync ? t("notice.syncFailedResyncHint") : "";
      new Notice(
        t("notice.syncFailed", {
          error: result.errorMessage ?? t("error.unknown"),
          hint,
        }),
        8000,
      );
      return;
    }

    const mode = this.settings.notificationMode;
    const shouldNotify =
      mode === "all" || (mode === "manual-and-errors" && result.trigger === "manual");

    if (shouldNotify) {
      const key = result.dryRun ? "notice.dryRunDone" : "notice.syncDone";
      new Notice(
        t(key, {
          transfers: result.finalProgress.transfers,
          duration,
        }),
        4000,
      );
    }
  }
}
