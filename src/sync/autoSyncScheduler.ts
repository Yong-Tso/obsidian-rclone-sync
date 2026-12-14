import { RclonePluginSettings } from "../types";
import { SyncManager } from "./syncManager";

const POST_SYNC_COOLDOWN_MS = 3_000;

/**
 * Checks whether a vault-relative file path is noisy internal state that should not
 * trigger debounced file-change auto-syncs.
 */
export function isNoisyVaultPath(relativePath: string, configDir: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/");
  const cleanConfigDir = configDir.replace(/\\/g, "/").replace(/\/+$/, "");
  return (
    normalized === `${cleanConfigDir}/workspace.json` ||
    normalized === `${cleanConfigDir}/workspace-mobile.json` ||
    normalized.startsWith(".trash/") ||
    normalized.endsWith("/.DS_Store") ||
    normalized === ".DS_Store"
  );
}

export class AutoSyncScheduler {
  private startupTimer: number | null = null;
  private intervalTimer: number | null = null;
  private debounceTimer: number | null = null;
  private disposed = false;

  constructor(
    private readonly getSettings: () => RclonePluginSettings,
    private readonly syncManager: SyncManager,
    private readonly getConfigDir: () => string,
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
      this.startupTimer = window.setTimeout(() => {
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

    if (!settings.autoSyncOnFileChange && this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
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
    if (isNoisyVaultPath(relativePath, this.getConfigDir())) {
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

    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
    }

    const delayMs = Math.max(3, settings.fileChangeDebounceSeconds) * 1000;
    this.debounceTimer = window.setTimeout(() => {
      this.debounceTimer = null;
      if (!this.disposed && this.getSettings().autoSyncOnFileChange) {
        this.syncManager.requestSync("file-change");
      }
    }, delayMs);
  }

  dispose(): void {
    this.disposed = true;
    if (this.startupTimer !== null) {
      window.clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.intervalTimer !== null) {
      window.clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private scheduleInterval(settings: RclonePluginSettings): void {
    if (this.intervalTimer !== null) {
      window.clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (!settings.autoSyncIntervalEnabled || settings.autoSyncIntervalMinutes <= 0) {
      return;
    }
    const intervalMs = Math.max(1, settings.autoSyncIntervalMinutes) * 60 * 1000;
    this.intervalTimer = window.setInterval(() => {
      if (!this.disposed && this.getSettings().remotePath.trim()) {
        this.syncManager.requestSync("interval");
      }
    }, intervalMs);
  }
}
