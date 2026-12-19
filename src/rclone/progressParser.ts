import { t } from "../i18n";
import { SyncLogEntry, SyncProgress, TransferringFile } from "../types";

const ANSI_REGEX = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9;]*[a-zA-Z]`, "g");

export function stripAnsi(input: string): string {
  return input.replace(ANSI_REGEX, "");
}

interface RcloneTransferringRaw {
  name?: string;
  bytes?: number;
  size?: number;
  percentage?: number;
  speed?: number;
  speedAvg?: number;
  eta?: number | null;
}

interface RcloneStatsRaw {
  bytes?: number;
  totalBytes?: number;
  transfers?: number;
  totalTransfers?: number;
  checks?: number;
  totalChecks?: number;
  deletes?: number;
  errors?: number;
  speed?: number;
  eta?: number | null;
  elapsedTime?: number;
  transferring?: RcloneTransferringRaw[];
}

interface RcloneJsonLogRaw {
  time?: string;
  level?: string;
  msg?: string;
  object?: string;
  stats?: RcloneStatsRaw;
}

export interface ParsedLine {
  log?: SyncLogEntry;
  progress?: Partial<SyncProgress>;
  needsBisyncResync?: boolean;
  /** Set when bisync refused to start because a prior lock file exists. */
  bisyncLockPath?: string;
}

/**
 * Extracts the lock file path from rclone's "prior lock file found: <path>" error.
 * Paths may contain spaces, so match lazily up to the ".lck" extension.
 */
export function extractBisyncLockPath(message: string): string | null {
  const match = /prior lock file found:\s*(\S.*?\.lck)\b/i.exec(message);
  return match ? match[1] : null;
}

const BISYNC_RESYNC_PATTERNS = [
  "cannot find prior path1 or path2 listings",
  "must run --resync",
  "critical error",
  "bisync aborted",
  "needs resync",
];

export function detectNeedsBisyncResync(message: string): boolean {
  const lower = message.toLowerCase();
  return BISYNC_RESYNC_PATTERNS.some((p) => lower.includes(p));
}

function normalizeLevel(raw?: string): SyncLogEntry["level"] {
  switch (raw?.toLowerCase()) {
    case "error":
    case "critical":
    case "fatal":
      return "error";
    case "warning":
    case "warn":
      return "warning";
    case "notice":
      return "notice";
    case "debug":
      return "debug";
    default:
      return "info";
  }
}

export function computePercentage(stats: RcloneStatsRaw): number | null {
  const bytes = stats.bytes ?? 0;
  const totalBytes = stats.totalBytes ?? 0;
  const transfers = stats.transfers ?? 0;
  const totalTransfers = stats.totalTransfers ?? 0;
  const checks = stats.checks ?? 0;
  const totalChecks = stats.totalChecks ?? 0;

  if (totalBytes > 0) {
    return Math.min(100, Math.max(0, Math.round((bytes / totalBytes) * 100)));
  }
  if (totalTransfers > 0) {
    return Math.min(100, Math.max(0, Math.round((transfers / totalTransfers) * 100)));
  }
  if (totalChecks > 0) {
    return Math.min(100, Math.max(0, Math.round((checks / totalChecks) * 100)));
  }
  return null;
}

function inferPhase(stats: RcloneStatsRaw): string {
  const transferringCount = stats.transferring?.length ?? 0;
  if (transferringCount > 0) {
    return t("phase.transferring", { count: transferringCount });
  }
  if ((stats.totalTransfers ?? 0) > 0 && (stats.transfers ?? 0) >= (stats.totalTransfers ?? 0)) {
    return t("phase.finalizing");
  }
  if ((stats.totalChecks ?? 0) > 0 && (stats.checks ?? 0) < (stats.totalChecks ?? 0)) {
    return t("phase.checking", { checks: stats.checks ?? 0, total: stats.totalChecks ?? 0 });
  }
  return t("phase.scanning");
}

export function parseRcloneLogLine(rawLine: string): ParsedLine {
  const trimmed = rawLine.trim();
  if (!trimmed) {
    return {};
  }

  // Try parsing JSON line produced by --use-json-log
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as RcloneJsonLogRaw;
      const cleanMsg = stripAnsi(parsed.msg ?? "").trim();
      const timestamp = parsed.time ?? new Date().toISOString();
      const level = normalizeLevel(parsed.level);

      const result: ParsedLine = {};

      if (parsed.stats) {
        const s = parsed.stats;
        const transferring: TransferringFile[] = (s.transferring ?? []).map((item) => ({
          name: item.name ?? "",
          bytes: item.bytes ?? 0,
          size: item.size ?? 0,
          percentage:
            typeof item.percentage === "number"
              ? item.percentage
              : item.size && item.size > 0
                ? Math.round(((item.bytes ?? 0) / item.size) * 100)
                : 0,
          speed: item.speed ?? item.speedAvg ?? 0,
          eta: item.eta ?? null,
        }));

        result.progress = {
          percentage: computePercentage(s),
          bytes: s.bytes ?? 0,
          totalBytes: s.totalBytes ?? 0,
          transfers: s.transfers ?? 0,
          totalTransfers: s.totalTransfers ?? 0,
          checks: s.checks ?? 0,
          totalChecks: s.totalChecks ?? 0,
          deletes: s.deletes ?? 0,
          errors: s.errors ?? 0,
          speed: s.speed ?? 0,
          eta: s.eta ?? null,
          elapsedTime: s.elapsedTime ?? 0,
          transferring,
          phase: inferPhase(s),
        };
      }

      if (cleanMsg && !parsed.stats) {
        result.log = {
          timestamp,
          level,
          message: cleanMsg,
          object: parsed.object,
        };
        if (detectNeedsBisyncResync(cleanMsg)) {
          result.needsBisyncResync = true;
        }
        const lockPath = extractBisyncLockPath(cleanMsg);
        if (lockPath) {
          result.bisyncLockPath = lockPath;
        }
      }

      return result;
    } catch {
      // Fall through to plain-text handling
    }
  }

  const cleanText = stripAnsi(trimmed);
  const isErr = /\b(ERROR|CRITICAL|FATAL)\b/i.test(cleanText);
  return {
    log: {
      timestamp: new Date().toISOString(),
      level: isErr ? "error" : "info",
      message: cleanText,
    },
    needsBisyncResync: detectNeedsBisyncResync(cleanText),
    bisyncLockPath: extractBisyncLockPath(cleanText) ?? undefined,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  return unitIdx === 0 ? `${Math.round(value)} B` : `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIdx]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return "0 B/s";
  }
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "-";
  }
  const totalSec = Math.round(seconds);
  if (totalSec < 60) {
    return `${totalSec}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    return `${mins}m ${secs}s`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m`;
}
