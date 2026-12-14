import {
  App,
  Notice,
  PluginSettingTab,
  requireApiVersion,
  Setting,
  SettingDefinitionItem,
  TextComponent,
} from "obsidian";
import { t } from "../i18n";
import type RcloneSyncPlugin from "../main";
import { checkRcloneVersion, listRcloneRemotes, resolveRcloneBinary } from "../rclone/rcloneBinary";
import {
  ConflictStrategy,
  DEFAULT_SETTINGS,
  NotificationMode,
  RclonePluginSettings,
  SyncMode,
} from "../types";

type SettingKey = keyof RclonePluginSettings;

const VISIBILITY_TRIGGER_KEYS = new Set<SettingKey>([
  "syncMode",
  "autoSyncOnStartup",
  "autoSyncIntervalEnabled",
  "autoSyncOnFileChange",
]);

export class RcloneSettingTab extends PluginSettingTab {
  private reloadIgnoreEditorFn: (() => Promise<void>) | null = null;

  constructor(
    app: App,
    private readonly plugin: RcloneSyncPlugin,
  ) {
    super(app, plugin);
  }

  /**
   * Declarative settings API (Obsidian 1.13.0+) for native settings search and rendering.
   */
  getSettingDefinitions(): SettingDefinitionItem<SettingKey>[] {
    return [
      {
        type: "group",
        id: "rclone-config",
        heading: t("settings.sectionRclone"),
        items: [
          {
            id: "rclonePath",
            name: t("settings.rclonePathName"),
            desc: t("settings.rclonePathDesc"),
            aliases: ["rclone", "binary", "executable", "path"],
            render: (setting) => {
              this.configureRclonePathSetting(setting);
            },
          },
          {
            name: t("settings.configPathName"),
            desc: t("settings.configPathDesc"),
            aliases: ["rclone.conf", "config"],
            control: {
              type: "text",
              key: "rcloneConfigPath",
              placeholder: t("settings.configPathPlaceholder"),
              defaultValue: DEFAULT_SETTINGS.rcloneConfigPath,
            },
          },
          {
            id: "remotePath",
            name: t("settings.remotePathName"),
            desc: t("settings.remotePathDesc"),
            aliases: ["remote", "cloud", "destination"],
            render: (setting) => {
              this.configureRemotePathSetting(setting);
            },
          },
          {
            name: t("settings.syncModeName"),
            desc: t("settings.syncModeDesc"),
            aliases: ["bisync", "push", "pull", "mode"],
            control: {
              type: "dropdown",
              key: "syncMode",
              defaultValue: DEFAULT_SETTINGS.syncMode,
              options: {
                bisync: t("settings.modeBisync"),
                push: t("settings.modePush"),
                pull: t("settings.modePull"),
              },
            },
          },
          {
            name: t("settings.conflictName"),
            desc: t("settings.conflictDesc"),
            aliases: ["conflict", "bisync"],
            visible: () => this.plugin.settings.syncMode === "bisync",
            control: {
              type: "dropdown",
              key: "conflictStrategy",
              defaultValue: DEFAULT_SETTINGS.conflictStrategy,
              options: {
                newer: t("settings.conflictNewer"),
                older: t("settings.conflictOlder"),
                larger: t("settings.conflictLarger"),
                smaller: t("settings.conflictSmaller"),
                path1: t("settings.conflictPath1"),
                path2: t("settings.conflictPath2"),
                none: t("settings.conflictNone"),
              },
            },
          },
          {
            id: "bisyncResync",
            name: t("settings.resyncName"),
            desc: t("settings.resyncDesc"),
            aliases: ["resync", "initialize", "baseline"],
            visible: () => this.plugin.settings.syncMode === "bisync",
            render: (setting) => {
              setting.addButton((btn) =>
                btn.setButtonText(t("settings.resyncBtn")).onClick(() => {
                  this.plugin.triggerSync("manual", { mode: "bisync", resync: true });
                  this.plugin.openProgressModal();
                }),
              );
            },
          },
          {
            name: t("settings.proxyName"),
            desc: t("settings.proxyDesc"),
            aliases: ["proxy", "http", "socks5"],
            control: {
              type: "text",
              key: "proxyUrl",
              placeholder: t("settings.proxyPlaceholder"),
              defaultValue: DEFAULT_SETTINGS.proxyUrl,
            },
          },
          {
            name: t("settings.extraArgsName"),
            desc: t("settings.extraArgsDesc"),
            aliases: ["args", "flags", "cli"],
            control: {
              type: "text",
              key: "extraArgs",
              placeholder: t("settings.extraArgsPlaceholder"),
              defaultValue: DEFAULT_SETTINGS.extraArgs,
            },
          },
          {
            name: t("settings.timeoutName"),
            desc: t("settings.timeoutDesc"),
            aliases: ["timeout", "minutes"],
            control: {
              type: "number",
              key: "syncTimeoutMinutes",
              min: 0,
              step: 1,
              defaultValue: DEFAULT_SETTINGS.syncTimeoutMinutes,
            },
          },
        ],
      },
      {
        type: "group",
        id: "auto-sync",
        heading: t("settings.sectionAutoSync"),
        items: [
          {
            name: t("settings.startupSyncName"),
            desc: t("settings.startupSyncDesc"),
            aliases: ["startup", "auto"],
            control: {
              type: "toggle",
              key: "autoSyncOnStartup",
              defaultValue: DEFAULT_SETTINGS.autoSyncOnStartup,
            },
          },
          {
            name: t("settings.startupDelayName"),
            desc: t("settings.startupDelayDesc"),
            visible: () => this.plugin.settings.autoSyncOnStartup,
            control: {
              type: "number",
              key: "startupDelaySeconds",
              min: 1,
              step: 1,
              defaultValue: DEFAULT_SETTINGS.startupDelaySeconds,
            },
          },
          {
            name: t("settings.intervalSyncName"),
            desc: t("settings.intervalSyncDesc"),
            aliases: ["interval", "schedule", "timer"],
            control: {
              type: "toggle",
              key: "autoSyncIntervalEnabled",
              defaultValue: DEFAULT_SETTINGS.autoSyncIntervalEnabled,
            },
          },
          {
            name: t("settings.intervalMinutesName"),
            desc: t("settings.intervalMinutesDesc"),
            visible: () => this.plugin.settings.autoSyncIntervalEnabled,
            control: {
              type: "number",
              key: "autoSyncIntervalMinutes",
              min: 1,
              step: 1,
              defaultValue: DEFAULT_SETTINGS.autoSyncIntervalMinutes,
            },
          },
          {
            name: t("settings.fileChangeSyncName"),
            desc: t("settings.fileChangeSyncDesc"),
            aliases: ["debounce", "watch", "file"],
            control: {
              type: "toggle",
              key: "autoSyncOnFileChange",
              defaultValue: DEFAULT_SETTINGS.autoSyncOnFileChange,
            },
          },
          {
            name: t("settings.debounceSecondsName"),
            desc: t("settings.debounceSecondsDesc"),
            visible: () => this.plugin.settings.autoSyncOnFileChange,
            control: {
              type: "number",
              key: "fileChangeDebounceSeconds",
              min: 3,
              step: 1,
              defaultValue: DEFAULT_SETTINGS.fileChangeDebounceSeconds,
            },
          },
          {
            name: t("settings.notificationName"),
            desc: t("settings.notificationDesc"),
            aliases: ["notice", "notification"],
            control: {
              type: "dropdown",
              key: "notificationMode",
              defaultValue: DEFAULT_SETTINGS.notificationMode,
              options: {
                "manual-and-errors": t("settings.notifyManualErrors"),
                all: t("settings.notifyAll"),
                "errors-only": t("settings.notifyErrorsOnly"),
              },
            },
          },
        ],
      },
      {
        type: "group",
        id: "ignore-file",
        heading: t("settings.sectionIgnore"),
        items: [
          {
            name: t("settings.enableIgnoreName"),
            desc: t("settings.enableIgnoreDesc"),
            aliases: ["ignore", "exclude", "rcloneignore"],
            control: {
              type: "toggle",
              key: "enableIgnoreFile",
              defaultValue: DEFAULT_SETTINGS.enableIgnoreFile,
            },
          },
          {
            name: t("settings.ignoreFileName"),
            desc: t("settings.ignoreFileDesc"),
            aliases: ["rcloneignore", "exclude"],
            control: {
              type: "text",
              key: "ignoreFileName",
              placeholder: ".rcloneignore",
              defaultValue: DEFAULT_SETTINGS.ignoreFileName,
            },
          },
          {
            id: "ignoreEditor",
            name: t("settings.ignoreEditorName"),
            desc: t("settings.ignoreEditorDesc"),
            aliases: ["rcloneignore", "rules", "exclude"],
            render: (setting) => {
              setting.settingEl.addClass("rclone-ignore-setting-row");
              this.renderIgnoreEditorInto(setting.controlEl);
              return () => {
                this.reloadIgnoreEditorFn = null;
              };
            },
          },
        ],
      },
    ];
  }

  getControlValue(key: string): unknown {
    return this.plugin.settings[key as SettingKey];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const settingKey = key as SettingKey;
    switch (settingKey) {
      case "rclonePath":
      case "rcloneConfigPath":
      case "remotePath":
      case "proxyUrl":
        this.plugin.settings[settingKey] = typeof value === "string" ? value.trim() : "";
        break;
      case "extraArgs":
        this.plugin.settings.extraArgs = typeof value === "string" ? value : "";
        break;
      case "ignoreFileName":
        this.plugin.settings.ignoreFileName =
          typeof value === "string" && value.trim() ? value.trim() : ".rcloneignore";
        break;
      case "syncMode":
        this.plugin.settings.syncMode = value as SyncMode;
        break;
      case "conflictStrategy":
        this.plugin.settings.conflictStrategy = value as ConflictStrategy;
        break;
      case "notificationMode":
        this.plugin.settings.notificationMode = value as NotificationMode;
        break;
      case "syncTimeoutMinutes":
        if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
          this.plugin.settings.syncTimeoutMinutes = Math.floor(value);
        }
        break;
      case "startupDelaySeconds":
        if (typeof value === "number" && Number.isFinite(value) && value >= 1) {
          this.plugin.settings.startupDelaySeconds = Math.floor(value);
        }
        break;
      case "autoSyncIntervalMinutes":
        if (typeof value === "number" && Number.isFinite(value) && value >= 1) {
          this.plugin.settings.autoSyncIntervalMinutes = Math.floor(value);
        }
        break;
      case "fileChangeDebounceSeconds":
        if (typeof value === "number" && Number.isFinite(value) && value >= 3) {
          this.plugin.settings.fileChangeDebounceSeconds = Math.floor(value);
        }
        break;
      case "enableIgnoreFile":
      case "autoSyncOnStartup":
      case "autoSyncIntervalEnabled":
      case "autoSyncOnFileChange":
        this.plugin.settings[settingKey] = Boolean(value);
        break;
    }

    await this.plugin.saveSettings();

    if (settingKey === "ignoreFileName" && this.reloadIgnoreEditorFn) {
      void this.reloadIgnoreEditorFn();
    }
    if (VISIBILITY_TRIGGER_KEYS.has(settingKey) && requireApiVersion("1.13.0")) {
      this.refreshDomState();
    }
  }

  /**
   * Imperative fallback for Obsidian versions prior to 1.13.0.
   * Obsidian 1.13.0+ uses getSettingDefinitions() and skips display().
   */
  display(): void {
    this.renderLegacyView();
  }

  private renderLegacyView(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("rclone-settings");

    this.renderLegacyRcloneSection(containerEl);
    this.renderLegacyAutoSyncSection(containerEl);
    this.renderLegacyIgnoreSection(containerEl);
  }

  private configureRclonePathSetting(setting: Setting): void {
    let textComp: TextComponent | null = null;
    setting
      .addText((text) => {
        textComp = text;
        text
          .setPlaceholder(t("settings.rclonePathPlaceholder"))
          .setValue(this.plugin.settings.rclonePath)
          .onChange(async (value) => {
            this.plugin.settings.rclonePath = value.trim();
            await this.plugin.saveSettings();
          });
      })
      .addButton((btn) =>
        btn.setButtonText(t("settings.autoDetectBtn")).onClick(async () => {
          const detected = await resolveRcloneBinary("");
          this.plugin.settings.rclonePath = detected;
          await this.plugin.saveSettings();
          textComp?.setValue(detected);
          new Notice(t("notice.detectedBinary", { path: detected }));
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
  }

  private configureRemotePathSetting(setting: Setting): void {
    let textComp: TextComponent | null = null;
    let remoteListContainer: HTMLDivElement | null = null;

    setting
      .addText((text) => {
        textComp = text;
        text
          .setPlaceholder(t("settings.remotePathPlaceholder"))
          .setValue(this.plugin.settings.remotePath)
          .onChange(async (value) => {
            this.plugin.settings.remotePath = value.trim();
            await this.plugin.saveSettings();
          });
      })
      .addButton((btn) =>
        btn.setButtonText(t("settings.listRemotesBtn")).onClick(async () => {
          try {
            const remotes = await listRcloneRemotes(
              this.plugin.settings.rclonePath,
              this.plugin.settings.rcloneConfigPath,
            );
            if (!remoteListContainer || !remoteListContainer.isConnected) {
              const host = setting.settingEl.parentElement ?? setting.settingEl;
              remoteListContainer = host.createDiv({ cls: "rclone-remote-pills is-hidden" });
              if (host !== setting.settingEl) {
                setting.settingEl.after(remoteListContainer);
              }
            }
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
                  const nextRemotePath = `${remote}Notes/${vaultName}`;
                  this.plugin.settings.remotePath = nextRemotePath;
                  await this.plugin.saveSettings();
                  textComp?.setValue(nextRemotePath);
                })();
              });
            }
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            new Notice(t("notice.listRemotesFailed", { error }), 6000);
          }
        }),
      );
  }

  private renderIgnoreEditorInto(parentEl: HTMLElement): void {
    const editorWrapper = parentEl.createDiv({ cls: "rclone-ignore-editor" });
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

    this.reloadIgnoreEditorFn = loadIgnoreContent;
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

  private renderLegacyRcloneSection(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t("settings.sectionRclone")).setHeading();

    const rclonePathSetting = new Setting(containerEl)
      .setName(t("settings.rclonePathName"))
      .setDesc(t("settings.rclonePathDesc"));
    this.configureRclonePathSetting(rclonePathSetting);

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

    const remoteSetting = new Setting(containerEl)
      .setName(t("settings.remotePathName"))
      .setDesc(t("settings.remotePathDesc"));
    this.configureRemotePathSetting(remoteSetting);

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
            this.renderLegacyView();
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

  private renderLegacyAutoSyncSection(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t("settings.sectionAutoSync")).setHeading();

    new Setting(containerEl)
      .setName(t("settings.startupSyncName"))
      .setDesc(t("settings.startupSyncDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.autoSyncOnStartup).onChange(async (value) => {
          this.plugin.settings.autoSyncOnStartup = value;
          await this.plugin.saveSettings();
          this.renderLegacyView();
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
          this.renderLegacyView();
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
          this.renderLegacyView();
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

  private renderLegacyIgnoreSection(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t("settings.sectionIgnore")).setHeading();

    new Setting(containerEl)
      .setName(t("settings.enableIgnoreName"))
      .setDesc(t("settings.enableIgnoreDesc"))
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.enableIgnoreFile).onChange(async (value) => {
          this.plugin.settings.enableIgnoreFile = value;
          await this.plugin.saveSettings();
          this.renderLegacyView();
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
            if (this.reloadIgnoreEditorFn) {
              void this.reloadIgnoreEditorFn();
            }
          }),
      );

    this.renderIgnoreEditorInto(containerEl);
  }
}
