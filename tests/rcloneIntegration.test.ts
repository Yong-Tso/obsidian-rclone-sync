import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { IgnoreManager } from "../src/ignore/ignoreManager";
import { buildRcloneArgs } from "../src/rclone/commandBuilder";
import { checkRcloneVersion } from "../src/rclone/rcloneBinary";
import { executeRclone } from "../src/rclone/rcloneRunner";
import { DEFAULT_SETTINGS, SyncProgress } from "../src/types";

describe("real rclone integration (local filesystem)", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("syncs files with .rcloneignore and reports structured progress", async () => {
    let binary: string;
    try {
      const info = await checkRcloneVersion();
      binary = info.binary;
    } catch {
      // Skip if rclone is not installed on CI machine
      return;
    }

    const localDir = await mkdtemp(path.join(os.tmpdir(), "obs-rclone-local-"));
    const remoteDir = await mkdtemp(path.join(os.tmpdir(), "obs-rclone-remote-"));
    const workDir = await mkdtemp(path.join(os.tmpdir(), "obs-rclone-work-"));
    tempDirs.push(localDir, remoteDir, workDir);

    const ignoreManager = new IgnoreManager(
      () => localDir,
      () => ".rcloneignore",
      () => ".vault-config",
    );
    await ignoreManager.ensureExists();
    await writeFile(path.join(localDir, "hello.md"), "# Hello Obsidian\n", "utf8");
    await writeFile(path.join(localDir, "ignored.tmp"), "should not sync", "utf8");

    const settings = {
      ...DEFAULT_SETTINGS,
      remotePath: remoteDir,
      syncMode: "bisync" as const,
      enableIgnoreFile: true,
    };

    const ignorePath = await ignoreManager.getExistingPath();
    expect(ignorePath).toBe(path.join(localDir, ".rcloneignore"));

    const progressUpdates: SyncProgress[] = [];
    const args = buildRcloneArgs({
      localPath: localDir,
      settings,
      ignoreFilePath: ignorePath,
      options: { resync: true },
      bisyncWorkDir: workDir,
    });

    const run1 = executeRclone(binary, args, {
      cwd: localDir,
      callbacks: {
        onProgress: (p) => progressUpdates.push(p),
      },
    });
    const outcome1 = await run1.promise;

    expect(outcome1.success).toBe(true);
    expect(outcome1.exitCode).toBe(0);
    expect(progressUpdates.length).toBeGreaterThan(0);
    expect(outcome1.finalProgress.percentage).toBe(100);

    // hello.md was synced
    const syncedNote = await readFile(path.join(remoteDir, "hello.md"), "utf8");
    expect(syncedNote).toBe("# Hello Obsidian\n");

    // ignored.tmp was excluded by .rcloneignore (*.tmp)
    await expect(readFile(path.join(remoteDir, "ignored.tmp"), "utf8")).rejects.toThrow();

    // Now test bidirectional change: edit on remote, add on local, run incremental bisync (no --resync)
    await writeFile(path.join(remoteDir, "from-remote.md"), "remote note", "utf8");
    await writeFile(path.join(localDir, "from-local.md"), "local note", "utf8");

    const args2 = buildRcloneArgs({
      localPath: localDir,
      settings,
      ignoreFilePath: ignorePath,
      options: { resync: false },
      bisyncWorkDir: workDir,
    });
    const outcome2 = await executeRclone(binary, args2, { cwd: localDir }).promise;
    expect(outcome2.success).toBe(true);

    expect(await readFile(path.join(localDir, "from-remote.md"), "utf8")).toBe("remote note");
    expect(await readFile(path.join(remoteDir, "from-local.md"), "utf8")).toBe("local note");
  });
});
