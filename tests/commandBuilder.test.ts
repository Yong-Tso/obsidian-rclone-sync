import { describe, expect, it } from "vitest";
import {
  buildProxyEnv,
  buildRcloneArgs,
  maskProxyUrl,
  normalizeProxyUrl,
  parseExtraArgs,
} from "../src/rclone/commandBuilder";
import { DEFAULT_SETTINGS, RclonePluginSettings } from "../src/types";

function makeSettings(overrides: Partial<RclonePluginSettings> = {}): RclonePluginSettings {
  return {
    ...DEFAULT_SETTINGS,
    remotePath: "gdrive:Obsidian/Vault",
    ...overrides,
  };
}

describe("commandBuilder", () => {
  it("parses quoted extra args without shell splitting bugs", () => {
    expect(parseExtraArgs(`--transfers 4 --header "X-Test: a b" --filter '- *.bak'`)).toEqual([
      "--transfers",
      "4",
      "--header",
      "X-Test: a b",
      "--filter",
      "- *.bak",
    ]);
  });

  it("keeps backslashes in Windows paths instead of treating them as escapes", () => {
    expect(parseExtraArgs(String.raw`--workdir C:\Users\me\bisync`)).toEqual(["--workdir", String.raw`C:\Users\me\bisync`]);
    expect(parseExtraArgs(String.raw`--config "C:\Program Files\rclone\rclone.conf"`)).toEqual([
      "--config",
      String.raw`C:\Program Files\rclone\rclone.conf`,
    ]);
    expect(parseExtraArgs(String.raw`--workdir '\\server\share\work dir'`)).toEqual([
      "--workdir",
      String.raw`\\server\share\work dir`,
    ]);
    expect(parseExtraArgs(String.raw`--workdir \\server\share`)).toEqual(["--workdir", String.raw`\\server\share`]);
    expect(parseExtraArgs("--exclude C:\\tmp\\")).toEqual(["--exclude", "C:\\tmp\\"]);
  });

  it("still supports escaping quotes and spaces with a backslash", () => {
    expect(parseExtraArgs(String.raw`--header "X-Name: \"quoted\""`)).toEqual(["--header", `X-Name: "quoted"`]);
    expect(parseExtraArgs(String.raw`--filter it\'s`)).toEqual(["--filter", "it's"]);
    expect(parseExtraArgs(String.raw`--workdir /tmp/my\ dir --fast-list`)).toEqual(["--workdir", "/tmp/my dir", "--fast-list"]);
  });

  it("builds bisync args with conflict strategy, ignore file, resync, and dry-run", () => {
    const args = buildRcloneArgs({
      localPath: "/vault",
      settings: makeSettings({
        syncMode: "bisync",
        conflictStrategy: "newer",
        rcloneConfigPath: "/custom/rclone.conf",
        extraArgs: "--transfers 4",
      }),
      ignoreFilePath: "/vault/.rcloneignore",
      options: { resync: true, dryRun: true },
    });

    expect(args.slice(0, 3)).toEqual(["bisync", "/vault", "gdrive:Obsidian/Vault"]);
    expect(args).toContain("--resilient");
    expect(args).toContain("--recover");
    expect(args).toContain("--conflict-resolve");
    expect(args).toContain("newer");
    expect(args).toContain("--resync");
    expect(args).toContain("--config");
    expect(args).toContain("/custom/rclone.conf");
    expect(args).toContain("--exclude-from");
    expect(args).toContain("/vault/.rcloneignore");
    expect(args).toContain("--dry-run");
    expect(args).toContain("--use-json-log");
    expect(args).toContain("--transfers");
    expect(args).toContain("4");
  });

  it("adds --max-lock to bisync only, and respects a user-supplied value", () => {
    const bisync = buildRcloneArgs({ localPath: "/vault", settings: makeSettings({ syncMode: "bisync" }) });
    const idx = bisync.indexOf("--max-lock");
    expect(idx).toBeGreaterThan(-1);
    expect(bisync[idx + 1]).toBe("2m");

    const push = buildRcloneArgs({ localPath: "/vault", settings: makeSettings({ syncMode: "push" }) });
    expect(push).not.toContain("--max-lock");

    for (const extraArgs of ["--max-lock 10m", "--transfers 4 --max-lock=5m"]) {
      const custom = buildRcloneArgs({
        localPath: "/vault",
        settings: makeSettings({ syncMode: "bisync", extraArgs }),
      });
      expect(custom.filter((a) => a.startsWith("--max-lock"))).toHaveLength(1);
    }
  });

  it("builds push and pull sync directions correctly", () => {
    const pushArgs = buildRcloneArgs({
      localPath: "/vault",
      settings: makeSettings({ syncMode: "push", enableIgnoreFile: false }),
    });
    expect(pushArgs.slice(0, 3)).toEqual(["sync", "/vault", "gdrive:Obsidian/Vault"]);
    expect(pushArgs).not.toContain("--exclude-from");

    const pullArgs = buildRcloneArgs({
      localPath: "/vault",
      settings: makeSettings({ syncMode: "pull" }),
    });
    expect(pullArgs.slice(0, 3)).toEqual(["sync", "gdrive:Obsidian/Vault", "/vault"]);
  });

  it("throws when remotePath is empty", () => {
    expect(() =>
      buildRcloneArgs({
        localPath: "/vault",
        settings: makeSettings({ remotePath: "   " }),
      }),
    ).toThrow(/Remote path is not configured/);
  });

  it("normalizes, builds env vars for, and masks proxy URLs", () => {
    expect(normalizeProxyUrl("   ")).toBe("");
    expect(normalizeProxyUrl("127.0.0.1:7890")).toBe("http://127.0.0.1:7890");
    expect(normalizeProxyUrl("socks5://127.0.0.1:7891")).toBe("socks5://127.0.0.1:7891");

    expect(buildProxyEnv("")).toEqual({});
    expect(buildProxyEnv("socks5://127.0.0.1:7891")).toEqual({
      HTTP_PROXY: "socks5://127.0.0.1:7891",
      HTTPS_PROXY: "socks5://127.0.0.1:7891",
      ALL_PROXY: "socks5://127.0.0.1:7891",
      http_proxy: "socks5://127.0.0.1:7891",
      https_proxy: "socks5://127.0.0.1:7891",
      all_proxy: "socks5://127.0.0.1:7891",
    });

    expect(maskProxyUrl("http://127.0.0.1:7890")).toBe("http://127.0.0.1:7890");
    expect(maskProxyUrl("http://alice:secret@127.0.0.1:7890")).toBe("http://alice:***@127.0.0.1:7890");
    expect(maskProxyUrl("socks5://:onlypass@127.0.0.1:1080")).toBe("socks5://***@127.0.0.1:1080");
  });
});
