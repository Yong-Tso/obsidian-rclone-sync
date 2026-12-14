import { App, Modal, Notice } from "obsidian";
import { t, TranslationKey } from "../i18n";
import { formatBytes, formatDuration, formatSpeed } from "../rclone/progressParser";
import { SyncManager } from "../sync/syncManager";
import { SyncLogEntry, SyncMode, SyncProgress, SyncTrigger } from "../types";

const MODE_KEYS: Record<SyncMode, TranslationKey> = {
  bisync: "mode.bisync",
  push: "mode.push",
  pull: "mode.pull",
};

const TRIGGER_KEYS: Record<SyncTrigger, TranslationKey> = {
  manual: "trigger.manual",
  interval: "trigger.interval",
  "file-change": "trigger.file-change",
  startup: "trigger.startup",
};

export class SyncProgressModal extends Modal {
  private unsubscribe: (() => void) | null = null;
  private elapsedTimer: number | null = null;

  private statusBadgeEl!: HTMLElement;
  private metaEl!: HTMLElement;
  private phaseEl!: HTMLElement;
  private pctEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private statsBytesEl!: HTMLElement;
  private statsFilesEl!: HTMLElement;
  private statsSpeedEl!: HTMLElement;
  private statsEtaEl!: HTMLElement;
  private transferringContainerEl!: HTMLElement;
  private pendingBannerEl!: HTMLElement;
  private resyncAlertEl!: HTMLElement;
  private actionsEl!: HTMLElement;
  private logListEl!: HTMLElement;

  constructor(
    app: App,
    private readonly syncManager: SyncManager,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("rclone-progress-modal");

    // Header
    const headerEl = contentEl.createDiv({ cls: "rclone-modal-header" });
    headerEl.createDiv({ cls: "rclone-modal-title", text: t("modal.title") });
    this.statusBadgeEl = headerEl.createSpan({ cls: "rclone-badge" });

    this.metaEl = contentEl.createDiv({ cls: "rclone-modal-meta" });

    // Pending queue banner
    this.pendingBannerEl = contentEl.createDiv({ cls: "rclone-banner rclone-banner-pending is-hidden" });

    // Bisync resync helper alert
    this.resyncAlertEl = contentEl.createDiv({ cls: "rclone-banner rclone-banner-warning is-hidden" });

    // Progress bar section
    const progressSection = contentEl.createDiv({ cls: "rclone-progress-section" });
    const progressLabelRow = progressSection.createDiv({ cls: "rclone-progress-label-row" });
    this.phaseEl = progressLabelRow.createSpan({ cls: "rclone-phase-text" });
    this.pctEl = progressLabelRow.createSpan({ cls: "rclone-pct-text" });

    const trackEl = progressSection.createDiv({ cls: "rclone-progress-track" });
    this.progressFillEl = trackEl.createDiv({ cls: "rclone-progress-fill" });

    // Stats grid
    const statsGrid = contentEl.createDiv({ cls: "rclone-stats-grid" });
    this.statsBytesEl = this.createStatCard(statsGrid, t("modal.statBytes"));
    this.statsFilesEl = this.createStatCard(statsGrid, t("modal.statFiles"));
    this.statsSpeedEl = this.createStatCard(statsGrid, t("modal.statSpeed"));
    this.statsEtaEl = this.createStatCard(statsGrid, t("modal.statEta"));

    // Active transferring files
    this.transferringContainerEl = contentEl.createDiv({ cls: "rclone-transferring-list is-hidden" });

    // Action buttons
    this.actionsEl = contentEl.createDiv({ cls: "rclone-actions-row" });

    // Logs section
    const logHeader = contentEl.createDiv({ cls: "rclone-log-header" });
    logHeader.createDiv({ cls: "rclone-log-title", text: t("modal.logsTitle") });
    const copyBtn = logHeader.createEl("button", {
      text: t("modal.copyLogs"),
      cls: "rclone-btn-small",
    });
    copyBtn.addEventListener("click", () => {
      const text = this.syncManager
        .getRecentLogs()
        .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] ${l.object ? `${l.object}: ` : ""}${l.message}`)
        .join("\n");
      void navigator.clipboard.writeText(text).then(() => {
        new Notice(t("notice.logsCopied"));
      });
    });

    this.logListEl = contentEl.createDiv({ cls: "rclone-log-list" });

    this.renderFull();

    this.unsubscribe = this.syncManager.subscribe({
      onStateChange: () => this.renderStateAndControls(),
      onProgress: (progress) => this.renderProgress(progress),
      onLog: (entry) => this.appendLogEntry(entry),
      onSyncComplete: () => this.renderStateAndControls(),
    });

    this.elapsedTimer = window.setInterval(() => {
      const run = this.syncManager.getCurrentRun();
      if (run) {
        this.renderProgress(run.progress);
      }
    }, 1000);
  }

  onClose(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.elapsedTimer !== null) {
      window.clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
    this.contentEl.empty();
  }

  private createStatCard(parent: HTMLElement, label: string): HTMLElement {
    const card = parent.createDiv({ cls: "rclone-stat-card" });
    card.createDiv({ cls: "rclone-stat-label", text: label });
    return card.createDiv({ cls: "rclone-stat-value", text: "-" });
  }

  private renderFull(): void {
    this.renderStateAndControls();
    this.logListEl.empty();
    const logs = this.syncManager.getRecentLogs();
    if (logs.length === 0) {
      this.logListEl.createDiv({ cls: "rclone-log-empty", text: t("modal.noLogs") });
    } else {
      for (const entry of logs) {
        this.appendLogEntry(entry, false);
      }
      this.logListEl.scrollTop = this.logListEl.scrollHeight;
    }
  }

  private renderStateAndControls(): void {
    const state = this.syncManager.getState();
    const currentRun = this.syncManager.getCurrentRun();
    const pending = this.syncManager.getPendingRequest();
    const lastResult = this.syncManager.getLastResult();

    // Badge & meta
    this.statusBadgeEl.className = "rclone-badge";
    if (state === "syncing" && currentRun) {
      this.statusBadgeEl.addClass("is-syncing");
      this.statusBadgeEl.setText(
        currentRun.dryRun ? t("modal.badgeDryRun") : t("modal.badgeSyncing"),
      );
      const flags = [
        t(MODE_KEYS[currentRun.mode]),
        t(TRIGGER_KEYS[currentRun.trigger]),
        currentRun.resync ? "--resync" : "",
        currentRun.dryRun ? "--dry-run" : "",
      ].filter(Boolean);
      this.metaEl.setText(flags.join(" · "));
      this.renderProgress(currentRun.progress);
    } else if (state === "cancelling") {
      this.statusBadgeEl.addClass("is-warning");
      this.statusBadgeEl.setText(t("modal.badgeCancelling"));
      this.metaEl.setText(t("modal.metaCancelling"));
    } else if (lastResult) {
      if (lastResult.cancelled) {
        this.statusBadgeEl.addClass("is-warning");
        this.statusBadgeEl.setText(t("modal.badgeCancelled"));
      } else if (lastResult.success) {
        this.statusBadgeEl.addClass("is-success");
        this.statusBadgeEl.setText(
          lastResult.dryRun ? t("modal.badgeDryRunDone") : t("modal.badgeSuccess"),
        );
      } else {
        this.statusBadgeEl.addClass("is-error");
        this.statusBadgeEl.setText(t("modal.badgeFailed"));
      }
      const duration = (lastResult.durationMs / 1000).toFixed(1);
      const time = new Date(lastResult.finishedAt).toLocaleTimeString();
      this.metaEl.setText(
        t("modal.metaFinished", {
          mode: t(MODE_KEYS[lastResult.mode]),
          trigger: t(TRIGGER_KEYS[lastResult.trigger]),
          time,
          duration,
        }),
      );
      this.renderProgress(lastResult.finalProgress);
    } else {
      this.statusBadgeEl.setText(t("modal.badgeIdle"));
      this.metaEl.setText(t("modal.metaIdle"));
      this.phaseEl.setText(t("phase.ready"));
      this.pctEl.setText("-");
      this.progressFillEl.removeClass("is-indeterminate");
      this.progressFillEl.setCssProps({ "--rclone-progress-width": "0%" });
      this.statsBytesEl.setText("0 B");
      this.statsFilesEl.setText("0");
      this.statsSpeedEl.setText("-");
      this.statsEtaEl.setText("-");
      this.transferringContainerEl.addClass("is-hidden");
    }

    // Pending banner
    this.pendingBannerEl.empty();
    if (pending) {
      this.pendingBannerEl.removeClass("is-hidden");
      const msg =
        pending.coalescedCount > 1
          ? t("modal.pendingCoalesced", { count: pending.coalescedCount })
          : t("modal.pendingSingle", { trigger: t(TRIGGER_KEYS[pending.trigger]) });
      this.pendingBannerEl.createSpan({ text: msg });
      const clearBtn = this.pendingBannerEl.createEl("button", {
        text: t("modal.clearPending"),
        cls: "rclone-btn-small",
      });
      clearBtn.addEventListener("click", () => {
        this.syncManager.clearPendingSync();
        new Notice(t("notice.pendingCleared"));
      });
    } else {
      this.pendingBannerEl.addClass("is-hidden");
    }

    // Bisync resync alert
    this.resyncAlertEl.empty();
    if (state === "idle" && lastResult && !lastResult.success && lastResult.needsBisyncResync) {
      this.resyncAlertEl.removeClass("is-hidden");
      this.resyncAlertEl.createSpan({ text: t("modal.resyncAlert") });
      const resyncBtn = this.resyncAlertEl.createEl("button", {
        text: t("modal.resyncBtn"),
        cls: "mod-cta rclone-btn-small",
      });
      resyncBtn.addEventListener("click", () => {
        this.syncManager.requestSync("manual", { mode: "bisync", resync: true });
      });
    } else {
      this.resyncAlertEl.addClass("is-hidden");
    }

    // Action buttons
    this.actionsEl.empty();
    if (state === "idle") {
      const syncBtn = this.actionsEl.createEl("button", {
        text: t("modal.syncNow"),
        cls: "mod-cta",
      });
      syncBtn.addEventListener("click", () => {
        this.syncManager.requestSync("manual");
      });

      const dryRunBtn = this.actionsEl.createEl("button", {
        text: t("modal.dryRunBtn"),
      });
      dryRunBtn.addEventListener("click", () => {
        this.syncManager.requestSync("manual", { dryRun: true });
      });
    } else {
      const cancelBtn = this.actionsEl.createEl("button", {
        text: state === "cancelling" ? t("modal.cancellingBtn") : t("modal.cancelBtn"),
        cls: "mod-warning",
      });
      cancelBtn.disabled = state === "cancelling";
      cancelBtn.addEventListener("click", () => {
        this.syncManager.cancelCurrentSync(true);
      });

      const queueBtn = this.actionsEl.createEl("button", {
        text: pending ? t("modal.queuedBtn") : t("modal.queueNextBtn"),
      });
      queueBtn.disabled = Boolean(pending) || state === "cancelling";
      queueBtn.addEventListener("click", () => {
        this.syncManager.requestSync("manual");
      });
    }
  }

  private renderProgress(progress: SyncProgress): void {
    const run = this.syncManager.getCurrentRun();
    const isSyncing = this.syncManager.getState() === "syncing";

    this.phaseEl.setText(progress.phase || (isSyncing ? t("phase.syncing") : t("phase.done")));

    if (progress.percentage !== null) {
      this.progressFillEl.removeClass("is-indeterminate");
      this.progressFillEl.setCssProps({ "--rclone-progress-width": `${progress.percentage}%` });
      this.pctEl.setText(`${progress.percentage}%`);
    } else if (isSyncing) {
      this.progressFillEl.addClass("is-indeterminate");
      this.pctEl.setText(t("phase.scanningShort"));
    } else {
      this.progressFillEl.removeClass("is-indeterminate");
      this.progressFillEl.setCssProps({ "--rclone-progress-width": "0%" });
      this.pctEl.setText("-");
    }

    const totalBytesText = progress.totalBytes > 0 ? formatBytes(progress.totalBytes) : "-";
    this.statsBytesEl.setText(`${formatBytes(progress.bytes)} / ${totalBytesText}`);

    const totalTransfersText = progress.totalTransfers > 0 ? String(progress.totalTransfers) : "0";
    this.statsFilesEl.setText(`${progress.transfers} / ${totalTransfersText}`);

    this.statsSpeedEl.setText(progress.speed > 0 ? formatSpeed(progress.speed) : "-");

    const elapsedSeconds = run ? (Date.now() - run.startedAt) / 1000 : progress.elapsedTime;
    const etaStr = progress.eta !== null ? formatDuration(progress.eta) : "-";
    this.statsEtaEl.setText(`${etaStr} / ${formatDuration(elapsedSeconds)}`);

    // Active transferring files
    this.transferringContainerEl.empty();
    if (progress.transferring.length > 0 && isSyncing) {
      this.transferringContainerEl.removeClass("is-hidden");
      this.transferringContainerEl.createDiv({
        cls: "rclone-transferring-title",
        text: t("modal.transferringTitle", { count: progress.transferring.length }),
      });
      for (const file of progress.transferring.slice(0, 6)) {
        const row = this.transferringContainerEl.createDiv({ cls: "rclone-transferring-item" });
        row.createSpan({ cls: "rclone-transferring-name", text: file.name });
        row.createSpan({
          cls: "rclone-transferring-meta",
          text: `${file.percentage}% (${formatBytes(file.bytes)}/${formatBytes(file.size)})`,
        });
      }
    } else {
      this.transferringContainerEl.addClass("is-hidden");
    }
  }

  private appendLogEntry(entry: SyncLogEntry, autoScroll = true): void {
    const emptyEl = this.logListEl.querySelector(".rclone-log-empty");
    if (emptyEl) {
      emptyEl.remove();
    }

    const wasNearBottom =
      this.logListEl.scrollHeight - this.logListEl.scrollTop - this.logListEl.clientHeight < 40;

    const lineEl = this.logListEl.createDiv({
      cls: `rclone-log-line is-${entry.level}`,
    });
    const shortTime = this.extractShortTime(entry.timestamp);
    lineEl.createSpan({ cls: "rclone-log-time", text: shortTime });
    const objPrefix = entry.object ? `[${entry.object}] ` : "";
    lineEl.createSpan({ cls: "rclone-log-msg", text: `${objPrefix}${entry.message}` });

    if (autoScroll && wasNearBottom) {
      this.logListEl.scrollTop = this.logListEl.scrollHeight;
    }
  }

  private extractShortTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
      return "";
    }
    return d.toTimeString().slice(0, 8);
  }
}
