import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type RcloneSyncPlugin from "../main";
import { checkRcloneVersion, listRcloneRemotes, resolveRcloneBinary } from "../rclone/rcloneBinary";
import { ConflictStrategy, NotificationMode, SyncMode } from "../types";

export class RcloneSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: RcloneSyncPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("rclone-settings");

    containerEl.createEl("h2", { text: "Rclone Sync 设置" });

    this.renderRcloneSection(containerEl);
    this.renderAutoSyncSection(containerEl);
    this.renderIgnoreSection(containerEl);
  }

  private renderRcloneSection(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Rclone 配置" });

    new Setting(containerEl)
      .setName("rclone 可执行文件路径")
      .setDesc("留空将自动检测常见安装路径（如 /opt/homebrew/bin/rclone 或系统 PATH）。")
      .addText((text) =>
        text
          .setPlaceholder("自动检测")
          .setValue(this.plugin.settings.rclonePath)
          .onChange(async (value) => {
            this.plugin.settings.rclonePath = value.trim();
            await this.plugin.saveSettings();
          }),
      )
      .addButton((btn) =>
        btn.setButtonText("自动检测").onClick(async () => {
          const detected = await resolveRcloneBinary("");
          this.plugin.settings.rclonePath = detected;
          await this.plugin.saveSettings();
          new Notice(`已检测到 rclone: ${detected}`);
          this.display();
        }),
      )
      .addButton((btn) =>
        btn.setButtonText("测试").onClick(async () => {
          try {
            const { binary, version } = await checkRcloneVersion(this.plugin.settings.rclonePath);
            new Notice(`连接正常：${version}\n路径：${binary}`, 5000);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            new Notice(`检测 rclone 失败：${msg}`, 6000);
          }
        }),
      );

    new Setting(containerEl)
      .setName("rclone 配置文件路径（可选）")
      .setDesc("留空则使用 rclone 默认配置（~/.config/rclone/rclone.conf）。")
      .addText((text) =>
        text
          .setPlaceholder("使用默认配置")
          .setValue(this.plugin.settings.rcloneConfigPath)
          .onChange(async (value) => {
            this.plugin.settings.rcloneConfigPath = value.trim();
            await this.plugin.saveSettings();
          }),
      );

    const remoteListContainer = containerEl.createDiv({ cls: "rclone-remote-pills is-hidden" });

    const remoteSetting = new Setting(containerEl)
      .setName("远端路径 (Remote Path)")
      .setDesc("例如：gdrive:Obsidian/MyVault 或 s3:my-bucket/notes")
      .addText((text) =>
        text
          .setPlaceholder("remote:path/to/vault")
          .setValue(this.plugin.settings.remotePath)
          .onChange(async (value) => {
            this.plugin.settings.remotePath = value.trim();
            await this.plugin.saveSettings();
          }),
      )
      .addButton((btn) =>
        btn.setButtonText("读取可用 Remote").onClick(async () => {
          try {
            const remotes = await listRcloneRemotes(
              this.plugin.settings.rclonePath,
              this.plugin.settings.rcloneConfigPath,
            );
            remoteListContainer.empty();
            if (remotes.length === 0) {
              remoteListContainer.addClass("is-hidden");
              new Notice("未在 rclone 配置中找到任何 Remote，请先运行 rclone config。");
              return;
            }
            remoteListContainer.removeClass("is-hidden");
            remoteListContainer.createSpan({
              text: "点击填充前缀：",
              cls: "rclone-remote-pills-label",
            });
            for (const remote of remotes) {
              const pill = remoteListContainer.createEl("button", {
                text: remote,
                cls: "rclone-btn-small",
              });
              pill.addEventListener("click", async () => {
                const vaultName = this.app.vault.getName();
                this.plugin.settings.remotePath = `${remote}Obsidian/${vaultName}`;
                await this.plugin.saveSettings();
                this.display();
              });
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            new Notice(`读取 Remote 列表失败：${msg}`, 6000);
          }
        }),
      );

    // Move pills directly below the remote path setting
    remoteSetting.settingEl.after(remoteListContainer);

    new Setting(containerEl)
      .setName("同步模式")
      .setDesc("推荐多设备使用双向同步 (bisync)；单向同步会以源端覆盖目标端。")
      .addDropdown((dd) =>
        dd
          .addOption("bisync", "双向同步 (rclone bisync)")
          .addOption("push", "单向推送 (本地 → 远端)")
          .addOption("pull", "单向拉取 (远端 → 本地)")
          .setValue(this.plugin.settings.syncMode)
          .onChange(async (value) => {
            this.plugin.settings.syncMode = value as SyncMode;
            await this.plugin.saveSettings();
            this.display();
          }),
      );

    if (this.plugin.settings.syncMode === "bisync") {
      new Setting(containerEl)
        .setName("Bisync 冲突解决策略")
        .setDesc("两端同时修改同一文件时的保留策略（败者文件会加 .conflict 后缀保留）。")
        .addDropdown((dd) =>
          dd
            .addOption("newer", "保留较新修改 (newer) - 推荐")
            .addOption("older", "保留较旧修改 (older)")
            .addOption("larger", "保留较大文件 (larger)")
            .addOption("smaller", "保留较小文件 (smaller)")
            .addOption("path1", "优先本地 (path1)")
            .addOption("path2", "优先远端 (path2)")
            .addOption("none", "不自动裁决（两端均重命名保留）")
            .setValue(this.plugin.settings.conflictStrategy)
            .onChange(async (value) => {
              this.plugin.settings.conflictStrategy = value as ConflictStrategy;
              await this.plugin.saveSettings();
            }),
        );

      new Setting(containerEl)
        .setName("Bisync 首次初始化 (--resync)")
        .setDesc("首次启用双向同步、切换远端路径或异常中断需要重建基线时点击执行。")
        .addButton((btn) =>
          btn.setButtonText("执行初始化 (--resync)").onClick(() => {
            this.plugin.triggerSync("manual", { mode: "bisync", resync: true });
            this.plugin.openProgressModal();
          }),
        );
    }

    new Setting(containerEl)
      .setName("代理地址 (Proxy，可选)")
      .setDesc(
        "通过环境变量传给 rclone，支持 http://、https://、socks5://（如 http://127.0.0.1:7890 或 socks5://127.0.0.1:7891）；留空则沿用系统环境。",
      )
      .addText((text) =>
        text
          .setPlaceholder("http://127.0.0.1:7890")
          .setValue(this.plugin.settings.proxyUrl)
          .onChange(async (value) => {
            this.plugin.settings.proxyUrl = value.trim();
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("额外 rclone 参数（可选）")
      .setDesc("附加到 rclone 命令末尾，例如：--transfers 4 --fast-list")
      .addText((text) =>
        text
          .setPlaceholder("--transfers 4 --fast-list")
          .setValue(this.plugin.settings.extraArgs)
          .onChange(async (value) => {
            this.plugin.settings.extraArgs = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("单次同步超时（分钟）")
      .setDesc("防止网络假死导致同步进程永久挂起，填 0 表示不限制。")
      .addText((text) =>
        text
          .setValue(String(this.plugin.settings.syncTimeoutMinutes))
          .onChange(async (value) => {
            const parsed = Number.parseInt(value, 10);
            if (!Number.isNaN(parsed) && parsed >= 0) {
              this.plugin.settings.syncTimeoutMinutes = parsed;
              await this.plugin.saveSettings();
            }
          }),
      );
  }

  private renderAutoSyncSection(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "自动同步与提醒" });

    new Setting(containerEl)
      .setName("启动 Obsidian 时自动同步")
      .setDesc("打开仓库后延迟数秒自动同步一次。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoSyncOnStartup).onChange(async (value) => {
          this.plugin.settings.autoSyncOnStartup = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    if (this.plugin.settings.autoSyncOnStartup) {
      new Setting(containerEl)
        .setName("启动同步延迟（秒）")
        .setDesc("等待插件与索引加载完成后再开始同步。")
        .addText((text) =>
          text
            .setValue(String(this.plugin.settings.startupDelaySeconds))
            .onChange(async (value) => {
              const parsed = Number.parseInt(value, 10);
              if (!Number.isNaN(parsed) && parsed >= 1) {
                this.plugin.settings.startupDelaySeconds = parsed;
                await this.plugin.saveSettings();
              }
            }),
        );
    }

    new Setting(containerEl)
      .setName("定时自动同步")
      .setDesc("每隔固定分钟数触发一次同步（若上次未结束将静默跳过本次定时）。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoSyncIntervalEnabled).onChange(async (value) => {
          this.plugin.settings.autoSyncIntervalEnabled = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    if (this.plugin.settings.autoSyncIntervalEnabled) {
      new Setting(containerEl)
        .setName("定时同步间隔（分钟）")
        .setDesc("最小 1 分钟。")
        .addText((text) =>
          text
            .setValue(String(this.plugin.settings.autoSyncIntervalMinutes))
            .onChange(async (value) => {
              const parsed = Number.parseInt(value, 10);
              if (!Number.isNaN(parsed) && parsed >= 1) {
                this.plugin.settings.autoSyncIntervalMinutes = parsed;
                await this.plugin.saveSettings();
              }
            }),
        );
    }

    new Setting(containerEl)
      .setName("文件变更后自动同步（防抖）")
      .setDesc("编辑/新增/删除笔记后，等待静默一段时间自动同步；若正在同步则自动合并为一次待执行任务。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoSyncOnFileChange).onChange(async (value) => {
          this.plugin.settings.autoSyncOnFileChange = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    if (this.plugin.settings.autoSyncOnFileChange) {
      new Setting(containerEl)
        .setName("变更防抖延迟（秒）")
        .setDesc("最后一次修改后等待多少秒触发同步（最小 3 秒）。")
        .addText((text) =>
          text
            .setValue(String(this.plugin.settings.fileChangeDebounceSeconds))
            .onChange(async (value) => {
              const parsed = Number.parseInt(value, 10);
              if (!Number.isNaN(parsed) && parsed >= 3) {
                this.plugin.settings.fileChangeDebounceSeconds = parsed;
                await this.plugin.saveSettings();
              }
            }),
        );
    }

    new Setting(containerEl)
      .setName("同步完成弹窗提醒")
      .setDesc("重复触发提醒及同步失败提醒始终显示。")
      .addDropdown((dd) =>
        dd
          .addOption("manual-and-errors", "仅手动同步与错误时提醒（推荐）")
          .addOption("all", "所有同步完成均提醒")
          .addOption("errors-only", "仅错误时提醒")
          .setValue(this.plugin.settings.notificationMode)
          .onChange(async (value) => {
            this.plugin.settings.notificationMode = value as NotificationMode;
            await this.plugin.saveSettings();
          }),
      );
  }

  private renderIgnoreSection(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "忽略文件 (.rcloneignore)" });

    new Setting(containerEl)
      .setName("启用忽略文件 (--exclude-from)")
      .setDesc("同步时将忽略规则文件传给 rclone。")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.enableIgnoreFile).onChange(async (value) => {
          this.plugin.settings.enableIgnoreFile = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    new Setting(containerEl)
      .setName("忽略文件路径")
      .setDesc("相对于 Vault 根目录的文件名（默认 .rcloneignore），也支持绝对路径。")
      .addText((text) =>
        text
          .setPlaceholder(".rcloneignore")
          .setValue(this.plugin.settings.ignoreFileName)
          .onChange(async (value) => {
            this.plugin.settings.ignoreFileName = value.trim() || ".rcloneignore";
            await this.plugin.saveSettings();
          }),
      );

    const editorWrapper = containerEl.createDiv({ cls: "rclone-ignore-editor" });
    const statusRow = editorWrapper.createDiv({ cls: "rclone-ignore-status-row" });
    const pathLabel = statusRow.createSpan({
      cls: "rclone-ignore-path",
      text: `文件路径：${this.plugin.ignoreManager.getFilePath()}`,
    });

    const toolbar = editorWrapper.createDiv({ cls: "rclone-ignore-toolbar" });
    const createBtn = toolbar.createEl("button", { text: "创建默认文件", cls: "rclone-btn-small" });
    const reloadBtn = toolbar.createEl("button", { text: "重新加载", cls: "rclone-btn-small" });
    const saveBtn = toolbar.createEl("button", { text: "保存忽略规则", cls: "mod-cta rclone-btn-small" });

    const textarea = editorWrapper.createEl("textarea", {
      cls: "rclone-ignore-textarea",
      attr: {
        rows: "12",
        spellcheck: "false",
        placeholder: "# 每行一条 rclone 排除规则，例如：\n.obsidian/workspace.json\n.trash/**\n*.tmp",
      },
    });

    const loadIgnoreContent = async (): Promise<void> => {
      const content = await this.plugin.ignoreManager.read();
      const absPath = this.plugin.ignoreManager.getFilePath();
      if (content === null) {
        pathLabel.setText(`文件尚未创建：${absPath}`);
        textarea.value = "";
      } else {
        pathLabel.setText(`已加载：${absPath}`);
        textarea.value = content;
      }
    };

    void loadIgnoreContent();

    createBtn.addEventListener("click", async () => {
      const { path: createdPath, created } = await this.plugin.ignoreManager.ensureExists();
      await loadIgnoreContent();
      new Notice(created ? `已创建默认忽略文件：${createdPath}` : "忽略文件已存在，已刷新内容。");
    });

    reloadBtn.addEventListener("click", async () => {
      await loadIgnoreContent();
      new Notice("已从磁盘重新加载忽略规则");
    });

    saveBtn.addEventListener("click", async () => {
      const savedPath = await this.plugin.ignoreManager.write(textarea.value);
      pathLabel.setText(`已保存：${savedPath}`);
      new Notice(`忽略规则已保存到 ${savedPath}`);
    });
  }
}
