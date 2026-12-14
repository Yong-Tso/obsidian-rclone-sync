import { describe, expect, it } from "vitest";
import {
  isPathCompatibleWithPlatform,
  mergeLoadedSettings,
  splitSettings,
} from "../src/settingsStore";
import { DEFAULT_SETTINGS } from "../src/types";

describe("settingsStore (device-local vs shared settings)", () => {
  it("splits device-local fields out of shared data.json payload", () => {
    const { shared, local } = splitSettings({
      ...DEFAULT_SETTINGS,
      remotePath: "koofr:Notes/DEV",
      rclonePath: "/opt/homebrew/bin/rclone",
      rcloneConfigPath: "/Users/dev/.config/rclone/rclone.conf",
      proxyUrl: "http://127.0.0.1:7890",
    });

    expect(shared.remotePath).toBe("koofr:Notes/DEV");
    expect("rclonePath" in shared).toBe(false);
    expect("rcloneConfigPath" in shared).toBe(false);
    expect("proxyUrl" in shared).toBe(false);

    expect(local).toEqual({
      rclonePath: "/opt/homebrew/bin/rclone",
      rcloneConfigPath: "/Users/dev/.config/rclone/rclone.conf",
      proxyUrl: "http://127.0.0.1:7890",
    });
  });

  it("prefers device-local values over legacy data.json values", () => {
    const { settings, migratedLegacyLocalFields } = mergeLoadedSettings(
      {
        remotePath: "koofr:Notes/DEV",
        rclonePath: "/opt/homebrew/bin/rclone",
        proxyUrl: "http://127.0.0.1:7890",
      },
      {
        rclonePath: "C:\\rclone\\rclone.exe",
        rcloneConfigPath: "",
        proxyUrl: "socks5://127.0.0.1:10808",
      },
      "win32",
    );

    expect(migratedLegacyLocalFields).toBe(true);
    expect(settings.remotePath).toBe("koofr:Notes/DEV");
    expect(settings.rclonePath).toBe("C:\\rclone\\rclone.exe");
    expect(settings.proxyUrl).toBe("socks5://127.0.0.1:10808");
  });

  it("migrates legacy paths only when compatible with the current OS", () => {
    expect(isPathCompatibleWithPlatform("/opt/homebrew/bin/rclone", "darwin")).toBe(true);
    expect(isPathCompatibleWithPlatform("/opt/homebrew/bin/rclone", "win32")).toBe(false);
    expect(isPathCompatibleWithPlatform("C:\\rclone\\rclone.exe", "win32")).toBe(true);
    expect(isPathCompatibleWithPlatform("C:\\rclone\\rclone.exe", "darwin")).toBe(false);

    // Mac legacy path synced into Windows -> safely ignored on win32
    const onWindows = mergeLoadedSettings(
      {
        remotePath: "koofr:Notes/DEV",
        rclonePath: "/opt/homebrew/bin/rclone",
        rcloneConfigPath: "/Users/dev/.config/rclone/rclone.conf",
        proxyUrl: "http://127.0.0.1:7890",
      },
      null,
      "win32",
    );
    expect(onWindows.migratedLegacyLocalFields).toBe(true);
    expect(onWindows.settings.rclonePath).toBe("");
    expect(onWindows.settings.rcloneConfigPath).toBe("");
    expect(onWindows.settings.proxyUrl).toBe("http://127.0.0.1:7890");

    // Mac legacy path on macOS -> preserved during migration
    const onMac = mergeLoadedSettings(
      {
        remotePath: "koofr:Notes/DEV",
        rclonePath: "/opt/homebrew/bin/rclone",
      },
      null,
      "darwin",
    );
    expect(onMac.migratedLegacyLocalFields).toBe(true);
    expect(onMac.settings.rclonePath).toBe("/opt/homebrew/bin/rclone");
  });

  it("does not flag migration when data.json already contains only shared fields", () => {
    const { settings, migratedLegacyLocalFields } = mergeLoadedSettings(
      { remotePath: "filen:Vault" },
      { rclonePath: "/usr/bin/rclone", rcloneConfigPath: "", proxyUrl: "" },
      "linux",
    );
    expect(migratedLegacyLocalFields).toBe(false);
    expect(settings.remotePath).toBe("filen:Vault");
    expect(settings.rclonePath).toBe("/usr/bin/rclone");
  });
});
