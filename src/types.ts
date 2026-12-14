import { t } from "./i18n";

export type SyncMode = "bisync" | "push" | "pull";

export type ConflictStrategy =
  | "newer"
  | "older"
  | "larger"
  | "smaller"
  | "path1"
  | "path2"
  | "none";

export type SyncTrigger = "manual" | "interval" | "file-change" | "startup";

export type SyncState = "idle" | "syncing" | "cancelling";

export type NotificationMode = "all" | "errors-only" | "manual-and-errors";

export interface RclonePluginSettings {
  /** Path to rclone executable. Empty means auto-detect. */
  rclonePath: string;
  /** Optional custom rclone.conf path. Empty means rclone default. */
  rcloneConfigPath: string;
  /** Remote destination path, e.g. "gdrive:Obsidian/MyVault". */
  remotePath: string;
  /** Sync mode: bidirectional (bisync), one-way push, or one-way pull. */
  syncMode: SyncMode;
  /** Bisync conflict resolution strategy. */
  conflictStrategy: ConflictStrategy;
  /** Ignore file name relative to vault root. */
  ignoreFileName: string;
  /** Whether to pass --exclude-from using ignoreFileName when it exists. */
  enableIgnoreFile: boolean;
  /** Optional proxy URL for rclone (e.g. "http://127.0.0.1:7890" or "socks5://127.0.0.1:7891"). */
  proxyUrl: string;
  /** Extra CLI arguments appended to rclone command. */
  extraArgs: string;
  /** Timeout in minutes for a single rclone execution (0 = no timeout). */
  syncTimeoutMinutes: number;

  /** Auto-sync on Obsidian startup. */
  autoSyncOnStartup: boolean;
  /** Delay in seconds before startup sync runs. */
  startupDelaySeconds: number;

  /** Periodic interval auto-sync. */
  autoSyncIntervalEnabled: boolean;
  /** Interval in minutes between periodic syncs. */
  autoSyncIntervalMinutes: number;

  /** Debounced auto-sync after file changes. */
  autoSyncOnFileChange: boolean;
  /** Debounce delay in seconds after last file edit. */
  fileChangeDebounceSeconds: number;

  /** When to display Obsidian Notice popups for sync completion. */
  notificationMode: NotificationMode;
}

export const DEFAULT_SETTINGS: RclonePluginSettings = {
  rclonePath: "",
  rcloneConfigPath: "",
  remotePath: "",
  syncMode: "bisync",
  conflictStrategy: "newer",
  ignoreFileName: ".rcloneignore",
  enableIgnoreFile: true,
  proxyUrl: "",
  extraArgs: "",
  syncTimeoutMinutes: 15,

  autoSyncOnStartup: false,
  startupDelaySeconds: 5,

  autoSyncIntervalEnabled: false,
  autoSyncIntervalMinutes: 10,

  autoSyncOnFileChange: false,
  fileChangeDebounceSeconds: 30,

  notificationMode: "manual-and-errors",
};

export interface TransferringFile {
  name: string;
  bytes: number;
  size: number;
  percentage: number;
  speed: number;
  eta: number | null;
}

export interface SyncProgress {
  /** 0..100 when totalBytes > 0, or null when indeterminate (e.g. scanning). */
  percentage: number | null;
  bytes: number;
  totalBytes: number;
  transfers: number;
  totalTransfers: number;
  checks: number;
  totalChecks: number;
  deletes: number;
  errors: number;
  speed: number;
  eta: number | null;
  elapsedTime: number;
  transferring: TransferringFile[];
  phase: string;
}

export interface SyncLogEntry {
  timestamp: string;
  level: "debug" | "info" | "notice" | "warning" | "error";
  message: string;
  object?: string;
}

export interface SyncRunOptions {
  mode?: SyncMode;
  dryRun?: boolean;
  resync?: boolean;
}

export interface SyncRunInfo {
  id: number;
  trigger: SyncTrigger;
  mode: SyncMode;
  dryRun: boolean;
  resync: boolean;
  startedAt: number;
  progress: SyncProgress;
}

export interface PendingSyncRequest {
  trigger: SyncTrigger;
  options: SyncRunOptions;
  queuedAt: number;
  coalescedCount: number;
}

export interface SyncResult {
  id: number;
  trigger: SyncTrigger;
  mode: SyncMode;
  dryRun: boolean;
  resync: boolean;
  success: boolean;
  cancelled: boolean;
  timedOut: boolean;
  needsBisyncResync: boolean;
  exitCode: number | null;
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  errorMessage?: string;
  finalProgress: SyncProgress;
  logs: SyncLogEntry[];
}

export interface OverlapEvent {
  incomingTrigger: SyncTrigger;
  action: "queued" | "already-queued" | "skipped";
  currentRun: SyncRunInfo;
  pendingRequest: PendingSyncRequest | null;
}

export function createInitialProgress(): SyncProgress {
  return {
    percentage: null,
    bytes: 0,
    totalBytes: 0,
    transfers: 0,
    totalTransfers: 0,
    checks: 0,
    totalChecks: 0,
    deletes: 0,
    errors: 0,
    speed: 0,
    eta: null,
    elapsedTime: 0,
    transferring: [],
    phase: t("phase.connecting"),
  };
}
