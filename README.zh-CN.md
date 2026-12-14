# Obsidian Rclone Sync

[English](./README.md) | 简体中文

一款基于本机 [`rclone`](https://rclone.org/) 的 Obsidian 桌面端同步插件，支持实时进度展示、自动同步、`.rcloneignore` 忽略规则编辑、代理配置以及单飞队列保护。

> [!CAUTION]
> **同步前重要风险提示 —— 请务必先做好备份！**
>
> 文件同步一旦配置错误，可能会**覆盖或永久删除本地或远端笔记**。在首次同步、切换远端路径、或更改同步模式前，请务必注意以下事项：
>
> 1. **先完整备份你的 Vault**：例如把整个仓库目录复制到其他位置、打包压缩成 `.zip`、使用 Git 版本管理，或开启 Time Machine / 系统快照。如果远端目录已有旧笔记，也建议先备份远端目录。
> 2. **务必了解各同步模式的覆盖/删除行为**：
>    - **双向同步 (`rclone bisync`)**：属于 rclone 官方标注的高级命令。首次执行 **初始化 (`--resync`)** 时默认以本地（Path1）覆盖远端（Path2）的差异文件；之后的增量同步会将**修改和删除双向传播**到另一端。
>    - **单向推送 (`push`，`rclone sync 本地 -> 远端`)**：以本地为镜像同步到远端，**会删除远端存在但本地不存在的文件**。
>    - **单向拉取 (`pull`，`rclone sync 远端 -> 本地`)**：以远端为镜像同步到本地，**会删除本地存在但远端不存在的文件**。
> 3. **先跑「干跑测试 (Dry Run)」再正式同步**：正式执行前，强烈建议先在命令面板运行 **「干跑测试同步 (Dry Run)」**（`--dry-run`），在日志弹窗里确认即将上传、覆盖或删除的文件清单无误后再同步。
> 4. **不要对同一仓库同时运行多个同步工具**：请勿同时用 iCloud、OneDrive、Dropbox、Syncthing 或其他 Obsidian 同步插件同步同一个 Vault，否则极易产生冲突副本或误删文件。
> 5. **优先使用 rclone 原生网盘后端，尽量避免通用 WebDAV**：原生后端（如 `koofr`、`filen`、`drive`、`onedrive`、`s3`）能正确保留修改时间（`modtime`）和哈希校验；通用 WebDAV（`vendor = other`）通常不支持设置 `modtime`，容易导致文件反复全量重传。

## 功能特性

- **点击主动同步**：左侧 Ribbon 图标一键同步 + 命令面板指令（立即同步 / 查看进度与日志 / 干跑测试 / 取消同步 / Bisync 初始化）
- **多种自动同步**：支持启动延迟同步、定时自动同步、文件变更防抖同步（内置同步后冷却回环抑制，避免拉取远端更新时二次误触发）
- **三种同步模式**：默认双向同步 (`rclone bisync`，内置 `--resilient --recover` 及冲突解决策略)，也可切换为单向推送 (`push`) 或单向拉取 (`pull`)
- **`.rcloneignore` 忽略规则**：在 Vault 根目录使用 `.rcloneignore`（通过 `--exclude-from` 传给 rclone），并支持在插件设置页一键生成默认模板和直接编辑保存
- **代理支持与跨平台本机配置隔离**：`rclone` 路径、配置文件路径和代理地址（HTTP / HTTPS / SOCKS5）均自动仅保存在当前设备本地（不写入 `data.json`），Mac / Windows / Linux 跨平台同步时不会互相覆盖或产生路径冲突
- **实时同步进度**：解析 rclone JSON 统计日志，在底部状态栏和进度弹窗中实时显示进度条、百分比、已传输字节、文件数、速度、ETA、当前传输文件及完整日志
- **中英文界面自适应**：自动跟随 Obsidian 界面语言切换英文与简体中文
- **单飞锁 + 单槽排队合并**：同一时间最多运行一个 rclone 进程；同步未结束时再次触发：
  - **手动触发**：弹出进度提醒，并将请求合并入单一待执行槽位（当前完成后自动再同步一次），点击底部状态栏可随时查看进度、取消排队或中止当前任务
  - **文件变更触发**：静默合并到待执行槽位，确保同步中途产生的新修改不丢失
  - **定时触发**：静默跳过当前周期，避免任务堆积

---

## 各平台安装 `rclone` 说明

本插件依赖本机已安装的 `rclone` 可执行文件。建议安装较新版本（以获得最新的 `bisync` 修复以及 `filen` 等新网盘原生支持）。

### macOS

- **Homebrew（推荐）**：
  ```bash
  brew install rclone
  ```
- **官方安装脚本**：
  ```bash
  sudo -v ; curl https://rclone.org/install.sh | sudo bash
  ```
- **手动下载**：前往 [rclone.org/downloads](https://rclone.org/downloads/) 下载 macOS 二进制包。

插件会自动检测 `/opt/homebrew/bin/rclone`、`/usr/local/bin/rclone`、`/usr/bin/rclone` 和 `~/.local/bin/rclone`。

### Windows

- **WinGet（推荐）**：
  ```powershell
  winget install Rclone.Rclone
  ```
- **Scoop**：
  ```powershell
  scoop install rclone
  ```
- **Chocolatey**：
  ```powershell
  choco install rclone
  ```
- **手动下载**：前往 [rclone.org/downloads](https://rclone.org/downloads/) 下载 Windows 压缩包，解压出 `rclone.exe`（例如放到 `C:\rclone\rclone.exe`），并将其目录加入系统环境变量 `PATH`，或在插件设置中直接填写 `rclone.exe` 路径。

插件会自动检测 `C:\Program Files\rclone\rclone.exe`、`C:\rclone\rclone.exe`、Scoop 与 WinGet 路径，未命中时回退到系统 `PATH`。

### Linux

- **官方安装脚本（推荐，获取最新版本）**：
  ```bash
  sudo -v ; curl https://rclone.org/install.sh | sudo bash
  ```
- **发行版包管理器**（注意：部分发行版软件源里的版本可能较旧）：
  ```bash
  # Debian / Ubuntu
  sudo apt update && sudo apt install rclone

  # Fedora / RHEL
  sudo dnf install rclone

  # Arch Linux
  sudo pacman -S rclone
  ```

### 验证安装并配置远端

1. 验证 `rclone` 是否安装成功：
   ```bash
   rclone version
   ```
2. 按交互向导添加你的网盘或对象存储：
   ```bash
   rclone config
   ```
3. 查看已配置好的远端列表：
   ```bash
   rclone listremotes
   ```

---

## 安装与使用

### 1. 构建插件

```bash
npm install
npm run build
```

构建完成后会在项目根目录生成 `main.js`。

### 2. 安装到 Obsidian Vault

将以下 3 个文件复制到你的仓库插件目录 `<你的Vault>/.obsidian/plugins/rclone-sync/`：

- `main.js`
- `manifest.json`
- `styles.css`

在 Obsidian「设置 → 第三方插件」中启用 **Rclone Sync**。

### 3. 首次配置

1. **先备份你的 Vault**（请仔细阅读文档顶部的风险提醒）。
2. 在插件设置页点击「自动检测」与「测试」，确认 `rclone` 可正常调用。
3. 填写 **远端路径 (Remote Path)**（例如 `gdrive:Obsidian/MyVault`，也支持点击「读取可用 Remote」快捷填充）。
4. （可选）如需通过代理访问网盘，在「代理地址 (Proxy)」中填写代理地址（如 `http://127.0.0.1:7890` 或 `socks5://127.0.0.1:7891`）。
5. 在「忽略文件 (`.rcloneignore`)」区域点击「创建默认文件」生成 `.rcloneignore`，按需修改并保存。
6. 建议先在命令面板运行一次 **「干跑测试同步 (Dry Run)」** 预览变更。
7. 如果使用默认的 **双向同步 (`bisync`)**，首次同步请先点击设置页或命令面板中的 **「执行 Bisync 初始化 (`--resync`)」** 建立双端基线，之后即可正常增量同步。

---

## 开发与测试

### 实时开发预览（免手动拷贝）

1. 在项目根目录创建 `.env.local`（已被 `.gitignore` 忽略，可参考 `.env.example`），指定你的 Obsidian 测试库插件目录：

   ```bash
   OBSIDIAN_PLUGIN_DIR=/Users/yourname/Documents/Obsidian/DEV/.obsidian/plugins/rclone-sync
   ```

2. 启动监听模式：

   ```bash
   npm run dev
   ```

   每次保存 `src/`、`styles.css` 或 `manifest.json` 时，构建产物会自动同步到上述目录，并自动创建 `.hotreload` 标记文件。

3. （推荐）在 Obsidian 测试库中安装社区插件 **[Hot-Reload](https://github.com/pjeby/hot-reload)**（或在命令面板执行 `Reload app without saving`），即可在保存代码后自动热重载插件，实现实时预览。

### 常用命令

```bash
# 监听模式构建（自动同步到 OBSIDIAN_PLUGIN_DIR）
npm run dev

# 类型检查 + 生产构建
npm run build

# 运行单元测试与本地 rclone 集成测试
npm test
```
