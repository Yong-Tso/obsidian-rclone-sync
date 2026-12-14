import { ChildProcess, spawn } from "child_process";
import { createInitialProgress, SyncLogEntry, SyncProgress } from "../types";
import { buildProxyEnv } from "./commandBuilder";
import { parseRcloneLogLine } from "./progressParser";

export interface RcloneRunCallbacks {
  onProgress?: (progress: SyncProgress) => void;
  onLog?: (entry: SyncLogEntry) => void;
}

export interface RcloneExecutionOutcome {
  success: boolean;
  cancelled: boolean;
  timedOut: boolean;
  needsBisyncResync: boolean;
  exitCode: number | null;
  errorMessage?: string;
  finalProgress: SyncProgress;
  logs: SyncLogEntry[];
}

export interface RunningProcessHandle {
  promise: Promise<RcloneExecutionOutcome>;
  cancel: () => void;
}

const MAX_LOG_ENTRIES = 500;

export function executeRclone(
  binary: string,
  args: string[],
  options: {
    cwd?: string;
    timeoutMs?: number;
    proxyUrl?: string;
    callbacks?: RcloneRunCallbacks;
  } = {},
): RunningProcessHandle {
  const logs: SyncLogEntry[] = [];
  let progress: SyncProgress = createInitialProgress();
  let cancelled = false;
  let timedOut = false;
  let needsBisyncResync = false;
  let lastErrorMessage: string | undefined;
  let child: ChildProcess | null = null;
  let killGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

  const pushLog = (entry: SyncLogEntry): void => {
    logs.push(entry);
    if (logs.length > MAX_LOG_ENTRIES) {
      logs.shift();
    }
    if (entry.level === "error") {
      lastErrorMessage = entry.message;
    }
    options.callbacks?.onLog?.(entry);
  };

  const handleChunkLines = (bufferRef: { value: string }, chunk: Buffer): void => {
    bufferRef.value += chunk.toString("utf8");
    const lines = bufferRef.value.split(/\r?\n/);
    bufferRef.value = lines.pop() ?? "";
    for (const line of lines) {
      processLine(line);
    }
  };

  const processLine = (line: string): void => {
    const parsed = parseRcloneLogLine(line);
    if (parsed.needsBisyncResync) {
      needsBisyncResync = true;
    }
    if (parsed.progress) {
      progress = {
        ...progress,
        ...parsed.progress,
      };
      options.callbacks?.onProgress?.({ ...progress });
    }
    if (parsed.log) {
      pushLog(parsed.log);
    }
  };

  const terminateChild = (): void => {
    if (!child || child.exitCode !== null || child.killed) {
      return;
    }
    try {
      child.kill("SIGTERM");
    } catch {
      // Ignore if already dead
    }
    killGraceTimer = setTimeout(() => {
      if (child && child.exitCode === null) {
        try {
          child.kill("SIGKILL");
        } catch {
          // Ignore
        }
      }
    }, 5_000);
  };

  const promise = new Promise<RcloneExecutionOutcome>((resolve) => {
    const stdoutBuf = { value: "" };
    const stderrBuf = { value: "" };

    try {
      child = spawn(binary, args, {
        cwd: options.cwd,
        shell: false,
        windowsHide: true,
        env: {
          ...process.env,
          // Ensure UTF-8 output on all platforms
          LANG: process.env.LANG || "en_US.UTF-8",
          ...buildProxyEnv(options.proxyUrl),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushLog({
        timestamp: new Date().toISOString(),
        level: "error",
        message: `无法启动 rclone 进程: ${msg}`,
      });
      resolve({
        success: false,
        cancelled: false,
        timedOut: false,
        needsBisyncResync: false,
        exitCode: null,
        errorMessage: `无法启动 rclone (${binary}): ${msg}`,
        finalProgress: progress,
        logs,
      });
      return;
    }

    if (options.timeoutMs && options.timeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        timedOut = true;
        pushLog({
          timestamp: new Date().toISOString(),
          level: "error",
          message: `同步超时（超过 ${Math.round(options.timeoutMs! / 60000)} 分钟），已自动终止 rclone 进程。`,
        });
        terminateChild();
      }, options.timeoutMs);
    }

    child.stdout?.on("data", (chunk: Buffer) => handleChunkLines(stdoutBuf, chunk));
    child.stderr?.on("data", (chunk: Buffer) => handleChunkLines(stderrBuf, chunk));

    const cleanupTimers = (): void => {
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (killGraceTimer) {
        clearTimeout(killGraceTimer);
        killGraceTimer = null;
      }
    };

    child.on("error", (err: NodeJS.ErrnoException) => {
      cleanupTimers();
      const friendlyMsg =
        err.code === "ENOENT"
          ? `未找到 rclone 可执行文件 "${binary}"，请在插件设置中检查 rclone 路径。`
          : `启动 rclone 失败: ${err.message}`;
      pushLog({
        timestamp: new Date().toISOString(),
        level: "error",
        message: friendlyMsg,
      });
      resolve({
        success: false,
        cancelled,
        timedOut,
        needsBisyncResync,
        exitCode: null,
        errorMessage: friendlyMsg,
        finalProgress: progress,
        logs,
      });
    });

    child.on("close", (code: number | null) => {
      cleanupTimers();
      if (stdoutBuf.value.trim()) {
        processLine(stdoutBuf.value);
      }
      if (stderrBuf.value.trim()) {
        processLine(stderrBuf.value);
      }

      const success = !cancelled && !timedOut && code === 0;
      if (success) {
        progress = {
          ...progress,
          percentage: 100,
          phase: "同步完成",
          transferring: [],
        };
        options.callbacks?.onProgress?.({ ...progress });
      }

      let errorMessage: string | undefined;
      if (cancelled) {
        errorMessage = "同步已被用户取消";
      } else if (timedOut) {
        errorMessage = "同步超时已中止";
      } else if (!success) {
        errorMessage = lastErrorMessage || `rclone 异常退出（退出码 ${code ?? "未知"}）`;
      }

      resolve({
        success,
        cancelled,
        timedOut,
        needsBisyncResync,
        exitCode: code,
        errorMessage,
        finalProgress: progress,
        logs,
      });
    });
  });

  return {
    promise,
    cancel: () => {
      if (!cancelled) {
        cancelled = true;
        pushLog({
          timestamp: new Date().toISOString(),
          level: "warning",
          message: "正在取消当前同步任务...",
        });
        terminateChild();
      }
    },
  };
}
