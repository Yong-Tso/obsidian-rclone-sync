import { execFile } from "child_process";
import { constants as fsConstants } from "fs";
import { access } from "fs/promises";
import * as os from "os";
import * as path from "path";

const CANDIDATE_PATHS: Record<string, string[]> = {
  darwin: [
    "/opt/homebrew/bin/rclone",
    "/usr/local/bin/rclone",
    "/usr/bin/rclone",
    path.join(os.homedir(), ".local", "bin", "rclone"),
  ],
  linux: [
    "/usr/bin/rclone",
    "/usr/local/bin/rclone",
    "/snap/bin/rclone",
    path.join(os.homedir(), ".local", "bin", "rclone"),
  ],
  win32: [
    "C:\\Program Files\\rclone\\rclone.exe",
    "C:\\rclone\\rclone.exe",
    path.join(os.homedir(), "scoop", "shims", "rclone.exe"),
    path.join(os.homedir(), "AppData", "Local", "Microsoft", "WinGet", "Links", "rclone.exe"),
  ],
};

async function isExecutable(filePath: string): Promise<boolean> {
  try {
    await access(filePath, process.platform === "win32" ? fsConstants.F_OK : fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function resolveRcloneBinary(configuredPath?: string): Promise<string> {
  const trimmed = configuredPath?.trim();
  if (trimmed) {
    return trimmed;
  }

  const candidates = CANDIDATE_PATHS[process.platform] ?? [];
  for (const candidate of candidates) {
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }

  // Fall back to PATH lookup
  return process.platform === "win32" ? "rclone.exe" : "rclone";
}

function runQuickCommand(
  binary: string,
  args: string[],
  timeoutMs = 10_000,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(binary, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr?.trim() || error.message));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

export async function checkRcloneVersion(
  configuredPath?: string,
): Promise<{ binary: string; version: string }> {
  const binary = await resolveRcloneBinary(configuredPath);
  const { stdout } = await runQuickCommand(binary, ["version"]);
  const firstLine = stdout.split(/\r?\n/).find((line) => line.trim().length > 0) ?? stdout.trim();
  return { binary, version: firstLine };
}

export async function listRcloneRemotes(
  configuredPath?: string,
  configPath?: string,
): Promise<string[]> {
  const binary = await resolveRcloneBinary(configuredPath);
  const args = ["listremotes"];
  if (configPath?.trim()) {
    args.push("--config", configPath.trim());
  }
  const { stdout } = await runQuickCommand(binary, args);
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
