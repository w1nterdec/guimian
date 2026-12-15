# 归眠 v3.0.2 发布说明

日期：2026-12-15　版本：`versionName 3.0.2` / `versionCode 8` / `package.json 3.0.2` / SW 缓存 `guimian-v3.8` / `DATA_VERSION 3`

基线：v3.0.1（`eada13f`）。这一版只改「数据备份」这一块，不动算法、提醒与其它页面。

---

## 为什么改

1. **旧版导出在 Android App 里不生效**：`exportData()` 用 `Blob` + `<a download>`，Capacitor 的 WebView 没有实现浏览器下载管理器，点「导出备份」不会产生任何文件（浏览器 PWA 下正常）。
2. 之前只有「导出」一条备份路径：导出失败就等于没有备份，也没有任何本机恢复点。

## 改动

### 1. 导出：App 内改走系统分享，浏览器保持下载

- `dist/app.js`
  - 抽出 `buildBackup()`（导出 / 本机快照共用；`settings.key` 恒为空串，API Key 不落任何备份）。
  - `exportData()`：检测 `Capacitor.Plugins.Filesystem` / `Share`：
    1. `Filesystem.writeFile({ path: 'guimian-backups/guimian-YYYY-MM-DD.json', directory: 'CACHE', encoding: 'utf8', recursive: true })`；
    2. `Share.share({ files: [uri], dialogTitle: '保存或发送归眠备份' })` → 系统分享面板（保存到文件 / 发微信、QQ 等）；成功后 `markBackedUp()` 写 `kv.lastBackupAt` + toast 已导出；
    3. 用户取消分享（错误信息含 cancel）→ toast 已取消，不记导出时间；
    4. 写文件成功但分享不可用 / 原生环境无插件 → 打开「备份文本」弹层兜底；
    5. 浏览器（无 Capacitor）→ 原来的 `downloadText()` Blob 下载，文件名 `guimian-YYYY-MM-DD.json`。
  - 新增 `downloadText()`、`openBackupText()`、`copyBackupText()`（`navigator.clipboard`，失败回退 `execCommand('copy')`）。
- `dist/index.html`：新增 `#backupTextSheet`（只读 `<textarea id="backupText">` + `#btnCopyBackup`），显示文件名与「粘贴到备忘录/聊天保存」的说明。
- 依赖：`@capacitor/filesystem@^6.0.4`、`@capacitor/share@^6.0.4`（Capacitor 6 兼容）；`npx cap sync android` 更新
  `android/capacitor.settings.gradle`、`android/app/capacitor.build.gradle` 与 `capacitor.plugins.json`（现 3 个插件）。

### 2. 本机备份（不依赖导出，App 内可恢复）

- 新 kv 键 `snapshots`：最多 5 份，每份 `{ id, at, kind, label, bytes, count, sig, payload }`；`payload` 即完整备份（同导出内容，无 API Key）。
- `saveSnapshot(kind, label)` / `renderSnapshots()` / `deleteSnapshot(id)` / `restoreSnapshot(id)`；恢复前自动再存一份 `preRestore`。
- 自动触发点：
  - `maybeAutoSnapshot()`：每天首次启动存一份 `auto`（空库不备份；同日已有自动备份或内容签名 `snapSig()` 与已有快照相同则跳过）；
  - `importBackup()`：当前有数据时，导入前存 `preImport`；
  - `wipeAll()`：清空前存 `preWipe`；
  - `restoreSnapshot()`：恢复前存 `preRestore`。
- 设置 → 数据：新增「本机备份」区块（`#btnSnapshotNow` 立即备份、`#snapshotList` 列表带「恢复 / 删除」）；资料行显示「本机备份 N 份（最近时间）」。
- `loadV3()` 启动时读取并校验快照（`id` + `payload.entries` 才保留）；导出的 JSON **不含** snapshots，数据版本仍为 3，旧版会忽略该键。

### 3. 导入：文件 / 粘贴文本 / 本机快照三入口共用一套校验

- 拆分：`validateBackup(d)` 校验 app/version/entries → `importBackup(d)`（preImport + 应用 + 汇总 toast）→ `applyImport(d)`（原 `importData` 主体，含 P2-8 的 `sanScale` / `sanScreening` 重算、hygiene 形状校验、量表与设置合并），返回 `{ ok, count, skipped, dropped }`。
- `importData(file)` = 读文件 + JSON.parse + `importBackup`；新增 `importText(text)`（10 MB 上限、同校验）+ `#importTextSheet`（设置 → 数据 →「粘贴文本导入」）；失败不关闭弹层。
- `restoreSnapshot` 直接调 `applyImport`，不再重复触发 preImport。

## 验证

- `npm test`：**39 pass / 0 fail**（core 未改；Node v24.19.0）。
- jsdom + fake-indexeddb 临时 harness（不提交）逐项实测：
  - 空库首次启动不产生自动快照；导入数据后重启 → 生成 1 份 `auto`（1 条日记、1 KB），同日再次重启不重复；列表显示「每日自动备份 · 时间 · N 条日记 · 大小 · 恢复/删除」。
  - 连续手动备份 5 份 → 上限 5；每份 payload 的 `settings.key` 为空串（不含 API Key），`bytes/count` 有值。
  - 清空 → 首位生成 `preWipe`、`entries=0`；`restoreSnapshot(preWipe)` → 3 条日记恢复。
  - 导出（Filesystem/Share 桩）：`writeFile` 调用 1 次（`guimian-backups/guimian-2026-12-15.json`，`directory: CACHE`，内容含 `"key": ""`）；`Share.share` 1 次 `files=[file:///cache/guimian-backups/guimian-2026-12-15.json]`；toast 已导出；`kv.lastBackupAt` 写入。
  - 分享取消：toast 已取消、不写 `lastBackupAt`、不弹文本层。
  - 原生环境但没有 FS 插件：打开备份文本层，文件名 `guimian-2026-12-15.json`，内容可 `JSON.parse`。
  - 浏览器环境：走原下载路径，`a.download = guimian-2026-12-15.json`，toast 已导出。
  - 粘贴文本导入：弹层粘贴 → 关闭、3 条日记、生成 `preImport`；非法 JSON → 弹层不关并提示「不是合法的 JSON 文本」。
- 构建：`npx cap sync android` → `./gradlew assembleRelease`（`BUILD SUCCESSFUL in 1m 12s`，218 tasks）→ `zipalign -p 4` → `apksigner sign`（`D:\guimian\keystore\guimian-release.jks`，alias `guimian`）。
  - APK：`D:\guimian\guimian-v3.0.2-release.apk`，3,484,229 字节，SHA-256 `ddefc667ec4bad3b5dcc77018bc1b06911835bf20f148077b2c0716bb575408f`；
  - `aapt dump badging` → `com.zx.guimian versionCode='8' versionName='3.0.2'`；`apksigner verify` 证书 SHA-256 `a1996fca…256a`（与 v3.0.1 release 同一把 key）；
  - `assets/public/app.js` 与 HEAD 字节一致；APK 内 `assets/capacitor.plugins.json` 含 filesystem / local-notifications / share 三个插件；`index.html` 含 `backupTextSheet` / `btnSnapshotNow`。
- **未测**：真机上的系统分享面板、缓存目录写入、文件管理器保存（无连接设备，插件按官方 v6 API 调用，仅桩验证）；其它功能未做真机回归。

## 升级说明

- 新包签名是 v3.0.1 起的新 key（`A1:99:6F…`），与手机上 v1.0–v3.0.0 的旧 debug key（`08:2A:44:29…`）不同，**不能直接覆盖安装**。旧版导出在 WebView 下也不可用，想保住旧数据需要：
  - 提供旧构建环境的 `debug.keystore`（storePass `android`，alias `androiddebugkey`）→ 重签后直接覆盖；或
  - 连接 adb 用 `adb shell pm uninstall -k com.zx.guimian` 保留数据目录后再装新包。
- 装上 v3.0.2 之后：每天首次打开会自动在本机留一份备份，清空/导入/恢复前也会自动留底；换机前用「导出备份」→ 系统分享保存 JSON，恢复时用「导入备份」或「粘贴文本导入」。
