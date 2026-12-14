import { constants as fsConstants } from "fs";
import { access, mkdir, readFile, writeFile } from "fs/promises";
import * as path from "path";
import { detectLocale } from "../i18n";

export function getDefaultIgnoreContent(configDir: string): string {
  const cleanDir = configDir.replace(/\/+$/, "");
  if (detectLocale() === "zh") {
    return `# Rclone Sync 忽略规则（遵循 rclone exclude 语法）
# 以 # 开头的行为注释，支持 *、**、? 等通配符
# 参考文档：https://rclone.org/filtering/

# 窗口布局与临时状态（建议忽略，避免多设备冲突）
${cleanDir}/workspace.json
${cleanDir}/workspace-mobile.json

# 回收站与缓存
.trash/**

# 操作系统与编辑器临时文件
.DS_Store
Thumbs.db
desktop.ini
*.tmp
*.partial
~$*

# Git 目录（如仓库同时使用 Git）
.git/**

# rclone 路径与代理已自动仅存本机，一般无需忽略 data.json；
# 如需各设备完全独立配置同步策略，可取消下方注释：
# ${cleanDir}/plugins/rclone-sync/data.json
`;
  }

  return `# Rclone Sync ignore rules (rclone exclude syntax)
# Lines starting with # are comments; supports *, **, ? wildcards
# Reference: https://rclone.org/filtering/

# Workspace layout and temporary state (recommended to avoid multi-device conflicts)
${cleanDir}/workspace.json
${cleanDir}/workspace-mobile.json

# Trash and cache
.trash/**

# OS and editor temporary files
.DS_Store
Thumbs.db
desktop.ini
*.tmp
*.partial
~$*

# Git directory (if vault also uses Git)
.git/**

# rclone paths and proxy are already stored per-device locally;
# uncomment below only if you want completely separate sync settings per device:
# ${cleanDir}/plugins/rclone-sync/data.json
`;
}

export class IgnoreManager {
  constructor(
    private readonly getVaultPath: () => string,
    private readonly getIgnoreFileName: () => string,
    private readonly getConfigDir: () => string,
  ) {}

  getFilePath(): string {
    const vaultPath = this.getVaultPath();
    const rawName = this.getIgnoreFileName().trim() || ".rcloneignore";
    // Allow either vault-relative path or explicit absolute path
    if (path.isAbsolute(rawName)) {
      return rawName;
    }
    return path.join(vaultPath, rawName);
  }

  async exists(): Promise<boolean> {
    try {
      await access(this.getFilePath(), fsConstants.F_OK);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Returns the absolute path to the ignore file if it exists; otherwise null.
   */
  async getExistingPath(): Promise<string | null> {
    const filePath = this.getFilePath();
    return (await this.exists()) ? filePath : null;
  }

  async read(): Promise<string | null> {
    if (!(await this.exists())) {
      return null;
    }
    return readFile(this.getFilePath(), "utf8");
  }

  async write(content: string): Promise<string> {
    const filePath = this.getFilePath();
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content, "utf8");
    return filePath;
  }

  async ensureExists(): Promise<{ path: string; created: boolean }> {
    const filePath = this.getFilePath();
    if (await this.exists()) {
      return { path: filePath, created: false };
    }
    await this.write(getDefaultIgnoreContent(this.getConfigDir()));
    return { path: filePath, created: true };
  }
}
