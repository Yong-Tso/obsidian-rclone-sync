import { RclonePluginSettings } from "../types";
import { SyncManager } from "./syncManager";

const POST_SYNC_COOLDOWN_MS = 3_000;

/**
 * Checks whether a vault-relative file path is noisy internal state that should not
 * trigger debounced file-change auto-syncs.
 */
export function isNoisyVaultPath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/");
  return (
    normalized === ".obsidian/workspace.json" ||
    normalized === ".obsidian/workspace-mobile.json" ||
    normalized.startsWith(".trash/") ||
    normalized.endsWith("/.DS_Store") ||
    normalized === ".DS_Store"
  );
}

export class AutoSyncScheduler {
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(
    private readonly getSettings: () => RclonePluginSettings,
    private readonly syncManager: SyncManager,
  ) {}

  /**
   * Starts periodic interval timer and (optionally) one-shot startup sync.
   */
  start(): void {
    if (this.disposed) {
      return;
    }
    const settings = this.getSettings();
    this.scheduleInterval(settings);

    if (settings.autoSyncOnStartup && settings.remotePath.trim()) {
      const delayMs = Math.max(1, settings.startupDelaySeconds) * 1000;
      this.startupTimer = setTimeout(() => {
        this.startupTimer = null;
        if (!this.disposed && this.getSettings().remotePath.trim()) {
          this.syncManager.requestSync("startup");
        }
      }, delayMs);
    }
  }

  /**
   * Re-applies interval and debounce settings after user edits plugin settings.
   */
  reconfigure(): void {
    if (this.disposed) {
      return;
    }
    const settings = this.getSettings();
    this.scheduleInterval(settings);

    if (!settings.autoSyncOnFileChange && this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  /**
   * Call when Obsidian reports a vault file create/modify/delete/rename event.
   */
  notifyFileChange(relativePath: string): void {
    if (this.disposed) {
      return;
    }
    const settings = this.getSettings();
    if (!settings.autoSyncOnFileChange || !settings.remotePath.trim()) {
      return;
    }
    if (isNoisyVaultPath(relativePath)) {
      return;
    }

    // Prevent feedback loop when bisync/pull writes downloaded files into the vault
    const lastResult = this.syncManager.getLastResult();
    const recentlyFinishedPullOrBisync =
      lastResult &&
      (lastResult.mode === "bisync" || lastResult.mode === "pull") &&
      Date.now() - this.syncManager.getLastSyncFinishedAt() < POST_SYNC_COOLDOWN_MS;

    const currentRun = this.syncManager.getCurrentRun();
    const currentlyPulling =
      currentRun && (currentRun.mode === "bisync" || currentRun.mode === "pull");

    if (recentlyFinishedPullOrBisync || currentlyPulling) {
      return;
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    const delayMs = Math.max(3, settings.fileChangeDebounceSeconds) * 1000;
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      if (!this.disposed && this.getSettings().autoSyncOnFileChange) {
        this.syncManager.requestSync("file-change");
      }
    }, delayMs);
  }

  dispose(): void {
    this.disposed = true;
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private scheduleInterval(settings: RclonePluginSettings): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (!settings.autoSyncIntervalEnabled || settings.autoSyncIntervalMinutes <= 0) {
      return;
    }
    const intervalMs = Math.max(1, settings.autoSyncIntervalMinutes) * 60 * 1000;
    this.intervalTimer = setInterval(() => {
      if (!this.disposed && this.getSettings().remotePath.trim()) {
        this.syncManager.requestSync("interval");
      }
    }, intervalMs);
  }
}
