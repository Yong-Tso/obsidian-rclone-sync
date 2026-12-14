import {
  DEFAULT_LOCAL_SETTINGS,
  DEFAULT_SHARED_SETTINGS,
  LocalDeviceSettings,
  RclonePluginSettings,
  SharedPluginSettings,
} from "./types";

export const DEVICE_SETTINGS_STORAGE_KEY = "rclone-sync:device-settings";

const LOCAL_KEYS: ReadonlyArray<keyof LocalDeviceSettings> = [
  "rclonePath",
  "rcloneConfigPath",
  "proxyUrl",
];

/**
 * Checks whether a legacy filesystem path from data.json is compatible with the
 * current operating system (prevents migrating a macOS path onto Windows or vice versa).
 */
export function isPathCompatibleWithPlatform(
  filePath: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const trimmed = filePath.trim();
  if (!trimmed) {
    return true;
  }
  const looksWindows = /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\");
  const looksPosixAbsolute = trimmed.startsWith("/");
  if (platform === "win32") {
    return !looksPosixAbsolute;
  }
  return !looksWindows;
}

/**
 * Splits merged runtime settings into vault-shared settings (for data.json)
 * and device-local settings (for Obsidian's local storage).
 */
export function splitSettings(settings: RclonePluginSettings): {
  shared: SharedPluginSettings;
  local: LocalDeviceSettings;
} {
  const local: LocalDeviceSettings = {
    rclonePath: settings.rclonePath,
    rcloneConfigPath: settings.rcloneConfigPath,
    proxyUrl: settings.proxyUrl,
  };

  const shared: SharedPluginSettings = {
    remotePath: settings.remotePath,
    syncMode: settings.syncMode,
    conflictStrategy: settings.conflictStrategy,
    ignoreFileName: settings.ignoreFileName,
    enableIgnoreFile: settings.enableIgnoreFile,
    extraArgs: settings.extraArgs,
    syncTimeoutMinutes: settings.syncTimeoutMinutes,
    autoSyncOnStartup: settings.autoSyncOnStartup,
    startupDelaySeconds: settings.startupDelaySeconds,
    autoSyncIntervalEnabled: settings.autoSyncIntervalEnabled,
    autoSyncIntervalMinutes: settings.autoSyncIntervalMinutes,
    autoSyncOnFileChange: settings.autoSyncOnFileChange,
    fileChangeDebounceSeconds: settings.fileChangeDebounceSeconds,
    notificationMode: settings.notificationMode,
  };

  return { shared, local };
}

/**
 * Merges shared settings loaded from data.json with device-local settings loaded from
 * Obsidian's local storage, transparently migrating legacy device fields from data.json.
 */
export function mergeLoadedSettings(
  rawShared: Partial<RclonePluginSettings> | null | undefined,
  rawLocal: Partial<LocalDeviceSettings> | null | undefined,
  platform: NodeJS.Platform = process.platform,
): {
  settings: RclonePluginSettings;
  migratedLegacyLocalFields: boolean;
} {
  const sharedSource = rawShared && typeof rawShared === "object" ? rawShared : {};
  const localSource = rawLocal && typeof rawLocal === "object" ? rawLocal : {};

  const migratedLegacyLocalFields = LOCAL_KEYS.some((key) =>
    Object.prototype.hasOwnProperty.call(sharedSource, key),
  );

  const pickLocalPath = (key: "rclonePath" | "rcloneConfigPath"): string => {
    if (typeof localSource[key] === "string") {
      return localSource[key];
    }
    const legacy = sharedSource[key];
    if (typeof legacy === "string" && isPathCompatibleWithPlatform(legacy, platform)) {
      return legacy;
    }
    return DEFAULT_LOCAL_SETTINGS[key];
  };

  const pickLocalProxy = (): string => {
    if (typeof localSource.proxyUrl === "string") {
      return localSource.proxyUrl;
    }
    if (typeof sharedSource.proxyUrl === "string") {
      return sharedSource.proxyUrl;
    }
    return DEFAULT_LOCAL_SETTINGS.proxyUrl;
  };

  const local: LocalDeviceSettings = {
    rclonePath: pickLocalPath("rclonePath"),
    rcloneConfigPath: pickLocalPath("rcloneConfigPath"),
    proxyUrl: pickLocalProxy(),
  };

  const shared: SharedPluginSettings = {
    ...DEFAULT_SHARED_SETTINGS,
    remotePath:
      typeof sharedSource.remotePath === "string"
        ? sharedSource.remotePath
        : DEFAULT_SHARED_SETTINGS.remotePath,
    syncMode: sharedSource.syncMode ?? DEFAULT_SHARED_SETTINGS.syncMode,
    conflictStrategy: sharedSource.conflictStrategy ?? DEFAULT_SHARED_SETTINGS.conflictStrategy,
    ignoreFileName:
      typeof sharedSource.ignoreFileName === "string"
        ? sharedSource.ignoreFileName
        : DEFAULT_SHARED_SETTINGS.ignoreFileName,
    enableIgnoreFile:
      typeof sharedSource.enableIgnoreFile === "boolean"
        ? sharedSource.enableIgnoreFile
        : DEFAULT_SHARED_SETTINGS.enableIgnoreFile,
    extraArgs:
      typeof sharedSource.extraArgs === "string"
        ? sharedSource.extraArgs
        : DEFAULT_SHARED_SETTINGS.extraArgs,
    syncTimeoutMinutes:
      typeof sharedSource.syncTimeoutMinutes === "number"
        ? sharedSource.syncTimeoutMinutes
        : DEFAULT_SHARED_SETTINGS.syncTimeoutMinutes,
    autoSyncOnStartup:
      typeof sharedSource.autoSyncOnStartup === "boolean"
        ? sharedSource.autoSyncOnStartup
        : DEFAULT_SHARED_SETTINGS.autoSyncOnStartup,
    startupDelaySeconds:
      typeof sharedSource.startupDelaySeconds === "number"
        ? sharedSource.startupDelaySeconds
        : DEFAULT_SHARED_SETTINGS.startupDelaySeconds,
    autoSyncIntervalEnabled:
      typeof sharedSource.autoSyncIntervalEnabled === "boolean"
        ? sharedSource.autoSyncIntervalEnabled
        : DEFAULT_SHARED_SETTINGS.autoSyncIntervalEnabled,
    autoSyncIntervalMinutes:
      typeof sharedSource.autoSyncIntervalMinutes === "number"
        ? sharedSource.autoSyncIntervalMinutes
        : DEFAULT_SHARED_SETTINGS.autoSyncIntervalMinutes,
    autoSyncOnFileChange:
      typeof sharedSource.autoSyncOnFileChange === "boolean"
        ? sharedSource.autoSyncOnFileChange
        : DEFAULT_SHARED_SETTINGS.autoSyncOnFileChange,
    fileChangeDebounceSeconds:
      typeof sharedSource.fileChangeDebounceSeconds === "number"
        ? sharedSource.fileChangeDebounceSeconds
        : DEFAULT_SHARED_SETTINGS.fileChangeDebounceSeconds,
    notificationMode: sharedSource.notificationMode ?? DEFAULT_SHARED_SETTINGS.notificationMode,
  };

  return {
    settings: { ...shared, ...local },
    migratedLegacyLocalFields,
  };
}
