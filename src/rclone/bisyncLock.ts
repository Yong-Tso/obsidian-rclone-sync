import { promises as fs } from "fs";

/**
 * - "stale": the rclone process that wrote the lock is gone (or the lock expired); safe to remove.
 * - "active": the owning rclone process is still running; never remove.
 * - "missing": the lock no longer exists; a retry can proceed.
 * - "invalid": not a readable rclone lock file; leave it to the user.
 */
export type BisyncLockStatus = "stale" | "active" | "missing" | "invalid";

export interface BisyncLockInspection {
  status: BisyncLockStatus;
  pid?: number;
}

export interface BisyncLockOps {
  inspect: (lockPath: string) => Promise<BisyncLockInspection>;
  remove: (lockPath: string) => Promise<void>;
}

interface RcloneLockFileContent {
  PID?: string | number;
  TimeExpires?: string;
}

export function isProcessAlive(pid: number): boolean {
  try {
    // Signal 0 only checks for existence (also supported on Windows).
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but belongs to another user.
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

export async function inspectBisyncLock(
  lockPath: string,
  isAlive: (pid: number) => boolean = isProcessAlive,
  now: () => number = Date.now,
): Promise<BisyncLockInspection> {
  if (!lockPath.toLowerCase().endsWith(".lck")) {
    return { status: "invalid" };
  }

  let content: RcloneLockFileContent;
  try {
    content = JSON.parse(await fs.readFile(lockPath, "utf8")) as RcloneLockFileContent;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { status: "missing" };
    }
    return { status: "invalid" };
  }

  const pid = Number(content?.PID);
  if (!Number.isInteger(pid) || pid <= 0) {
    return { status: "invalid" };
  }

  const expiresAt = content.TimeExpires ? Date.parse(content.TimeExpires) : NaN;
  if (Number.isFinite(expiresAt) && expiresAt <= now()) {
    return { status: "stale", pid };
  }

  return { status: isAlive(pid) ? "active" : "stale", pid };
}

export async function removeBisyncLock(lockPath: string): Promise<void> {
  try {
    await fs.unlink(lockPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }
}

export const defaultBisyncLockOps: BisyncLockOps = {
  inspect: (lockPath) => inspectBisyncLock(lockPath),
  remove: removeBisyncLock,
};
