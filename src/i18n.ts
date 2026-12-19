export type Locale = "en" | "zh";

const EN = {
  // General & Commands
  "ribbon.syncNow": "Rclone Sync: Sync now",
  "cmd.syncNow": "Sync now",
  "cmd.openProgress": "View sync progress and logs",
  "cmd.cancelSync": "Cancel current sync",
  "cmd.dryRun": "Dry run sync",
  "cmd.bisyncResync": "Initialize bisync (--resync)",

  // Notices & Errors
  "notice.cancelling": "Cancelling current rclone sync task...",
  "notice.noActiveSync": "No active sync task to cancel.",
  "notice.noRemotePath": "Configure a remote path in Rclone Sync settings first.",
  "notice.desktopOnly": "Rclone Sync only supports local desktop vaults.",
  "notice.overlapQueued":
    "Sync is already running ({pct}{speed}, elapsed {elapsed}). Queued one follow-up sync automatically. Click the status bar to view progress or cancel.",
  "notice.overlapAlreadyQueued":
    "Sync is already running ({pct}{speed}). One follow-up sync is already queued. Click the status bar to view progress or cancel.",
  "notice.syncCancelled": "Rclone sync cancelled.",
  "notice.syncFailed": "Rclone sync failed: {error}{hint}\nClick the status bar to view detailed logs.",
  "notice.syncFailedResyncHint":
    "\nTip: Run 'Initialize bisync (--resync)' for first-time bisync setup or after an interruption.",
  "notice.dryRunDone": "Rclone dry run completed ({transfers} files, {duration}s).",
  "notice.syncDone": "Rclone sync completed ({transfers} files, {duration}s).",
  "notice.detectedBinary": "Detected rclone: {path}",
  "notice.testSuccess": "Connection OK: {version}\nPath: {binary}",
  "notice.testFailed": "Failed to detect rclone: {error}",
  "notice.noRemotesFound": "No remotes found in rclone config. Run 'rclone config' first.",
  "notice.listRemotesFailed": "Failed to list remotes: {error}",
  "notice.ignoreCreated": "Created default ignore file: {path}",
  "notice.ignoreExistsRefreshed": "Ignore file already exists; content refreshed.",
  "notice.ignoreReloaded": "Reloaded ignore rules from disk.",
  "notice.ignoreSaved": "Saved ignore rules to {path}",
  "notice.logsCopied": "Copied sync logs to clipboard.",
  "notice.pendingCleared": "Cancelled queued sync request.",

  // Validation & Runner messages
  "error.emptyRemotePath": "Remote path is not configured. Please set it in plugin settings.",
  "error.unsupportedMode": "Unsupported sync mode: {mode}",
  "error.spawnFailed": "Failed to start rclone process: {error}",
  "error.spawnBinaryFailed": "Failed to start rclone ({binary}): {error}",
  "error.binaryNotFound": 'rclone executable "{binary}" not found. Check the rclone path in settings.',
  "error.timeout": "Sync timed out after {minutes} min and was terminated automatically.",
  "error.cancelledByUser": "Sync was cancelled by user.",
  "error.timedOutShort": "Sync aborted due to timeout.",
  "error.unknownExit": "rclone exited abnormally (exit code {code}).",
  "error.unknown": "Unknown error",
  "error.bisyncLockActive":
    "Another rclone bisync for this vault is still running (PID {pid}). Wait for it to finish, then sync again.\nLock file: {path}",
  "error.bisyncLockBlocked":
    "A bisync lock file is blocking sync and could not be removed automatically. Make sure no other rclone bisync is running for this vault, then delete:\n{path}",
  "log.execCommand": "Command: {cmd}",
  "log.usingProxy": "Proxy: {proxy}",
  "log.cancelling": "Cancelling current sync task...",
  "log.staleLockRemoved":
    "Removed a bisync lock left by an interrupted run (rclone PID {pid} is no longer running): {path}",
  "log.retryingAfterLock": "Retrying sync after removing the stale lock...",

  // Progress phases
  "phase.connecting": "Connecting to remote and scanning changes...",
  "phase.transferring": "Transferring {count} file(s)",
  "phase.finalizing": "Finalizing and verifying state",
  "phase.checking": "Comparing files ({checks}/{total})",
  "phase.scanning": "Scanning file list...",
  "phase.completed": "Sync completed",
  "phase.ready": "Ready",
  "phase.syncing": "Syncing...",
  "phase.done": "Completed",
  "phase.scanningShort": "Scanning",

  // Modes & Triggers
  "mode.bisync": "Bidirectional (bisync)",
  "mode.push": "One-way push (local -> remote)",
  "mode.pull": "One-way pull (remote -> local)",
  "trigger.manual": "Manual",
  "trigger.interval": "Scheduled",
  "trigger.file-change": "File change",
  "trigger.startup": "Startup",

  // Status bar
  "status.ariaDefault": "Click to view rclone sync progress and logs",
  "status.dryRunPrefix": "Dry run",
  "status.syncingPrefix": "Syncing",
  "status.scanningSuffix": " scanning...",
  "status.queuedSuffix": " [+1 queued]",
  "status.ariaSyncing": "{phase}{queued} · Click to view details or cancel",
  "status.ariaQueuedNote": " (1 sync queued)",
  "status.cancelling": "Rclone: Cancelling...",
  "status.ariaCancelling": "Terminating rclone process",
  "status.ready": "Rclone: Ready",
  "status.ariaReady": "Rclone sync ready · Click to open sync panel",
  "status.cancelled": "Rclone: Cancelled ({time})",
  "status.ariaCancelled": "Last sync was cancelled · Click to open sync panel",
  "status.dryRunDone": "Dry run {time}",
  "status.synced": "Synced {time}",
  "status.ariaSuccess": "Last sync succeeded ({transfers} files transferred) · Click to view logs",
  "status.failed": "Rclone: Failed ({time})",
  "status.ariaFailed": "Last sync failed: {error} · Click to view logs",

  // Progress Modal
  "modal.title": "Rclone sync status",
  "modal.statBytes": "Data transferred",
  "modal.statFiles": "Files transferred",
  "modal.statSpeed": "Transfer speed",
  "modal.statEta": "ETA / Elapsed",
  "modal.logsTitle": "Live logs",
  "modal.copyLogs": "Copy logs",
  "modal.noLogs": "No log entries yet.",
  "modal.badgeDryRun": "Dry run",
  "modal.badgeSyncing": "Syncing",
  "modal.badgeCancelling": "Cancelling",
  "modal.badgeCancelled": "Cancelled",
  "modal.badgeDryRunDone": "Dry run done",
  "modal.badgeSuccess": "Succeeded",
  "modal.badgeFailed": "Failed",
  "modal.badgeIdle": "Idle",
  "modal.metaCancelling": "Safely terminating rclone process...",
  "modal.metaFinished": "{mode} · {trigger} · Finished at {time} ({duration}s)",
  "modal.metaIdle": "No sync has been run yet.",
  "modal.pendingCoalesced":
    "1 follow-up sync is queued ({count} triggers coalesced) and will start automatically after the current run.",
  "modal.pendingSingle":
    "1 follow-up sync is queued ({trigger}) and will start automatically after the current run.",
  "modal.clearPending": "Cancel queue",
  "modal.resyncAlert":
    "rclone bisync needs initialization or baseline recovery (first run or interrupted previous run).",
  "modal.resyncBtn": "Initialize bisync (--resync)",
  "modal.syncNow": "Sync now",
  "modal.dryRunBtn": "Dry run",
  "modal.cancellingBtn": "Cancelling...",
  "modal.cancelBtn": "Cancel sync",
  "modal.queuedBtn": "Queued",
  "modal.queueNextBtn": "Queue another sync",
  "modal.transferringTitle": "Transferring ({count})",

  // Settings Tab
  "settings.sectionRclone": "Rclone configuration",
  "settings.rclonePathName": "Rclone executable path",
  "settings.rclonePathDesc": "Stored on this device only (not synced). Leave empty to auto-detect common locations (such as /opt/homebrew/bin/rclone or PATH).",
  "settings.rclonePathPlaceholder": "Auto-detect",
  "settings.autoDetectBtn": "Auto-detect",
  "settings.testBtn": "Test",

  "settings.configPathName": "Rclone config file path (optional)",
  "settings.configPathDesc": "Stored on this device only (not synced). Leave empty to use the default rclone config (~/.config/rclone/rclone.conf).",
  "settings.configPathPlaceholder": "Use default config",

  "settings.remotePathName": "Remote path",
  "settings.remotePathDesc": "Example: gdrive:Notes/MyVault or s3:my-bucket/notes",
  "settings.remotePathPlaceholder": "remote:path/to/vault",
  "settings.listRemotesBtn": "List remotes",
  "settings.clickToFillPrefix": "Click to fill prefix:",

  "settings.syncModeName": "Sync mode",
  "settings.syncModeDesc": "Bidirectional (bisync) is recommended for multi-device setups; one-way sync mirrors source onto destination.",
  "settings.modeBisync": "Bidirectional sync (rclone bisync)",
  "settings.modePush": "One-way push (local -> remote)",
  "settings.modePull": "One-way pull (remote -> local)",

  "settings.conflictName": "Bisync conflict strategy",
  "settings.conflictDesc": "How to resolve files modified on both sides (loser files are kept with a .conflict suffix).",
  "settings.conflictNewer": "Keep newer (newer) - recommended",
  "settings.conflictOlder": "Keep older (older)",
  "settings.conflictLarger": "Keep larger (larger)",
  "settings.conflictSmaller": "Keep smaller (smaller)",
  "settings.conflictPath1": "Prefer local (path1)",
  "settings.conflictPath2": "Prefer remote (path2)",
  "settings.conflictNone": "Do not auto-resolve (rename both)",

  "settings.resyncName": "Bisync initial setup (--resync)",
  "settings.resyncDesc": "Run once when enabling bisync, switching remote path, or rebuilding baseline after an interruption.",
  "settings.resyncBtn": "Run --resync",

  "settings.proxyName": "Proxy URL (optional)",
  "settings.proxyDesc": "Stored on this device only (not synced). Passed to rclone via environment variables; supports http://, https://, socks5:// (e.g. http://127.0.0.1:7890). Leave empty to inherit system environment.",
  "settings.proxyPlaceholder": "http://127.0.0.1:7890",

  "settings.extraArgsName": "Extra rclone arguments (optional)",
  "settings.extraArgsDesc": "Appended to the rclone command, e.g. --transfers 4 --fast-list",
  "settings.extraArgsPlaceholder": "--transfers 4 --fast-list",

  "settings.timeoutName": "Sync timeout (minutes)",
  "settings.timeoutDesc": "Automatically terminates hung rclone processes. Set 0 for no limit.",

  "settings.sectionAutoSync": "Auto-sync and notifications",
  "settings.startupSyncName": "Auto-sync on startup",
  "settings.startupSyncDesc": "Automatically run a sync shortly after opening the vault.",
  "settings.startupDelayName": "Startup sync delay (seconds)",
  "settings.startupDelayDesc": "Wait for plugins and workspace indexing to settle before syncing.",

  "settings.intervalSyncName": "Periodic auto-sync",
  "settings.intervalSyncDesc": "Sync at fixed intervals (silently skipped if a sync is already running).",
  "settings.intervalMinutesName": "Sync interval (minutes)",
  "settings.intervalMinutesDesc": "Minimum 1 minute.",

  "settings.fileChangeSyncName": "Auto-sync on file changes (debounced)",
  "settings.fileChangeSyncDesc": "Automatically sync after editing, creating, deleting, or renaming files; coalesced if already syncing.",
  "settings.debounceSecondsName": "Debounce delay (seconds)",
  "settings.debounceSecondsDesc": "Wait time after the last edit before triggering sync (minimum 3 seconds).",

  "settings.notificationName": "Completion notices",
  "settings.notificationDesc": "Overlap reminders and failure notices are always shown.",
  "settings.notifyManualErrors": "Manual syncs and errors only (recommended)",
  "settings.notifyAll": "All completed syncs",
  "settings.notifyErrorsOnly": "Errors only",

  "settings.sectionIgnore": "Ignore file (.rcloneignore)",
  "settings.enableIgnoreName": "Enable ignore file (--exclude-from)",
  "settings.enableIgnoreDesc": "Pass the ignore rules file to rclone during sync.",
  "settings.ignoreFileName": "Ignore file path",
  "settings.ignoreFileDesc": "Relative to vault root (default .rcloneignore) or an absolute path.",
  "settings.ignoreEditorName": "Ignore rules editor",
  "settings.ignoreEditorDesc": "Edit and save rclone exclude rules directly.",
  "settings.ignorePathLabel": "File path: {path}",
  "settings.ignoreNotCreated": "Not created yet: {path}",
  "settings.ignoreLoaded": "Loaded: {path}",
  "settings.ignoreSavedLabel": "Saved: {path}",
  "settings.createDefaultBtn": "Create default",
  "settings.reloadBtn": "Reload",
  "settings.saveIgnoreBtn": "Save rules",
  "settings.ignorePlaceholder": "# One rclone exclude pattern per line, e.g.:\n{configDir}/workspace.json\n.trash/**\n*.tmp",
} as const;

export type TranslationKey = keyof typeof EN;

const ZH: Record<TranslationKey, string> = {
  // General & Commands
  "ribbon.syncNow": "Rclone Sync: 立即同步",
  "cmd.syncNow": "立即同步",
  "cmd.openProgress": "查看同步进度与日志",
  "cmd.cancelSync": "取消当前同步",
  "cmd.dryRun": "干跑测试同步 (Dry Run)",
  "cmd.bisyncResync": "执行 Bisync 初始化 (--resync)",

  // Notices & Errors
  "notice.cancelling": "正在取消当前 Rclone 同步任务...",
  "notice.noActiveSync": "当前没有正在进行的同步任务。",
  "notice.noRemotePath": "请先在 Rclone Sync 插件设置中配置远端路径。",
  "notice.desktopOnly": "Rclone Sync 仅支持桌面端本地文件仓库。",
  "notice.overlapQueued":
    "同步正在进行中（{pct}{speed}，已耗时 {elapsed}），已将本次请求加入队列，当前完成后自动再同步一次。点击底部状态栏可查看进度或取消。",
  "notice.overlapAlreadyQueued":
    "同步正在进行中（{pct}{speed}），队列中已有 1 次待执行同步，请稍候。点击底部状态栏可查看进度或取消。",
  "notice.syncCancelled": "Rclone 同步已取消。",
  "notice.syncFailed": "Rclone 同步失败：{error}{hint}\n点击底部状态栏可查看详细日志。",
  "notice.syncFailedResyncHint":
    "\n提示：首次使用 bisync 或异常中断后需执行「执行 Bisync 初始化 (--resync)」。",
  "notice.dryRunDone": "Rclone 干跑测试完成（传输 {transfers} 个文件，耗时 {duration}s）。",
  "notice.syncDone": "Rclone 同步完成（传输 {transfers} 个文件，耗时 {duration}s）。",
  "notice.detectedBinary": "已检测到 rclone: {path}",
  "notice.testSuccess": "连接正常：{version}\n路径：{binary}",
  "notice.testFailed": "检测 rclone 失败：{error}",
  "notice.noRemotesFound": "未在 rclone 配置中找到任何 Remote，请先运行 rclone config。",
  "notice.listRemotesFailed": "读取 Remote 列表失败：{error}",
  "notice.ignoreCreated": "已创建默认忽略文件：{path}",
  "notice.ignoreExistsRefreshed": "忽略文件已存在，已刷新内容。",
  "notice.ignoreReloaded": "已从磁盘重新加载忽略规则。",
  "notice.ignoreSaved": "忽略规则已保存到 {path}",
  "notice.logsCopied": "已复制同步日志到剪贴板。",
  "notice.pendingCleared": "已取消排队中的同步请求。",

  // Validation & Runner messages
  "error.emptyRemotePath": "未配置远端路径（Remote Path），请先在插件设置中填写。",
  "error.unsupportedMode": "不支持的同步模式: {mode}",
  "error.spawnFailed": "无法启动 rclone 进程: {error}",
  "error.spawnBinaryFailed": "无法启动 rclone ({binary}): {error}",
  "error.binaryNotFound": '未找到 rclone 可执行文件 "{binary}"，请在插件设置中检查 rclone 路径。',
  "error.timeout": "同步超时（超过 {minutes} 分钟），已自动终止 rclone 进程。",
  "error.cancelledByUser": "同步已被用户取消。",
  "error.timedOutShort": "同步超时已中止。",
  "error.unknownExit": "rclone 异常退出（退出码 {code}）。",
  "error.unknown": "未知错误",
  "error.bisyncLockActive":
    "此仓库的另一个 rclone bisync 仍在运行（PID {pid}），请等待其完成后再同步。\n锁文件：{path}",
  "error.bisyncLockBlocked":
    "bisync 锁文件阻止了同步，且无法自动清除。请确认没有其他 rclone bisync 正在同步此仓库后，手动删除：\n{path}",
  "log.execCommand": "执行命令: {cmd}",
  "log.usingProxy": "使用代理: {proxy}",
  "log.cancelling": "正在取消当前同步任务...",
  "log.staleLockRemoved": "已清除上次中断遗留的 bisync 锁文件（rclone 进程 PID {pid} 已不存在）：{path}",
  "log.retryingAfterLock": "已清除遗留锁文件，正在重新同步...",

  // Progress phases
  "phase.connecting": "正在连接远端并扫描变更...",
  "phase.transferring": "正在传输 {count} 个文件",
  "phase.finalizing": "正在收尾并校验状态",
  "phase.checking": "正在比对文件 ({checks}/{total})",
  "phase.scanning": "正在扫描文件列表...",
  "phase.completed": "同步完成",
  "phase.ready": "准备就绪",
  "phase.syncing": "同步中...",
  "phase.done": "已完成",
  "phase.scanningShort": "扫描中",

  // Modes & Triggers
  "mode.bisync": "双向同步 (bisync)",
  "mode.push": "单向推送 (本地 -> 远端)",
  "mode.pull": "单向拉取 (远端 -> 本地)",
  "trigger.manual": "手动触发",
  "trigger.interval": "定时自动同步",
  "trigger.file-change": "文件变更自动同步",
  "trigger.startup": "启动自动同步",

  // Status bar
  "status.ariaDefault": "点击查看 Rclone 同步进度与日志",
  "status.dryRunPrefix": "干跑",
  "status.syncingPrefix": "同步中",
  "status.scanningSuffix": " 扫描中...",
  "status.queuedSuffix": " [+1 排队]",
  "status.ariaSyncing": "{phase}{queued} · 点击查看详情或取消",
  "status.ariaQueuedNote": "（已有 1 个排队任务）",
  "status.cancelling": "Rclone: 正在取消...",
  "status.ariaCancelling": "正在终止 rclone 进程",
  "status.ready": "Rclone: 就绪",
  "status.ariaReady": "Rclone 同步就绪 · 点击打开同步面板",
  "status.cancelled": "Rclone: 已取消 ({time})",
  "status.ariaCancelled": "上次同步已取消 · 点击打开同步面板",
  "status.dryRunDone": "干跑完成 {time}",
  "status.synced": "已同步 {time}",
  "status.ariaSuccess": "上次同步成功（传输 {transfers} 个文件）· 点击查看日志",
  "status.failed": "Rclone: 失败 ({time})",
  "status.ariaFailed": "上次同步失败：{error} · 点击查看日志",

  // Progress Modal
  "modal.title": "Rclone 同步状态",
  "modal.statBytes": "已传输数据",
  "modal.statFiles": "传输文件数",
  "modal.statSpeed": "传输速度",
  "modal.statEta": "剩余 / 耗时",
  "modal.logsTitle": "实时日志",
  "modal.copyLogs": "复制日志",
  "modal.noLogs": "暂无日志记录。",
  "modal.badgeDryRun": "干跑测试中",
  "modal.badgeSyncing": "同步中",
  "modal.badgeCancelling": "正在取消",
  "modal.badgeCancelled": "已取消",
  "modal.badgeDryRunDone": "干跑完成",
  "modal.badgeSuccess": "同步成功",
  "modal.badgeFailed": "同步失败",
  "modal.badgeIdle": "空闲",
  "modal.metaCancelling": "正在安全终止 rclone 进程...",
  "modal.metaFinished": "{mode} · {trigger} · 完成于 {time}（耗时 {duration}s）",
  "modal.metaIdle": "尚未执行过同步任务。",
  "modal.pendingCoalesced":
    "队列中有 1 个待执行同步（已合并 {count} 次触发），当前任务完成后将自动运行。",
  "modal.pendingSingle":
    "队列中有 1 个待执行同步（{trigger}），当前任务完成后将自动运行。",
  "modal.clearPending": "取消排队",
  "modal.resyncAlert":
    "检测到 rclone bisync 需要初始化或重新建立基线（首次使用 bisync 或上次意外中断）。",
  "modal.resyncBtn": "执行 Bisync 初始化 (--resync)",
  "modal.syncNow": "立即同步",
  "modal.dryRunBtn": "干跑测试 (Dry Run)",
  "modal.cancellingBtn": "正在取消...",
  "modal.cancelBtn": "取消当前同步",
  "modal.queuedBtn": "已加入队列",
  "modal.queueNextBtn": "完成后再同步一次",
  "modal.transferringTitle": "正在传输 ({count})",

  // Settings Tab
  "settings.sectionRclone": "Rclone 配置",
  "settings.rclonePathName": "rclone 可执行文件路径",
  "settings.rclonePathDesc": "仅保存在本机（不会随 data.json 同步）。留空将自动检测常见安装路径（如 /opt/homebrew/bin/rclone 或系统 PATH）。",
  "settings.rclonePathPlaceholder": "自动检测",
  "settings.autoDetectBtn": "自动检测",
  "settings.testBtn": "测试",

  "settings.configPathName": "rclone 配置文件路径（可选）",
  "settings.configPathDesc": "仅保存在本机（不会随 data.json 同步）。留空则使用 rclone 默认配置（~/.config/rclone/rclone.conf）。",
  "settings.configPathPlaceholder": "使用默认配置",

  "settings.remotePathName": "远端路径",
  "settings.remotePathDesc": "例如：gdrive:Notes/MyVault 或 s3:my-bucket/notes",
  "settings.remotePathPlaceholder": "remote:path/to/vault",
  "settings.listRemotesBtn": "读取可用 Remote",
  "settings.clickToFillPrefix": "点击填充前缀：",

  "settings.syncModeName": "同步模式",
  "settings.syncModeDesc": "推荐多设备使用双向同步 (bisync)；单向同步会以源端覆盖目标端。",
  "settings.modeBisync": "双向同步 (rclone bisync)",
  "settings.modePush": "单向推送 (本地 -> 远端)",
  "settings.modePull": "单向拉取 (远端 -> 本地)",

  "settings.conflictName": "Bisync 冲突解决策略",
  "settings.conflictDesc": "两端同时修改同一文件时的保留策略（败者文件会加 .conflict 后缀保留）。",
  "settings.conflictNewer": "保留较新修改 (newer) - 推荐",
  "settings.conflictOlder": "保留较旧修改 (older)",
  "settings.conflictLarger": "保留较大文件 (larger)",
  "settings.conflictSmaller": "保留较小文件 (smaller)",
  "settings.conflictPath1": "优先本地 (path1)",
  "settings.conflictPath2": "优先远端 (path2)",
  "settings.conflictNone": "不自动裁决（两端均重命名保留）",

  "settings.resyncName": "Bisync 首次初始化 (--resync)",
  "settings.resyncDesc": "首次启用双向同步、切换远端路径或异常中断需要重建基线时点击执行。",
  "settings.resyncBtn": "执行初始化 (--resync)",

  "settings.proxyName": "代理地址 (Proxy，可选)",
  "settings.proxyDesc": "仅保存在本机（不会随 data.json 同步）。通过环境变量传给 rclone，支持 http://、https://、socks5://（如 http://127.0.0.1:7890）；留空则沿用系统环境。",
  "settings.proxyPlaceholder": "http://127.0.0.1:7890",

  "settings.extraArgsName": "额外 rclone 参数（可选）",
  "settings.extraArgsDesc": "附加到 rclone 命令末尾，例如：--transfers 4 --fast-list",
  "settings.extraArgsPlaceholder": "--transfers 4 --fast-list",

  "settings.timeoutName": "单次同步超时（分钟）",
  "settings.timeoutDesc": "防止网络假死导致同步进程永久挂起，填 0 表示不限制。",

  "settings.sectionAutoSync": "自动同步与提醒",
  "settings.startupSyncName": "启动时自动同步",
  "settings.startupSyncDesc": "打开仓库后延迟数秒自动同步一次。",
  "settings.startupDelayName": "启动同步延迟（秒）",
  "settings.startupDelayDesc": "等待插件与索引加载完成后再开始同步。",

  "settings.intervalSyncName": "定时自动同步",
  "settings.intervalSyncDesc": "每隔固定分钟数触发一次同步（若上次未结束将静默跳过本次定时）。",
  "settings.intervalMinutesName": "定时同步间隔（分钟）",
  "settings.intervalMinutesDesc": "最小 1 分钟。",

  "settings.fileChangeSyncName": "文件变更后自动同步（防抖）",
  "settings.fileChangeSyncDesc": "编辑/新增/删除笔记后，等待静默一段时间自动同步；若正在同步则自动合并为一次待执行任务。",
  "settings.debounceSecondsName": "变更防抖延迟（秒）",
  "settings.debounceSecondsDesc": "最后一次修改后等待多少秒触发同步（最小 3 秒）。",

  "settings.notificationName": "同步完成弹窗提醒",
  "settings.notificationDesc": "重复触发提醒及同步失败提醒始终显示。",
  "settings.notifyManualErrors": "仅手动同步与错误时提醒（推荐）",
  "settings.notifyAll": "所有同步完成均提醒",
  "settings.notifyErrorsOnly": "仅错误时提醒",

  "settings.sectionIgnore": "忽略文件 (.rcloneignore)",
  "settings.enableIgnoreName": "启用忽略文件 (--exclude-from)",
  "settings.enableIgnoreDesc": "同步时将忽略规则文件传给 rclone。",
  "settings.ignoreFileName": "忽略文件路径",
  "settings.ignoreFileDesc": "相对于仓库根目录的文件名（默认 .rcloneignore），也支持绝对路径。",
  "settings.ignoreEditorName": "忽略规则编辑器",
  "settings.ignoreEditorDesc": "直接编辑并保存 rclone 排除规则。",
  "settings.ignorePathLabel": "文件路径：{path}",
  "settings.ignoreNotCreated": "文件尚未创建：{path}",
  "settings.ignoreLoaded": "已加载：{path}",
  "settings.ignoreSavedLabel": "已保存：{path}",
  "settings.createDefaultBtn": "创建默认文件",
  "settings.reloadBtn": "重新加载",
  "settings.saveIgnoreBtn": "保存忽略规则",
  "settings.ignorePlaceholder": "# 每行一条 rclone 排除规则，例如：\n{configDir}/workspace.json\n.trash/**\n*.tmp",
};

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  en: EN,
  zh: ZH,
};

let activeLocale: Locale = "en";
let overrideLocale: Locale | null = null;

export function initLocaleFromLanguage(language: string): void {
  activeLocale = language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function setLocaleOverride(locale: Locale | null): void {
  overrideLocale = locale;
}

export function detectLocale(): Locale {
  return overrideLocale ?? activeLocale;
}

export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  const locale = detectLocale();
  const template = DICTIONARIES[locale][key] ?? EN[key];
  if (!vars) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    vars[name] !== undefined ? String(vars[name]) : `{${name}}`,
  );
}
