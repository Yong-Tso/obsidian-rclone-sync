import { setIcon } from "obsidian";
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
    this.containerEl.setAttr("aria-label", "点击查看 Rclone 同步进度与日志");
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

    const prefix = dryRun ? "干跑" : "同步中";
    const pctPart = progress.percentage !== null ? ` ${progress.percentage}%` : " 扫描中...";
    const speedPart = progress.speed > 0 ? ` (${formatSpeed(progress.speed)})` : "";
    const queuePart = pending ? " [+1 排队]" : "";

    this.textEl.setText(`Rclone: ${prefix}${pctPart}${speedPart}${queuePart}`);
    this.containerEl.setAttr(
      "aria-label",
      `${progress.phase}${queuePart ? "（已有 1 个排队任务）" : ""} · 点击查看详情或取消`,
    );
  }

  private renderCancelling(): void {
    this.containerEl.removeClass("is-error", "is-success");
    this.containerEl.addClass("is-syncing");
    setIcon(this.iconEl, "loader");
    this.textEl.setText("Rclone: 正在取消...");
    this.containerEl.setAttr("aria-label", "正在终止 rclone 进程");
  }

  private renderIdle(lastResult: SyncResult | null): void {
    this.containerEl.removeClass("is-syncing", "is-error", "is-success");

    if (!lastResult) {
      setIcon(this.iconEl, "cloud");
      this.textEl.setText("Rclone: 就绪");
      this.containerEl.setAttr("aria-label", "Rclone 同步就绪 · 点击打开同步面板");
      return;
    }

    const timeStr = this.formatClock(lastResult.finishedAt);

    if (lastResult.cancelled) {
      setIcon(this.iconEl, "x-circle");
      this.textEl.setText(`Rclone: 已取消 (${timeStr})`);
      this.containerEl.setAttr("aria-label", "上次同步已取消 · 点击打开同步面板");
      return;
    }

    if (lastResult.success) {
      this.containerEl.addClass("is-success");
      setIcon(this.iconEl, "check-circle-2");
      const label = lastResult.dryRun ? `干跑完成 ${timeStr}` : `已同步 ${timeStr}`;
      this.textEl.setText(`Rclone: ${label}`);
      this.containerEl.setAttr(
        "aria-label",
        `上次同步成功（传输 ${lastResult.finalProgress.transfers} 个文件）· 点击查看日志`,
      );
      return;
    }

    this.containerEl.addClass("is-error");
    setIcon(this.iconEl, "alert-triangle");
    this.textEl.setText(`Rclone: 失败 (${timeStr})`);
    this.containerEl.setAttr(
      "aria-label",
      `上次同步失败：${lastResult.errorMessage ?? "未知错误"} · 点击查看日志`,
    );
  }

  private formatClock(timestamp: number): string {
    const d = new Date(timestamp);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
}
