# Obsidian Rclone Sync

English | [简体中文](./README.zh-CN.md)

A desktop Obsidian plugin that syncs your vault using your local [`rclone`](https://rclone.org/) binary, featuring real-time progress tracking, automatic sync triggers, `.rcloneignore` management, proxy support, and single-flight queue protection.

> [!CAUTION]
> **Read Before Syncing — Back Up Your Vault First!**
>
> File synchronization can **overwrite or permanently delete files** if misconfigured. Before running your first sync, switching remotes, or changing sync modes:
>
> 1. **Create a full backup of your Vault** (e.g. copy the vault folder to another location, compress a `.zip` archive, initialize a Git repository, or use Time Machine / system snapshots). Also back up any existing remote folder if it already contains notes.
> 2. **Understand each sync mode's destructive behavior**:
>    - **Bidirectional Sync (`rclone bisync`)**: Considered an advanced rclone command. Running **Initial Sync (`--resync`)** uses `--resync-mode path1` by default (local files overwrite differing remote files), and subsequent syncs propagate **both edits and deletions** in both directions.
>    - **One-way Push (`rclone sync local -> remote`)**: Mirrors your local vault to the remote and **deletes files on the remote** that do not exist locally.
>    - **One-way Pull (`rclone sync remote -> local`)**: Mirrors the remote to your local vault and **deletes local files** that do not exist on the remote.
> 3. **Always run Dry Run first**: Use the command palette action **`Dry Run`** (`--dry-run`) and inspect the progress modal logs to verify which files will be copied, replaced, or deleted before running an actual sync.
> 4. **Avoid running multiple sync tools at once**: Do not sync the same vault simultaneously with iCloud, OneDrive, Dropbox, Syncthing, or other Obsidian sync plugins, as this can cause conflicts or accidental deletions.
> 5. **Prefer native rclone backends over generic WebDAV**: Native backends (e.g. `koofr`, `filen`, `drive`, `onedrive`, `s3`) preserve modification times (`modtime`) and checksums reliably; generic WebDAV often rewrites `modtime` to upload time and can trigger unnecessary re-uploads.

## Features

- **Manual Sync**: One-click Ribbon icon + Command Palette actions (Sync Now, View Progress & Logs, Dry Run, Cancel Sync, Bisync `--resync`)
- **Automatic Sync Triggers**:
  - Delayed sync on Obsidian startup
  - Periodic interval sync
  - Debounced sync after file edits/creations/deletions/renames (with built-in cooldown to prevent feedback loops after pulling remote changes)
- **Three Sync Modes**: Bidirectional (`rclone bisync` with `--resilient --recover` and configurable conflict resolution), one-way push (`push`), and one-way pull (`pull`)
- **`.rcloneignore` Support**: Uses `.rcloneignore` in your vault root via `--exclude-from`, with a built-in template generator and editor right inside plugin settings
- **Proxy Support & Cross-Platform Device Settings**: Optional HTTP / HTTPS / SOCKS5 proxy, `rclone` binary path, and `rclone.conf` path are stored per-device locally (never written to `data.json`), so syncing across macOS, Windows, and Linux never overwrites paths or causes conflicts
- **Real-Time Progress & Logs**: Parses `rclone --use-json-log` output to display live progress bars, percentage, transferred bytes, file counts, speed, ETA, currently transferring files, and full logs in both the status bar and modal
- **Bilingual UI (EN / ZH)**: Automatically follows your Obsidian interface language (English default, Simplified Chinese supported)
- **Single-Flight Lock + Single Pending Queue**: Ensures at most one `rclone` process runs at a time:
  - **Manual trigger while syncing**: Shows current progress notice and queues a single follow-up sync (can be viewed or cancelled from the status bar)
  - **File-change trigger while syncing**: Silently coalesces into the single pending slot so mid-sync edits are never missed
  - **Interval trigger while syncing**: Silently skipped to avoid backlog buildup

---

## Installing `rclone`

This plugin requires `rclone` to be installed on your desktop machine. A recent version of `rclone` is recommended (especially for newer backends like `filen` and the latest `bisync` improvements).

### macOS

- **Homebrew (Recommended)**:
  ```bash
  brew install rclone
  ```
- **Official Install Script**:
  ```bash
  sudo -v ; curl https://rclone.org/install.sh | sudo bash
  ```
- **Manual Download**: Download the macOS binary from [rclone.org/downloads](https://rclone.org/downloads/).

The plugin automatically checks `/opt/homebrew/bin/rclone`, `/usr/local/bin/rclone`, `/usr/bin/rclone`, and `~/.local/bin/rclone`.

### Windows

- **WinGet (Recommended)**:
  ```powershell
  winget install Rclone.Rclone
  ```
- **Scoop**:
  ```powershell
  scoop install rclone
  ```
- **Chocolatey**:
  ```powershell
  choco install rclone
  ```
- **Manual Download**: Download the Windows ZIP archive from [rclone.org/downloads](https://rclone.org/downloads/), extract `rclone.exe` (e.g. to `C:\rclone\rclone.exe`), and either add that folder to your system `PATH` or set the executable path in the plugin settings.

The plugin automatically checks `C:\Program Files\rclone\rclone.exe`, `C:\rclone\rclone.exe`, Scoop shims, and WinGet links, then falls back to `PATH`.

### Linux

- **Official Install Script (Recommended — installs the latest version)**:
  ```bash
  sudo -v ; curl https://rclone.org/install.sh | sudo bash
  ```
- **Distribution Package Managers** *(note: distro repositories may ship older versions of rclone)*:
  ```bash
  # Debian / Ubuntu
  sudo apt update && sudo apt install rclone

  # Fedora / RHEL
  sudo dnf install rclone

  # Arch Linux
  sudo pacman -S rclone
  ```

### Verify & Configure Your Remote

1. Verify `rclone` is installed:
   ```bash
   rclone version
   ```
2. Add your cloud storage remote interactively:
   ```bash
   rclone config
   ```
3. Confirm your configured remotes are visible:
   ```bash
   rclone listremotes
   ```

---

## Plugin Installation & Setup

### 1. Build the Plugin

```bash
npm install
npm run build
```

This generates `main.js` in the repository root.

### 2. Install into Your Obsidian Vault

Copy the following 3 files into `<YourVault>/.obsidian/plugins/rclone-sync/`:

- `main.js`
- `manifest.json`
- `styles.css`

Then open Obsidian → **Settings → Community plugins** and enable **Rclone Sync**.

### 3. First-Time Configuration

1. **Back up your vault** before syncing (see the warning section above).
2. In **Rclone Sync** settings, click **Auto-detect** / **Test** to verify your `rclone` binary.
3. Fill in **Remote Path** (e.g. `gdrive:Obsidian/MyVault` or click **Read Available Remotes** to auto-fill a prefix).
4. *(Optional)* Configure **Proxy URL** if your cloud storage requires a proxy (e.g. `http://127.0.0.1:7890` or `socks5://127.0.0.1:7891`).
5. Under **Ignore File (`.rcloneignore`)**, click **Create Default File** and review/save rules (`.obsidian/workspace.json`, `.trash/**`, etc. are excluded by default).
6. Run **Dry Run** from the Command Palette first to confirm everything looks right.
7. If using the default **Bidirectional Sync (`bisync`)**, run **Bisync Initial Setup (`--resync`)** once to establish the baseline listings. Subsequent syncs will run incrementally.

---

## Development & Testing

### Live Development Preview (No Manual Copying)

1. Create a `.env.local` file in the project root (gitignored; see `.env.example`) pointing to your test Obsidian vault's plugin directory:

   ```bash
   OBSIDIAN_PLUGIN_DIR=/Users/yourname/Documents/Obsidian/DEV/.obsidian/plugins/rclone-sync
   ```

2. Start watch mode:

   ```bash
   npm run dev
   ```

   Every save to `src/`, `styles.css`, or `manifest.json` automatically rebuilds and copies the plugin files into `OBSIDIAN_PLUGIN_DIR`, and creates a `.hotreload` marker file.

3. *(Recommended)* Install the community **[Hot-Reload](https://github.com/pjeby/hot-reload)** plugin in your dev vault so Obsidian automatically reloads the plugin on every build (or run `Reload app without saving` from the Command Palette).

### Scripts

```bash
# Watch mode with auto-sync to OBSIDIAN_PLUGIN_DIR
npm run dev

# Type-check + production build
npm run build

# Run unit tests & local rclone integration tests
npm test
```
