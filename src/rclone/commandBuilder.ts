import { t } from "../i18n";
import { RclonePluginSettings, SyncMode, SyncRunOptions } from "../types";

/**
 * Normalizes a user-configured proxy string.
 * Bare "host:port" values default to "http://host:port".
 */
export function normalizeProxyUrl(raw?: string): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return "";
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

/**
 * Builds standard HTTP/HTTPS/SOCKS proxy environment variables for rclone.
 */
export function buildProxyEnv(proxyUrl?: string): Record<string, string> {
  const normalized = normalizeProxyUrl(proxyUrl);
  if (!normalized) {
    return {};
  }
  return {
    HTTP_PROXY: normalized,
    HTTPS_PROXY: normalized,
    ALL_PROXY: normalized,
    http_proxy: normalized,
    https_proxy: normalized,
    all_proxy: normalized,
  };
}

/**
 * Redacts embedded credentials from a proxy URL before writing to logs.
 */
export function maskProxyUrl(proxyUrl: string): string {
  const normalized = normalizeProxyUrl(proxyUrl);
  if (!normalized) {
    return "";
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.username || parsed.password) {
      const userPart = parsed.username ? `${decodeURIComponent(parsed.username)}:***` : "***";
      const hostPart = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
      const pathPart = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
      return `${parsed.protocol}//${userPart}@${hostPart}${pathPart}`;
    }
    return normalized;
  } catch {
    return normalized.replace(/\/\/[^/@]+@/, "//***@");
  }
}

/**
 * Splits a CLI argument string into an argv array, supporting single/double quotes
 * without invoking a shell.
 *
 * A backslash only escapes the next character when that character is a quote or
 * whitespace (`\"`, `\'`, `\ `; inside double quotes only `\"`). Every other
 * backslash is kept as-is, so Windows paths such as `C:\Users\me\rclone.conf`
 * and `\\server\share` survive unchanged.
 */
export function parseExtraArgs(raw: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;

  const isEscapable = (next: string | undefined): boolean => {
    if (next === undefined) {
      return false;
    }
    if (quote === '"') {
      return next === '"';
    }
    return next === '"' || next === "'" || /\s/.test(next);
  };

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && quote !== "'" && isEscapable(raw[i + 1])) {
      current += raw[i + 1];
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        args.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    args.push(current);
  }
  return args;
}

/** Expiry for bisync lock files; 2m is the smallest value rclone accepts. */
export const BISYNC_MAX_LOCK = "2m";

export interface BuildCommandParams {
  localPath: string;
  settings: RclonePluginSettings;
  ignoreFilePath?: string | null;
  options?: SyncRunOptions;
  bisyncWorkDir?: string;
}

export function buildRcloneArgs(params: BuildCommandParams): string[] {
  const { localPath, settings, ignoreFilePath, options = {}, bisyncWorkDir } = params;
  const mode: SyncMode = options.mode ?? settings.syncMode;
  const remotePath = settings.remotePath.trim();

  if (!remotePath) {
    throw new Error(t("error.emptyRemotePath"));
  }

  const args: string[] = [];

  if (mode === "bisync") {
    args.push("bisync", localPath, remotePath);
    args.push("--resilient", "--recover", "--create-empty-src-dirs");
    if (settings.conflictStrategy && settings.conflictStrategy !== "none") {
      args.push("--conflict-resolve", settings.conflictStrategy);
    }
    if (options.resync) {
      args.push("--resync");
    }
    if (bisyncWorkDir) {
      args.push("--workdir", bisyncWorkDir);
    }
    // Let a lock left by an interrupted run (cancel, timeout, crash) expire on its own.
    // rclone renews the lock while it runs, so this never steals a live run's lock.
    if (!/(^|\s)--max-lock(\s|=|$)/.test(settings.extraArgs)) {
      args.push("--max-lock", BISYNC_MAX_LOCK);
    }
  } else if (mode === "push") {
    args.push("sync", localPath, remotePath);
  } else if (mode === "pull") {
    args.push("sync", remotePath, localPath);
  } else {
    throw new Error(t("error.unsupportedMode", { mode: String(mode) }));
  }

  if (settings.rcloneConfigPath.trim()) {
    args.push("--config", settings.rcloneConfigPath.trim());
  }

  if (settings.enableIgnoreFile && ignoreFilePath) {
    args.push("--exclude-from", ignoreFilePath);
  }

  if (options.dryRun) {
    args.push("--dry-run");
  }

  // Structured progress & verbose logs on stderr
  args.push("--use-json-log", "--stats", "1s", "--stats-log-level", "NOTICE", "-v");

  if (settings.extraArgs.trim()) {
    args.push(...parseExtraArgs(settings.extraArgs));
  }

  return args;
}
