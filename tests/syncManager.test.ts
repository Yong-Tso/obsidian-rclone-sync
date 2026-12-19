import { describe, expect, it, vi } from "vitest";
import { setLocaleOverride, t } from "../src/i18n";
import { RcloneExecutionOutcome, RunningProcessHandle } from "../src/rclone/rcloneRunner";
import { BisyncLockInspection } from "../src/rclone/bisyncLock";
import { SyncManager } from "../src/sync/syncManager";
import { createInitialProgress, DEFAULT_SETTINGS, OverlapEvent, SyncResult } from "../src/types";

interface DeferredHandle {
  handle: RunningProcessHandle;
  resolveRun: (partial?: Partial<RcloneExecutionOutcome>) => void;
  wasCancelled: () => boolean;
}

function createDeferredExecutor() {
  const runs: Array<{
    binary: string;
    args: string[];
    proxyUrl?: string;
    deferred: DeferredHandle;
  }> = [];

  const executor = vi.fn(
    (
      binary: string,
      args: string[],
      options?: { proxyUrl?: string },
    ): RunningProcessHandle => {
    let resolveFn!: (outcome: RcloneExecutionOutcome) => void;
    let cancelled = false;

    const promise = new Promise<RcloneExecutionOutcome>((resolve) => {
      resolveFn = resolve;
    });

    const handle: RunningProcessHandle = {
      promise,
      cancel: () => {
        cancelled = true;
        resolveFn({
          success: false,
          cancelled: true,
          timedOut: false,
          needsBisyncResync: false,
          exitCode: null,
          errorMessage: "同步已被用户取消",
          finalProgress: createInitialProgress(),
          logs: [],
        });
      },
    };

    const deferred: DeferredHandle = {
      handle,
      resolveRun: (partial = {}) => {
        resolveFn({
          success: true,
          cancelled: false,
          timedOut: false,
          needsBisyncResync: false,
          exitCode: 0,
          finalProgress: { ...createInitialProgress(), percentage: 100, transfers: 1 },
          logs: [],
          ...partial,
        });
      },
      wasCancelled: () => cancelled,
    };

    runs.push({ binary, args, proxyUrl: options?.proxyUrl, deferred });
    return handle;
  });

  return { executor, runs };
}

describe("SyncManager single-flight & single-pending-slot behavior", () => {
  it("coalesces overlapping manual and file-change requests into a single follow-up run", async () => {
    const { executor, runs } = createDeferredExecutor();
    const overlaps: OverlapEvent[] = [];
    const completions: SyncResult[] = [];

    const manager = new SyncManager({
      getSettings: () => ({ ...DEFAULT_SETTINGS, remotePath: "gdrive:Vault" }),
      getVaultPath: () => "/vault",
      getIgnoreFilePath: async () => null,
      executor,
      resolveBinary: async () => "/usr/bin/rclone",
      followUpDelayMs: 10,
    });

    manager.subscribe({
      onOverlap: (ev) => overlaps.push(ev),
      onSyncComplete: (res) => completions.push(res),
    });

    // 1. Start first sync
    const r1 = manager.requestSync("manual");
    expect(r1.status).toBe("started");
    expect(manager.getState()).toBe("syncing");

    // Wait a microtask so startRun reaches executor
    await vi.waitFor(() => expect(runs).toHaveLength(1));

    // 2. Interval tick while syncing -> skipped silently
    const rInterval = manager.requestSync("interval");
    expect(rInterval.status).toBe("skipped");

    // 3. Manual trigger while syncing -> queued into single pending slot
    const r2 = manager.requestSync("manual");
    expect(r2.status).toBe("queued");
    expect(manager.getPendingRequest()?.coalescedCount).toBe(1);

    // 4. Another manual + file-change trigger -> coalesced into same single slot
    const r3 = manager.requestSync("manual");
    expect(r3.status).toBe("already-queued");
    const r4 = manager.requestSync("file-change");
    expect(r4.status).toBe("already-queued");
    expect(manager.getPendingRequest()?.coalescedCount).toBe(3);

    expect(overlaps.map((o) => `${o.incomingTrigger}:${o.action}`)).toEqual([
      "interval:skipped",
      "manual:queued",
      "manual:already-queued",
      "file-change:already-queued",
    ]);

    // 5. Finish first run -> automatically kicks off exactly ONE follow-up run
    runs[0].deferred.resolveRun();
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    expect(completions).toHaveLength(1);
    expect(manager.getPendingRequest()).toBeNull();

    // 6. Finish second run -> back to idle, no 3rd run
    runs[1].deferred.resolveRun();
    await vi.waitFor(() => expect(completions).toHaveLength(2));
    expect(manager.getState()).toBe("idle");
    expect(runs).toHaveLength(2);
  });

  it("cancelling current sync terminates process and clears pending queue", async () => {
    const { executor, runs } = createDeferredExecutor();
    const completions: SyncResult[] = [];

    const manager = new SyncManager({
      getSettings: () => ({ ...DEFAULT_SETTINGS, remotePath: "gdrive:Vault" }),
      getVaultPath: () => "/vault",
      getIgnoreFilePath: async () => null,
      executor,
      resolveBinary: async () => "/usr/bin/rclone",
      followUpDelayMs: 10,
    });

    manager.subscribe({
      onSyncComplete: (res) => completions.push(res),
    });

    manager.requestSync("manual");
    await vi.waitFor(() => expect(runs).toHaveLength(1));

    manager.requestSync("manual");
    expect(manager.getPendingRequest()).not.toBeNull();

    const cancelled = manager.cancelCurrentSync(true);
    expect(cancelled).toBe(true);
    expect(manager.getPendingRequest()).toBeNull();

    await vi.waitFor(() => expect(completions).toHaveLength(1));
    expect(completions[0].cancelled).toBe(true);
    expect(manager.getState()).toBe("idle");
    expect(runs).toHaveLength(1);
  });

  describe("stale bisync lock recovery", () => {
    const lockPath = "C:\\cache\\rclone\\bisync\\vault..remote.lck";
    const lockedOutcome: Partial<RcloneExecutionOutcome> = {
      success: false,
      exitCode: 1,
      bisyncLockPath: lockPath,
      errorMessage: "rclone exited abnormally (exit code 1).",
    };

    function setup(inspection: BisyncLockInspection | (() => Promise<BisyncLockInspection>)) {
      const { executor, runs } = createDeferredExecutor();
      const completions: SyncResult[] = [];
      const lockOps = {
        inspect: vi.fn(typeof inspection === "function" ? inspection : async () => inspection),
        remove: vi.fn(async () => {}),
      };
      const manager = new SyncManager({
        getSettings: () => ({ ...DEFAULT_SETTINGS, remotePath: "gdrive:Vault", syncMode: "bisync" }),
        getVaultPath: () => "/vault",
        getIgnoreFilePath: async () => null,
        executor,
        resolveBinary: async () => "/usr/bin/rclone",
        followUpDelayMs: 10,
        bisyncLockOps: lockOps,
      });
      manager.subscribe({ onSyncComplete: (res) => completions.push(res) });
      return { manager, runs, completions, lockOps };
    }

    it("removes a stale lock and retries once within the same run", async () => {
      const { manager, runs, completions, lockOps } = setup({ status: "stale", pid: 4242 });

      manager.requestSync("manual");
      await vi.waitFor(() => expect(runs).toHaveLength(1));
      runs[0].deferred.resolveRun(lockedOutcome);

      await vi.waitFor(() => expect(runs).toHaveLength(2));
      expect(lockOps.remove).toHaveBeenCalledWith(lockPath);
      expect(manager.getState()).toBe("syncing");
      expect(completions).toHaveLength(0);

      runs[1].deferred.resolveRun();
      await vi.waitFor(() => expect(completions).toHaveLength(1));
      expect(completions[0].success).toBe(true);
      expect(completions[0].logs.map((l) => l.message).join("\n")).toContain("PID 4242");
    });

    it("never removes a lock held by a running rclone process", async () => {
      const { manager, runs, completions, lockOps } = setup({ status: "active", pid: 777 });

      manager.requestSync("manual");
      await vi.waitFor(() => expect(runs).toHaveLength(1));
      runs[0].deferred.resolveRun(lockedOutcome);

      await vi.waitFor(() => expect(completions).toHaveLength(1));
      expect(lockOps.remove).not.toHaveBeenCalled();
      expect(runs).toHaveLength(1);
      expect(completions[0].success).toBe(false);
      expect(completions[0].errorMessage).toContain("PID 777");
      expect(completions[0].errorMessage).toContain(lockPath);
    });

    it("gives up with the lock path if the retry is blocked again", async () => {
      const { manager, runs, completions } = setup({ status: "stale", pid: 4242 });

      manager.requestSync("manual");
      await vi.waitFor(() => expect(runs).toHaveLength(1));
      runs[0].deferred.resolveRun(lockedOutcome);
      await vi.waitFor(() => expect(runs).toHaveLength(2));
      runs[1].deferred.resolveRun(lockedOutcome);

      await vi.waitFor(() => expect(completions).toHaveLength(1));
      expect(runs).toHaveLength(2);
      expect(completions[0].success).toBe(false);
      expect(completions[0].errorMessage).toContain(lockPath);
    });

    it("does not retry if the user cancels while the lock is being inspected", async () => {
      let release!: (v: BisyncLockInspection) => void;
      const { manager, runs, completions, lockOps } = setup(
        () => new Promise<BisyncLockInspection>((r) => (release = r)),
      );

      manager.requestSync("manual");
      await vi.waitFor(() => expect(runs).toHaveLength(1));
      runs[0].deferred.resolveRun(lockedOutcome);
      await vi.waitFor(() => expect(lockOps.inspect).toHaveBeenCalled());

      manager.cancelCurrentSync(true);
      release({ status: "stale", pid: 4242 });

      await vi.waitFor(() => expect(completions).toHaveLength(1));
      expect(runs).toHaveLength(1);
      expect(completions[0].cancelled).toBe(true);
    });
  });

  it("passes normalized proxyUrl to executor and logs masked credentials", async () => {
    const { executor, runs } = createDeferredExecutor();
    const completions: SyncResult[] = [];

    const manager = new SyncManager({
      getSettings: () => ({
        ...DEFAULT_SETTINGS,
        remotePath: "gdrive:Vault",
        proxyUrl: "http://alice:topsecret@127.0.0.1:7890",
      }),
      getVaultPath: () => "/vault",
      getIgnoreFilePath: async () => null,
      executor,
      resolveBinary: async () => "/usr/bin/rclone",
      followUpDelayMs: 10,
    });

    manager.subscribe({
      onSyncComplete: (res) => completions.push(res),
    });

    manager.requestSync("manual");
    await vi.waitFor(() => expect(runs).toHaveLength(1));

    expect(runs[0].proxyUrl).toBe("http://alice:topsecret@127.0.0.1:7890");
    runs[0].deferred.resolveRun();
    await vi.waitFor(() => expect(completions).toHaveLength(1));

    const logMessages = completions[0].logs.map((l) => l.message);
    expect(logMessages).toContain("Proxy: http://alice:***@127.0.0.1:7890");
    expect(logMessages.join("\n")).not.toContain("topsecret");

    // Verify i18n locale switching
    setLocaleOverride("zh");
    expect(t("log.usingProxy", { proxy: "http://127.0.0.1:7890" })).toBe("使用代理: http://127.0.0.1:7890");
    setLocaleOverride(null);
  });
});
