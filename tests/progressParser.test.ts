import { describe, expect, it } from "vitest";
import {
  extractBisyncLockPath,
  formatBytes,
  formatDuration,
  formatSpeed,
  parseRcloneLogLine,
  stripAnsi,
} from "../src/rclone/progressParser";

describe("progressParser", () => {
  it("parses rclone JSON stats line accurately", () => {
    const line = JSON.stringify({
      time: "2026-12-14T10:00:00Z",
      level: "notice",
      msg: "Transferred: ...",
      stats: {
        bytes: 5120,
        totalBytes: 10240,
        transfers: 2,
        totalTransfers: 4,
        checks: 10,
        totalChecks: 10,
        deletes: 1,
        errors: 0,
        speed: 2048,
        eta: 3,
        elapsedTime: 2.5,
        transferring: [
          {
            name: "notes/hello.md",
            bytes: 512,
            size: 1024,
            percentage: 50,
            speed: 1024,
            eta: 1,
          },
        ],
      },
    });

    const parsed = parseRcloneLogLine(line);
    expect(parsed.progress).toBeDefined();
    expect(parsed.progress?.percentage).toBe(50);
    expect(parsed.progress?.bytes).toBe(5120);
    expect(parsed.progress?.totalBytes).toBe(10240);
    expect(parsed.progress?.transfers).toBe(2);
    expect(parsed.progress?.totalTransfers).toBe(4);
    expect(parsed.progress?.speed).toBe(2048);
    expect(parsed.progress?.eta).toBe(3);
    expect(parsed.progress?.transferring).toHaveLength(1);
    expect(parsed.progress?.transferring?.[0].name).toBe("notes/hello.md");
    expect(parsed.log).toBeUndefined();
  });

  it("strips ANSI escape sequences and detects bisync resync errors", () => {
    const line = JSON.stringify({
      time: "2026-12-14T10:00:01Z",
      level: "error",
      msg: "\u001b[31mBisync aborted. Must run --resync to recover.\u001b[0m",
    });

    const parsed = parseRcloneLogLine(line);
    expect(parsed.log?.level).toBe("error");
    expect(parsed.log?.message).toBe("Bisync aborted. Must run --resync to recover.");
    expect(parsed.needsBisyncResync).toBe(true);
  });

  it("extracts the lock file path from rclone's 'prior lock file found' error", () => {
    // Captured from rclone v1.76.1 with --use-json-log
    const lockPath = "C:\\Users\\Jane Doe\\AppData\\Local\\rclone\\bisync\\C__vault..gdrive_Vault.lck";
    const line = JSON.stringify({
      time: "2026-12-19T16:37:59.9680491+08:00",
      level: "notice",
      msg:
        `Failed to bisync: \u001b[31mprior lock file found: \u001b[93m${lockPath}\u001b[0m \n` +
        "\u001b[0m\u001b[35mTip: this indicates that another bisync run (of these same paths) either is still running or was interrupted before completion. \n" +
        `\u001b[0m\u001b[91mrclone deletefile "${lockPath}"\u001b[0m`,
      source: "cmd/cmd.go:334",
    });

    const parsed = parseRcloneLogLine(line);
    expect(parsed.bisyncLockPath).toBe(lockPath);
    expect(parsed.needsBisyncResync).toBeFalsy();

    expect(extractBisyncLockPath("NOTICE: Failed to bisync: prior lock file found: /home/u/.cache/rclone/bisync/a..b.lck")).toBe(
      "/home/u/.cache/rclone/bisync/a..b.lck",
    );
    expect(extractBisyncLockPath("Bisync aborted. Must run --resync to recover.")).toBeNull();
  });

  it("handles plain text fallback lines gracefully", () => {
    const parsed = parseRcloneLogLine("ERROR : something went wrong");
    expect(parsed.log?.level).toBe("error");
    expect(parsed.log?.message).toBe("ERROR : something went wrong");
  });

  it("formats bytes, speed, duration and strips ANSI", () => {
    expect(stripAnsi("\u001b[32mOK\u001b[0m")).toBe("OK");
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
    expect(formatSpeed(1024 * 1024)).toBe("1.0 MB/s");
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(125)).toBe("2m 5s");
    expect(formatDuration(null)).toBe("-");
  });
});
