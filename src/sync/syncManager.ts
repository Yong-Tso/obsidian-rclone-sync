import {
  createInitialProgress,
  OverlapEvent,
  PendingSyncRequest,
  RclonePluginSettings,
  SyncLogEntry,
  SyncProgress,
  SyncResult,
  SyncRunInfo,
  SyncRunOptions,
  SyncState,
  SyncTrigger,
} from "../types";
import { t } from "../i18n";
import { buildRcloneArgs, maskProxyUrl, normalizeProxyUrl } from "../rclone/commandBuilder";
import { resolveRcloneBinary } from "../rclone/rcloneBinary";
import {
  executeRclone,
  RcloneExecutionOutcome,
  RcloneRunCallbacks,
  RunningProcessHandle,
} from "../rclone/rcloneRunner";
import { BisyncLockInspection, BisyncLockOps, defaultBisyncLockOps } from "../rclone/bisyncLock";

export type RcloneExecutorFn = (
  binary: string,
  args: string[],
  options: { cwd?: string; timeoutMs?: number; proxyUrl?: string; callbacks?: RcloneRunCallbacks },
) => RunningProcessHandle;

export interface SyncManagerDeps {
  getSettings: () => RclonePluginSettings;
  getVaultPath: () => string;
  getIgnoreFilePath: () => Promise<string | null>;
  executor?: RcloneExecutorFn;
  resolveBinary?: (configuredPath?: string) => Promise<string>;
  /** Delay before starting a queued follow-up sync, in ms. */
  followUpDelayMs?: number;
  /** Inspects/removes bisync lock files; injectable for tests. */
  bisyncLockOps?: BisyncLockOps;
}

export interface SyncManagerListener {
  onStateChange?: (state: SyncState, currentRun: SyncRunInfo | null, pending: PendingSyncRequest | null) => void;
  onProgress?: (progress: SyncProgress, currentRun: SyncRunInfo) => void;
  onLog?: (entry: SyncLogEntry) => void;
  onSyncComplete?: (result: SyncResult) => void;
  onOverlap?: (event: OverlapEvent) => void;
}

function isBlockedByLock(outcome: RcloneExecutionOutcome): boolean {
  return Boolean(outcome.bisyncLockPath) && !outcome.success && !outcome.cancelled && !outcome.timedOut;
}

export interface RequestSyncResponse {
  status: "started" | "queued" | "already-queued" | "skipped";
  currentRun: SyncRunInfo | null;
  pendingRequest: PendingSyncRequest | null;
}

/**
 * Coordinates rclone sync executions using Single-Flight + Single Pending Slot:
 * - At most one rclone process runs at any given moment.
 * - Overlapping triggers are handled by trigger type:
 *   - "interval": skipped silently (avoids redundant ticks while busy)
 *   - "file-change" / "startup": silently coalesced into the single pending slot
 *   - "manual": coalesced into the single pending slot AND emits an overlap event
 *     so the UI reminds the user with current progress and cancellation option.
 */
export class SyncManager {
  private state: SyncState = "idle";
  private currentRun: SyncRunInfo | null = null;
  private currentHandle: RunningProcessHandle | null = null;
  private pendingRequest: PendingSyncRequest | null = null;
  private lastResult: SyncResult | null = null;
  private recentLogs: SyncLogEntry[] = [];
  private runCounter = 0;
  private followUpTimer: number | null = null;
  private disposed = false;
  private listeners = new Set<SyncManagerListener>();
  private lastSyncFinishedAt = 0;

  private readonly executor: RcloneExecutorFn;
  private readonly resolveBinary: (configuredPath?: string) => Promise<string>;
  private readonly followUpDelayMs: number;
  private readonly lockOps: BisyncLockOps;

  constructor(private readonly deps: SyncManagerDeps) {
    this.executor = deps.executor ?? executeRclone;
    this.resolveBinary = deps.resolveBinary ?? resolveRcloneBinary;
    this.followUpDelayMs = deps.followUpDelayMs ?? 500;
    this.lockOps = deps.bisyncLockOps ?? defaultBisyncLockOps;
  }

  subscribe(listener: SyncManagerListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): SyncState {
    return this.state;
  }

  getCurrentRun(): SyncRunInfo | null {
    return this.currentRun ? { ...this.currentRun, progress: { ...this.currentRun.progress } } : null;
  }

  getPendingRequest(): PendingSyncRequest | null {
    return this.pendingRequest ? { ...this.pendingRequest } : null;
  }

  getLastResult(): SyncResult | null {
    return this.lastResult;
  }

  getRecentLogs(): SyncLogEntry[] {
    return [...this.recentLogs];
  }

  getLastSyncFinishedAt(): number {
    return this.lastSyncFinishedAt;
  }

  isBusy(): boolean {
    return this.state !== "idle";
  }

  /**
   * Requests a sync. Returns immediately with whether it started, queued, or was skipped.
   */
  requestSync(trigger: SyncTrigger, options: SyncRunOptions = {}): RequestSyncResponse {
    if (this.disposed) {
      return { status: "skipped", currentRun: null, pendingRequest: null };
    }

    if (this.state !== "idle" && this.currentRun) {
      // Periodic timer ticks while busy are simply skipped to wait for the next cycle
      if (trigger === "interval") {
        this.emitOverlap({
          incomingTrigger: trigger,
          action: "skipped",
          currentRun: this.getCurrentRun()!,
          pendingRequest: this.getPendingRequest(),
        });
        return {
          status: "skipped",
          currentRun: this.getCurrentRun(),
          pendingRequest: this.getPendingRequest(),
        };
      }

      if (this.pendingRequest) {
        // Already have a queued follow-up; coalesce & upgrade trigger/options if manual
        this.pendingRequest.coalescedCount += 1;
        if (trigger === "manual") {
          this.pendingRequest.trigger = "manual";
          this.pendingRequest.options = { ...this.pendingRequest.options, ...options };
        }
        this.emitStateChange();
        this.emitOverlap({
          incomingTrigger: trigger,
          action: "already-queued",
          currentRun: this.getCurrentRun()!,
          pendingRequest: this.getPendingRequest(),
        });
        return {
          status: "already-queued",
          currentRun: this.getCurrentRun(),
          pendingRequest: this.getPendingRequest(),
        };
      }

      this.pendingRequest = {
        trigger,
        options: { ...options },
        queuedAt: Date.now(),
        coalescedCount: 1,
      };
      this.emitStateChange();
      this.emitOverlap({
        incomingTrigger: trigger,
        action: "queued",
        currentRun: this.getCurrentRun()!,
        pendingRequest: this.getPendingRequest(),
      });
      return {
        status: "queued",
        currentRun: this.getCurrentRun(),
        pendingRequest: this.getPendingRequest(),
      };
    }

    // Cancel any scheduled follow-up timer since we're starting immediately
    if (this.followUpTimer !== null) {
      window.clearTimeout(this.followUpTimer);
      this.followUpTimer = null;
    }

    void this.startRun(trigger, options);
    return {
      status: "started",
      currentRun: this.getCurrentRun(),
      pendingRequest: this.getPendingRequest(),
    };
  }

  /**
   * Cancels the currently running rclone process.
   * By default also clears any queued follow-up sync.
   */
  cancelCurrentSync(clearQueue = true): boolean {
    if (clearQueue) {
      this.clearPendingSync();
    }
    if (!this.currentHandle || this.state === "idle") {
      return false;
    }
    this.state = "cancelling";
    this.emitStateChange();
    this.currentHandle.cancel();
    return true;
  }

  clearPendingSync(): boolean {
    if (this.followUpTimer !== null) {
      window.clearTimeout(this.followUpTimer);
      this.followUpTimer = null;
    }
    if (!this.pendingRequest) {
      return false;
    }
    this.pendingRequest = null;
    this.emitStateChange();
    return true;
  }

  /**
   * Called on plugin unload to terminate any active rclone child process cleanly.
   */
  dispose(): void {
    this.disposed = true;
    this.cancelCurrentSync(true);
    this.listeners.clear();
  }

  private async startRun(trigger: SyncTrigger, options: SyncRunOptions): Promise<void> {
    const settings = this.deps.getSettings();
    const mode = options.mode ?? settings.syncMode;
    const id = ++this.runCounter;
    const startedAt = Date.now();

    this.state = "syncing";
    this.recentLogs = [];
    this.currentRun = {
      id,
      trigger,
      mode,
      dryRun: Boolean(options.dryRun),
      resync: Boolean(options.resync),
      startedAt,
      progress: createInitialProgress(),
    };
    this.emitStateChange();

    let args: string[];
    let binary: string;
    const localPath = this.deps.getVaultPath();

    try {
      const ignoreFilePath = settings.enableIgnoreFile ? await this.deps.getIgnoreFilePath() : null;
      args = buildRcloneArgs({
        localPath,
        settings,
        ignoreFilePath,
        options,
      });
      binary = await this.resolveBinary(settings.rclonePath);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const logEntry: SyncLogEntry = {
        timestamp: new Date().toISOString(),
        level: "error",
        message: errorMessage,
      };
      this.pushRecentLog(logEntry);
      const finishedAt = Date.now();
      const result: SyncResult = {
        id,
        trigger,
        mode,
        dryRun: Boolean(options.dryRun),
        resync: Boolean(options.resync),
        success: false,
        cancelled: false,
        timedOut: false,
        needsBisyncResync: false,
        exitCode: null,
        startedAt,
        finishedAt,
        durationMs: finishedAt - startedAt,
        errorMessage,
        finalProgress: this.currentRun.progress,
        logs: [...this.recentLogs],
      };
      this.finishRun(result);
      return;
    }

    const normalizedProxy = normalizeProxyUrl(settings.proxyUrl);

    this.pushRecentLog({
      timestamp: new Date().toISOString(),
      level: "info",
      message: t("log.execCommand", { cmd: `${binary} ${args.join(" ")}` }),
    });

    if (normalizedProxy) {
      this.pushRecentLog({
        timestamp: new Date().toISOString(),
        level: "info",
        message: t("log.usingProxy", { proxy: maskProxyUrl(normalizedProxy) }),
      });
    }

    const timeoutMs =
      settings.syncTimeoutMinutes > 0 ? settings.syncTimeoutMinutes * 60 * 1000 : 0;

    const runOnce = (): Promise<RcloneExecutionOutcome> => {
      const handle = this.executor(binary, args, {
        cwd: localPath,
        timeoutMs,
        proxyUrl: normalizedProxy || undefined,
        callbacks: {
          onProgress: (progress) => {
            if (this.currentRun && this.currentRun.id === id) {
              this.currentRun.progress = progress;
              this.emitProgress(progress, this.getCurrentRun()!);
            }
          },
          onLog: (entry) => {
            this.pushRecentLog(entry);
          },
        },
      });
      this.currentHandle = handle;
      return handle.promise;
    };

    let outcome = await runOnce();
    if (mode === "bisync" && isBlockedByLock(outcome)) {
      outcome = await this.recoverFromBisyncLock(outcome, runOnce);
    }
    const finishedAt = Date.now();
    const result: SyncResult = {
      id,
      trigger,
      mode,
      dryRun: Boolean(options.dryRun),
      resync: Boolean(options.resync),
      success: outcome.success,
      cancelled: outcome.cancelled,
      timedOut: outcome.timedOut,
      needsBisyncResync: outcome.needsBisyncResync,
      exitCode: outcome.exitCode,
      startedAt,
      finishedAt,
      durationMs: finishedAt - startedAt,
      errorMessage: outcome.errorMessage,
      finalProgress: outcome.finalProgress,
      logs: [...this.recentLogs],
    };

    this.finishRun(result);
  }

  /**
   * bisync refused to start because of a lock file. If the rclone process that
   * wrote it is gone (killed by cancel/timeout/unload, or crashed), remove the
   * lock and retry once. A lock held by a live process is never touched.
   */
  private async recoverFromBisyncLock(
    outcome: RcloneExecutionOutcome,
    runOnce: () => Promise<RcloneExecutionOutcome>,
  ): Promise<RcloneExecutionOutcome> {
    const lockPath = outcome.bisyncLockPath!;
    const blocked = (): RcloneExecutionOutcome => ({
      ...outcome,
      errorMessage: t("error.bisyncLockBlocked", { path: lockPath }),
    });

    let inspection: BisyncLockInspection;
    try {
      inspection = await this.lockOps.inspect(lockPath);
    } catch {
      inspection = { status: "invalid" };
    }

    if (inspection.status === "active") {
      return {
        ...outcome,
        errorMessage: t("error.bisyncLockActive", { pid: inspection.pid ?? "?", path: lockPath }),
      };
    }
    if (inspection.status === "invalid") {
      return blocked();
    }

    if (inspection.status === "stale") {
      try {
        await this.lockOps.remove(lockPath);
      } catch (err) {
        this.pushRecentLog({
          timestamp: new Date().toISOString(),
          level: "error",
          message: err instanceof Error ? err.message : String(err),
        });
        return blocked();
      }
      this.pushRecentLog({
        timestamp: new Date().toISOString(),
        level: "warning",
        message: t("log.staleLockRemoved", { pid: inspection.pid ?? "?", path: lockPath }),
      });
    }

    // Cancelled or unloaded while we were inspecting the lock
    if (this.disposed || this.state !== "syncing") {
      return { ...outcome, cancelled: true, errorMessage: t("error.cancelledByUser") };
    }

    this.pushRecentLog({
      timestamp: new Date().toISOString(),
      level: "info",
      message: t("log.retryingAfterLock"),
    });
    const retry = await runOnce();
    if (isBlockedByLock(retry)) {
      return { ...retry, errorMessage: t("error.bisyncLockBlocked", { path: retry.bisyncLockPath! }) };
    }
    return retry;
  }

  private finishRun(result: SyncResult): void {
    this.currentHandle = null;
    this.currentRun = null;
    this.state = "idle";
    this.lastResult = result;
    this.lastSyncFinishedAt = result.finishedAt;

    this.emitStateChange();
    this.emitComplete(result);

    if (this.disposed) {
      return;
    }

    // Drain single pending slot if one was queued and current run wasn't manually cancelled
    if (this.pendingRequest && !result.cancelled) {
      const next = this.pendingRequest;
      this.pendingRequest = null;
      this.emitStateChange();

      this.followUpTimer = window.setTimeout(() => {
        this.followUpTimer = null;
        if (!this.disposed && this.state === "idle") {
          void this.startRun(next.trigger, next.options);
        }
      }, this.followUpDelayMs);
    }
  }

  private pushRecentLog(entry: SyncLogEntry): void {
    this.recentLogs.push(entry);
    if (this.recentLogs.length > 500) {
      this.recentLogs.shift();
    }
    for (const listener of this.listeners) {
      listener.onLog?.(entry);
    }
  }

  private emitStateChange(): void {
    const run = this.getCurrentRun();
    const pending = this.getPendingRequest();
    for (const listener of this.listeners) {
      listener.onStateChange?.(this.state, run, pending);
    }
  }

  private emitProgress(progress: SyncProgress, run: SyncRunInfo): void {
    for (const listener of this.listeners) {
      listener.onProgress?.(progress, run);
    }
  }

  private emitComplete(result: SyncResult): void {
    for (const listener of this.listeners) {
      listener.onSyncComplete?.(result);
    }
  }

  private emitOverlap(event: OverlapEvent): void {
    for (const listener of this.listeners) {
      listener.onOverlap?.(event);
    }
  }
}
