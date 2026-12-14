import { setIcon } from "obsidian";
import { t } from "../i18n";
import { formatSpeed } from "../rclone/progressParser";
import { PendingSyncRequest, SyncProgress, SyncResult, SyncRunInfo, SyncState } from "../types";

export class SyncStatusBar {
  private readonly iconEl: HTMLElement;
  private readonly textEl: HTMLElement;

  constructor(
    private readonly containerEl: HTMLElement,
    onClick: () => void,
  ) {
    this.containerEl.addClass("rclone-status-bar", "mod-clickable");
    this.containerEl.setAttr("aria-label", t("status.ariaDefault"));
    this.containerEl.addEventListener("click", onClick);

    this.iconEl = this.containerEl.createSpan({ cls: "rclone-status-icon" });
    this.textEl = this.containerEl.createSpan({ cls: "rclone-status-text" });

    this.renderIdle(null);
  }

  update(
    state: SyncState,
    currentRun: SyncRunInfo | null,
    pending: PendingSyncRequest | null,
    lastResult: SyncResult | null,
  ): void {
    if (state === "syncing" && currentRun) {
      this.renderSyncing(currentRun.progress, pending, currentRun.dryRun);
      return;
    }
    if (state === "cancelling") {
      this.renderCancelling();
      return;
    }
    this.renderIdle(lastResult);
  }

  updateProgress(progress: SyncProgress, pending: PendingSyncRequest | null, dryRun: boolean): void {
    this.renderSyncing(progress, pending, dryRun);
  }

  private renderSyncing(
    progress: SyncProgress,
    pending: PendingSyncRequest | null,
    dryRun: boolean,
  ): void {
    this.containerEl.removeClass("is-error", "is-success");
    this.containerEl.addClass("is-syncing");
    setIcon(this.iconEl, "refresh-cw");

    const prefix = dryRun ? t("status.dryRunPrefix") : t("status.syncingPrefix");
    const pctPart =
      progress.percentage !== null ? ` ${progress.percentage}%` : t("status.scanningSuffix");
    const speedPart = progress.speed > 0 ? ` (${formatSpeed(progress.speed)})` : "";
    const queuePart = pending ? t("status.queuedSuffix") : "";

    this.textEl.setText(`Rclone: ${prefix}${pctPart}${speedPart}${queuePart}`);
    this.containerEl.setAttr(
      "aria-label",
      t("status.ariaSyncing", {
        phase: progress.phase,
        queued: pending ? t("status.ariaQueuedNote") : "",
      }),
    );
  }

  private renderCancelling(): void {
    this.containerEl.removeClass("is-error", "is-success");
    this.containerEl.addClass("is-syncing");
    setIcon(this.iconEl, "loader");
    this.textEl.setText(t("status.cancelling"));
    this.containerEl.setAttr("aria-label", t("status.ariaCancelling"));
  }

  private renderIdle(lastResult: SyncResult | null): void {
    this.containerEl.removeClass("is-syncing", "is-error", "is-success");

    if (!lastResult) {
      setIcon(this.iconEl, "cloud");
      this.textEl.setText(t("status.ready"));
      this.containerEl.setAttr("aria-label", t("status.ariaReady"));
      return;
    }

    const timeStr = this.formatClock(lastResult.finishedAt);

    if (lastResult.cancelled) {
      setIcon(this.iconEl, "x-circle");
      this.textEl.setText(t("status.cancelled", { time: timeStr }));
      this.containerEl.setAttr("aria-label", t("status.ariaCancelled"));
      return;
    }

    if (lastResult.success) {
      this.containerEl.addClass("is-success");
      setIcon(this.iconEl, "check-circle-2");
      const label = lastResult.dryRun
        ? t("status.dryRunDone", { time: timeStr })
        : t("status.synced", { time: timeStr });
      this.textEl.setText(`Rclone: ${label}`);
      this.containerEl.setAttr(
        "aria-label",
        t("status.ariaSuccess", { transfers: lastResult.finalProgress.transfers }),
      );
      return;
    }

    this.containerEl.addClass("is-error");
    setIcon(this.iconEl, "alert-triangle");
    this.textEl.setText(t("status.failed", { time: timeStr }));
    this.containerEl.setAttr(
      "aria-label",
      t("status.ariaFailed", { error: lastResult.errorMessage ?? t("error.unknown") }),
    );
  }

  private formatClock(timestamp: number): string {
    const d = new Date(timestamp);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
}
