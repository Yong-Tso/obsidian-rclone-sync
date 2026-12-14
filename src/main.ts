import { FileSystemAdapter, Notice, Plugin, TAbstractFile } from "obsidian";
import { IgnoreManager } from "./ignore/ignoreManager";
import { formatDuration, formatSpeed } from "./rclone/progressParser";
import { AutoSyncScheduler } from "./sync/autoSyncScheduler";
import { SyncManager } from "./sync/syncManager";
import {
  DEFAULT_SETTINGS,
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
    await this.loadSettings();

    this.ignoreManager = new IgnoreManager(
      () => this.getVaultBasePath(),
      () => this.settings.ignoreFileName,
    );

    this.syncManager = new SyncManager({
      getSettings: () => this.settings,
      getVaultPath: () => this.getVaultBasePath(),
      getIgnoreFilePath: () => this.ignoreManager.getExistingPath(),
    });

    this.scheduler = new AutoSyncScheduler(() => this.settings, this.syncManager);

    // Ribbon button for manual sync
    this.ribbonIconEl = this.addRibbonIcon("refresh-cw", "Rclone: 立即同步", () => {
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

    // Register commands
    this.addCommand({
      id: "rclone-sync-now",
      name: "立即同步 (Sync Now)",
      callback: () => this.triggerSync("manual"),
    });

    this.addCommand({
      id: "rclone-open-progress",
      name: "查看同步进度与日志",
      callback: () => this.openProgressModal(),
    });

    this.addCommand({
      id: "rclone-cancel-sync",
      name: "取消当前同步",
      callback: () => {
        if (this.syncManager.cancelCurrentSync(true)) {
          new Notice("正在取消当前 Rclone 同步任务...");
        } else {
          new Notice("当前没有正在进行的同步任务");
        }
      },
    });

    this.addCommand({
      id: "rclone-dry-run",
      name: "干跑测试同步 (Dry Run)",
      callback: () => {
        this.triggerSync("manual", { dryRun: true });
        this.openProgressModal();
      },
    });

    this.addCommand({
      id: "rclone-bisync-resync",
      name: "执行 Bisync 初始化 (--resync)",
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
        new Notice("请先在 Rclone Sync 插件设置中配置远端路径 (Remote Path)。", 5000);
      }
      return;
    }
    this.syncManager.requestSync(trigger, options);
  }

  openProgressModal(): void {
    new SyncProgressModal(this.app, this.syncManager).open();
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.scheduler?.reconfigure();
  }

  private getVaultBasePath(): string {
    const adapter = this.app.vault.adapter;
    if (adapter instanceof FileSystemAdapter) {
      return adapter.getBasePath();
    }
    throw new Error("Rclone Sync 仅支持 Obsidian 桌面端本地文件仓库。");
  }

  private handleOverlap(event: OverlapEvent): void {
    // Auto triggers (interval / file-change) are handled silently without interrupting the user
    if (event.incomingTrigger !== "manual") {
      return;
    }

    const { progress, startedAt } = event.currentRun;
    const pctPart = progress.percentage !== null ? `${progress.percentage}%` : "扫描中";
    const speedPart = progress.speed > 0 ? ` · ${formatSpeed(progress.speed)}` : "";
    const elapsedPart = formatDuration((Date.now() - startedAt) / 1000);

    if (event.action === "queued") {
      new Notice(
        `同步正在进行中（${pctPart}${speedPart}，已耗时 ${elapsedPart}），已将本次请求加入队列，当前完成后自动再同步一次。点击底部状态栏可查看进度或取消。`,
        6500,
      );
    } else if (event.action === "already-queued") {
      new Notice(
        `同步正在进行中（${pctPart}${speedPart}），队列中已有 1 次待执行同步，请稍候。点击底部状态栏可查看进度或取消。`,
        5500,
      );
    }
  }

  private handleSyncComplete(result: SyncResult): void {
    const duration = (result.durationMs / 1000).toFixed(1);

    if (result.cancelled) {
      if (result.trigger === "manual") {
        new Notice("Rclone 同步已取消", 4000);
      }
      return;
    }

    if (!result.success) {
      const hint = result.needsBisyncResync
        ? "\n提示：首次使用 bisync 或异常中断后需执行「Bisync 初始化 (--resync)」。"
        : "";
      new Notice(
        `Rclone 同步失败：${result.errorMessage ?? "未知错误"}${hint}\n点击底部状态栏可查看详细日志。`,
        8000,
      );
      return;
    }

    const mode = this.settings.notificationMode;
    const shouldNotify =
      mode === "all" || (mode === "manual-and-errors" && result.trigger === "manual");

    if (shouldNotify) {
      const prefix = result.dryRun ? "Rclone 干跑测试完成" : "Rclone 同步完成";
      new Notice(
        `${prefix}（传输 ${result.finalProgress.transfers} 个文件，耗时 ${duration}s）`,
        4000,
      );
    }
  }
}
