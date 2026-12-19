import { mkdtemp, rm, writeFile } from "fs/promises";
import { existsSync } from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inspectBisyncLock, isProcessAlive, removeBisyncLock } from "../src/rclone/bisyncLock";

describe("bisyncLock", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "obs-rclone-lock-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function writeLock(name: string, content: object | string): Promise<string> {
    const file = path.join(dir, name);
    await writeFile(file, typeof content === "string" ? content : JSON.stringify(content));
    return file;
  }

  const farFuture = "2226-11-01T15:48:04.5209265+08:00";

  it("reports a lock whose rclone process is gone as stale", async () => {
    const file = await writeLock("a..b.lck", { PID: "4242", TimeExpires: farFuture });
    expect(await inspectBisyncLock(file, () => false)).toEqual({ status: "stale", pid: 4242 });
  });

  it("reports a lock whose rclone process is still running as active", async () => {
    const file = await writeLock("a..b.lck", { PID: "4242", TimeExpires: farFuture });
    expect(await inspectBisyncLock(file, () => true)).toEqual({ status: "active", pid: 4242 });
  });

  it("treats an expired lock as stale even if its PID was reused", async () => {
    const file = await writeLock("a..b.lck", { PID: 4242, TimeExpires: "2026-01-01T00:00:00Z" });
    const now = () => Date.parse("2026-06-01T00:00:00Z");
    expect(await inspectBisyncLock(file, () => true, now)).toEqual({ status: "stale", pid: 4242 });
  });

  it("refuses non-lock paths and unreadable content, and reports missing files", async () => {
    const notLck = await writeLock("notes.md", { PID: "1" });
    expect((await inspectBisyncLock(notLck, () => false)).status).toBe("invalid");

    const garbage = await writeLock("bad.lck", "not json");
    expect((await inspectBisyncLock(garbage, () => false)).status).toBe("invalid");

    const noPid = await writeLock("nopid.lck", { TimeExpires: farFuture });
    expect((await inspectBisyncLock(noPid, () => false)).status).toBe("invalid");

    expect((await inspectBisyncLock(path.join(dir, "gone.lck"), () => false)).status).toBe("missing");
  });

  it("detects live and dead processes with the real PID check", () => {
    expect(isProcessAlive(process.pid)).toBe(true);
    // PIDs this large are not handed out on Windows, macOS or Linux defaults
    expect(isProcessAlive(2 ** 30)).toBe(false);
  });

  it("removes a lock file and ignores one that is already gone", async () => {
    const file = await writeLock("a..b.lck", { PID: "1" });
    await removeBisyncLock(file);
    expect(existsSync(file)).toBe(false);
    await expect(removeBisyncLock(file)).resolves.toBeUndefined();
  });
});
