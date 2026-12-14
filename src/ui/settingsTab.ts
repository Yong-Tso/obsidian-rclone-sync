import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import { t } from "../i18n";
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

    this.renderRcloneSection(containerEl);
    this.renderAutoSyncSection(containerEl);
    this.renderIgnoreSection(containerEl);
  }

  private renderRcloneSection(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t("settings.sectionRclone")).setHeading();

    new Setting(containerEl)
      .setName(t("settings.rclonePathName"))
      .setDesc(t("settings.rclonePathDesc"))
      .addText((text) =>
        text
          .setPlaceholder(t("settings.rclonePathPlaceholder"))
          .setValue(this.plugin.settings.rclonePath)
          .onChange(async (value) => {
            this.plugin.settings.rclonePath = value.trim();
            await this.plugin.saveSettings();
          }),
      )
      .addButton((btn) =>
        btn.setButtonText(t("settings.autoDetectBtn")).onClick(async () => {
          const detected = await resolveRcloneBinary("");
          this.plugin.settings.rclonePath = detected;
          await this.plugin.saveSettings();
          new Notice(t("notice.detectedBinary", { path: detected }));
          this.display();
        }),
      )
      .addButton((btn) =>
        btn.setButtonText(t("settings.testBtn")).onClick(async () => {
          try {
            const { binary, version } = await checkRcloneVersion(this.plugin.settings.rclonePath);
            new Notice(t("notice.testSuccess", { version, binary }), 5000);
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            new Notice(t("notice.testFailed", { error }), 6000);
          }
        }),
      );

    new Setting(containerEl)
      .setName(t("settings.configPathName"))
      .setDesc(t("settings.configPathDesc"))
      .addText((text) =>
        text
          .setPlaceholder(t("settings.configPathPlaceholder"))
          .setValue(this.plugin.settings.rcloneConfigPath)
          .onChange(async (value) => {
            this.plugin.settings.rcloneConfigPath = value.trim();
            await this.plugin.saveSettings();
          }),
      );

    const remoteListContainer = containerEl.createDiv({ cls: "rclone-remote-pills is-hidden" });

    const remoteSetting = new Setting(containerEl)
      .setName(t("settings.remotePathName"))
      .setDesc(t("settings.remotePathDesc"))
      .addText((text) =>
        text
          .setPlaceholder(t("settings.remotePathPlaceholder"))
          .setValue(this.plugin.settings.remotePath)
          .onChange(async (value) => {
            this.plugin.settings.remotePath = value.trim();
            await this.plugin.saveSettings();
          }),
      )
      .addButton((btn) =>
        btn.setButtonText(t("settings.listRemotesBtn")).onClick(async () => {
          try {
            const remotes = await listRcloneRemotes(
              this.plugin.settings.rclonePath,
              this.plugin.settings.rcloneConfigPath,
            );
            remoteListContainer.empty();
            if (remotes.length === 0) {
              remoteListContainer.addClass("is-hidden");
              new Notice(t("notice.noRemotesFound"));
              return;
            }
            remoteListContainer.removeClass("is-hidden");
            remoteListContainer.createSpan({
              text: t("settings.clickToFillPrefix"),
              cls: "rclone-remote-pills-label",
            });
            for (const remote of remotes) {
              const pill = remoteListContainer.createEl("button", {
                text: remote,
                cls: "rclone-btn-small",
              });
              pill.addEventListener("click", () => {
                void (async () => {
                  const vaultName = this.app.vault.getName();
                  this.plugin.settings.remotePath = `${remote}Notes/${vaultName}`;
                  await this.plugin.saveSettings();
                  this.display();
                })();
              });
            }
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            new Notice(t("notice.listRemotesFailed", { error }), 6000);
          }
        }),
      );

    // Move pills directly below the remote path setting
    remoteSetting.settingEl.after(remoteListContainer);

    new Setting(containerEl)
      .setName(t("settings.syncModeName"))
      .setDesc(t("settings.syncModeDesc"))
      .addDropdown((dd) =>
        dd
          .addOption("bisync", t("settings.modeBisync"))
          .addOption("push", t("settings.modePush"))
          .addOption("pull", t("settings.modePull"))
          .setValue(this.plugin.settings.syncMode)
          .onChange(async (value) => {
            this.plugin.settings.syncMode = value as SyncMode;
            await this.plugin.saveSettings();
            this.display();
          }),
      );

    if (this.plugin.settings.syncMode === "bisync") {
      new Setting(containerEl)
        .setName(t("settings.conflictName"))
        .setDesc(t("settings.conflictDesc"))
        .addDropdown((dd) =>
          dd
            .addOption("newer", t("settings.conflictNewer"))
            .addOption("older", t("settings.conflictOlder"))
            .addOption("larger", t("settings.conflictLarger"))
            .addOption("smaller", t("settings.conflictSmaller"))
            .addOption("path1", t("settings.conflictPath1"))
            .addOption("path2", t("settings.conflictPath2"))
            .addOption("none", t("settings.conflictNone"))
            .setValue(this.plugin.settings.conflictStrategy)
            .onChange(async (value) => {
              this.plugin.settings.conflictStrategy = value as ConflictStrategy;
              await this.plugin.saveSettings();
            }),
        );

      new Setting(containerEl)
        .setName(t("settings.resyncName"))
        .setDesc(t("settings.resyncDesc"))
        .addButton((btn) =>
          btn.setButtonText(t("settings.resyncBtn")).onClick(() => {
            this.plugin.triggerSync("manual", { mode: "bisync", resync: true });
            this.plugin.openProgressModal();
          }),
        );
    }

    new Setting(containerEl)
      .setName(t("settings.proxyName"))
      .setDesc(t("settings.proxyDesc"))
      .addText((text) =>
        text
          .setPlaceholder(t("settings.proxyPlaceholder"))
          .setValue(this.plugin.settings.proxyUrl)
          .onChange(async (value) => {
            this.plugin.settings.proxyUrl = value.trim();
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName(t("settings.extraArgsName"))
      .setDesc(t("settings.extraArgsDesc"))
      .addText((text) =>
        text
          .setPlaceholder(t("settings.extraArgsPlaceholder"))
          .setValue(this.plugin.settings.extraArgs)
          .onChange(async (value) => {
            this.plugin.settings.extraArgs = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName(t("settings.timeoutName"))
      .setDesc(t("settings.timeoutDesc"))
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
    new Setting(containerEl).setName(t("settings.sectionAutoSync")).setHeading();

    new Setting(containerEl)
      .setName(t("settings.startupSyncName"))
      .setDesc(t("settings.startupSyncDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoSyncOnStartup).onChange(async (value) => {
          this.plugin.settings.autoSyncOnStartup = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    if (this.plugin.settings.autoSyncOnStartup) {
      new Setting(containerEl)
        .setName(t("settings.startupDelayName"))
        .setDesc(t("settings.startupDelayDesc"))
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
      .setName(t("settings.intervalSyncName"))
      .setDesc(t("settings.intervalSyncDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoSyncIntervalEnabled).onChange(async (value) => {
          this.plugin.settings.autoSyncIntervalEnabled = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    if (this.plugin.settings.autoSyncIntervalEnabled) {
      new Setting(containerEl)
        .setName(t("settings.intervalMinutesName"))
        .setDesc(t("settings.intervalMinutesDesc"))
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
      .setName(t("settings.fileChangeSyncName"))
      .setDesc(t("settings.fileChangeSyncDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoSyncOnFileChange).onChange(async (value) => {
          this.plugin.settings.autoSyncOnFileChange = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    if (this.plugin.settings.autoSyncOnFileChange) {
      new Setting(containerEl)
        .setName(t("settings.debounceSecondsName"))
        .setDesc(t("settings.debounceSecondsDesc"))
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
      .setName(t("settings.notificationName"))
      .setDesc(t("settings.notificationDesc"))
      .addDropdown((dd) =>
        dd
          .addOption("manual-and-errors", t("settings.notifyManualErrors"))
          .addOption("all", t("settings.notifyAll"))
          .addOption("errors-only", t("settings.notifyErrorsOnly"))
          .setValue(this.plugin.settings.notificationMode)
          .onChange(async (value) => {
            this.plugin.settings.notificationMode = value as NotificationMode;
            await this.plugin.saveSettings();
          }),
      );
  }

  private renderIgnoreSection(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t("settings.sectionIgnore")).setHeading();

    new Setting(containerEl)
      .setName(t("settings.enableIgnoreName"))
      .setDesc(t("settings.enableIgnoreDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.enableIgnoreFile).onChange(async (value) => {
          this.plugin.settings.enableIgnoreFile = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    new Setting(containerEl)
      .setName(t("settings.ignoreFileName"))
      .setDesc(t("settings.ignoreFileDesc"))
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
      text: t("settings.ignorePathLabel", { path: this.plugin.ignoreManager.getFilePath() }),
    });

    const toolbar = editorWrapper.createDiv({ cls: "rclone-ignore-toolbar" });
    const createBtn = toolbar.createEl("button", {
      text: t("settings.createDefaultBtn"),
      cls: "rclone-btn-small",
    });
    const reloadBtn = toolbar.createEl("button", {
      text: t("settings.reloadBtn"),
      cls: "rclone-btn-small",
    });
    const saveBtn = toolbar.createEl("button", {
      text: t("settings.saveIgnoreBtn"),
      cls: "mod-cta rclone-btn-small",
    });

    const textarea = editorWrapper.createEl("textarea", {
      cls: "rclone-ignore-textarea",
      attr: {
        rows: "12",
        spellcheck: "false",
        placeholder: t("settings.ignorePlaceholder", { configDir: this.app.vault.configDir }),
      },
    });

    const loadIgnoreContent = async (): Promise<void> => {
      const content = await this.plugin.ignoreManager.read();
      const absPath = this.plugin.ignoreManager.getFilePath();
      if (content === null) {
        pathLabel.setText(t("settings.ignoreNotCreated", { path: absPath }));
        textarea.value = "";
      } else {
        pathLabel.setText(t("settings.ignoreLoaded", { path: absPath }));
        textarea.value = content;
      }
    };

    void loadIgnoreContent();

    createBtn.addEventListener("click", () => {
      void (async () => {
        const { path: createdPath, created } = await this.plugin.ignoreManager.ensureExists();
        await loadIgnoreContent();
        new Notice(
          created
            ? t("notice.ignoreCreated", { path: createdPath })
            : t("notice.ignoreExistsRefreshed"),
        );
      })();
    });

    reloadBtn.addEventListener("click", () => {
      void (async () => {
        await loadIgnoreContent();
        new Notice(t("notice.ignoreReloaded"));
      })();
    });

    saveBtn.addEventListener("click", () => {
      void (async () => {
        const savedPath = await this.plugin.ignoreManager.write(textarea.value);
        pathLabel.setText(t("settings.ignoreSavedLabel", { path: savedPath }));
        new Notice(t("notice.ignoreSaved", { path: savedPath }));
      })();
    });
  }
}
