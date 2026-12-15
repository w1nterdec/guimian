# 归眠 v3.0.1 发布说明

日期：2026-12-15　版本：`versionName 3.0.1` / `versionCode 7` / `package.json 3.0.1` / SW 缓存 `guimian-v3.7` / `DATA_VERSION 3`

基线：v3.0.0（`105d1d4`）。本轮只修 3 个 P1 + 8 个 P2：不改数据结构、不改设计、不重构；
Capacitor 7 / targetSdk 35 仍留给单独一轮。

---

## 逐项交付（改了哪个文件哪个函数 / 怎么测 / 结果）

### P1-1 提醒 ID 冲突，排程互相覆盖

- **改动**
  - `dist/core.js`：新增 `REMINDER_IDS = { diary: 1100, bedtime: 1200, isi: 1300, weekly: 1400, days: 7 }`、
    `reminderId(kind, dayOffset)`、`reminderIds(days)`（一次 7 天全量排程会用到的 16 个 ID）。
  - `dist/app.js`：`REMINDER_IDS` 改为引用 `C.REMINDER_IDS`；`scheduleReminders()` 四处 `id` 改走
    `C.reminderId('diary'|'bedtime'|'isi'|'weekly')`，不再做 `1001 + d` / `1002 + d` 的算术。
- **测试**：`tests/v301-reminders.test.js`（2 条：分段取值、7 天晨间+睡前 14 个 ID 无重复且与 ISI/每周不相交）。
  jsdom + Capacitor 插件桩：授权后一次排程得到 `1101–1106 / 1201–1206 / 1300` 共 13 条
  （1100、1200 因当天该时刻已过按规则跳过），全部落在各自分段、无重复。
- **测不了**：真机 `getPending()` 实际条数与通知到达（需 Android 真机）。

### P1-2 ISI 延后逻辑反了，延后两次后量表不可达

- **改动**
  - `dist/core.js`：新增 `ISI_DUE_DAYS = 14`、`isiDue(lastDate, snoozeDays, today)`，
    判定 `dayDiff >= 14 + snoozeDays`（延后是推后，不是提前）。
  - `dist/app.js`：`isiDue()` 改调 `C.isiDue(...)`；`renderIsiCard()` 卡片显隐只看 `due`，
    `#btnSnoozeIsi` 在 `isiSnoozeCount >= 2` 时隐藏（卡片常驻）。
- **测试**：`tests/v301-isi.test.js`（第 13/14 天、延后一次第 17 天、两次第 20 天、旧公式提前到期的日子保持 false、
  提交清零后下一周期第 34 天）。
  jsdom 实际渲染：第 14 天卡片显示；第 15 天+延后 1 次隐藏（旧公式会提前弹出）；第 20 天+延后 2 次卡片显示且
  延后按钮隐藏；第 13 天隐藏；从未做过立即显示。提交 ISI 后 `isiSnoozeDays/Count` 归零、卡片隐藏、待办里的 1300 被取消。
- **测不了**：真机通知入口点击后的流程（通知路由未改，仅验证排程）。

### P1-3 筛查抬高下限后，滴定 delta / next / 文案不一致

**不变量（复述）**：永远 `delta === next − cur`；永远 `|delta| ≤ 15`；文案方向与 `delta` 同号，「保持」时 `next === cur`。

**改法**：`cur < floor` 时进入「下限恢复」（优先于 SE 分档），`delta = min(15, floor − cur)`，文案明说
「筛查后你的窗口低于安全下限（X），先调回下限方向，这周不做睡眠限制收紧」，采纳后仍走 7 天锁；
`guardAI` 同状态下把 LLM 的收紧/保持（以及超过靠拢步的放宽）一律改写为靠拢步并在 notes 说明；
capped 文案按实际 `delta` 方向生成。

- **改动**
  - `dist/core.js`：`normFloor()`（缺失/非法 → 300，钳制 `[300, 420]`）；`titration()` 重写步长计算：
    `want`（+15/0/−15）→ `next = clamp(cur + want, minWin, 600)` → `delta = next − cur`；
    `capped` 时按 `delta` 符号生成文案（放宽撞 600 说上限、收紧撞下限才说「不能再缩」）；
    新增 `recovery: 'floor' | 'max'` 标记；`guardAI()` 同一套不变量与下限恢复逻辑。
  - `dist/app.js`：`runAIReview()` 把 `JSON.parse` 的非对象结果归一再传给 `guardAI`。
- **测试**：`tests/v301-titration.test.js`（6 条）：`cur<floor × 三档 SE × 规则/护栏`、锁定期保持、
  capped 文案方向、常规 `cur≥floor` 与 v3.0.0 逐项一致、**2 万轮**随机 `cur/floor/entries/LLM 输出` 模糊测试
  不变量零违反；`tests/v301-import.test.js` 另测脏 floor 钳制。
- **行为边界（如实说明）**：capped 时 `delta` 现在回报实际步长（例：`cur=310, floor=300` 收紧报 `−10`、`next=300`；
  旧版会报 `−15` 但 `next=300`，正是本轮要修的不一致）。未触钳制的常规三档 delta / next / 文案与 v3.0.0 逐字一致
  （由「常规 cur≥floor 三档与 v3.0.0 一致」用例锁定，旧 26 条用例全部原样通过）。

### P2-4 `npm test` 在新版 Node 跑不起来

- **改动**：`package.json` 的 `scripts.test` 改为显式文件列表：
  `node --test tests/core.test.js tests/v301-reminders.test.js tests/v301-isi.test.js tests/v301-titration.test.js tests/v301-import.test.js`。
- **测试**（Node v24.19.0）：
  - `npm test` → **39 pass / 0 fail**（旧 26 + 新 13），Windows cmd 与 git-bash 下均通过。
  - `node --test tests/` 仍复现 `MODULE_NOT_FOUND`（Node 24 的行为，故弃用）。
  - `node --test tests/*.test.js` 在 git-bash / Node 24 下同样 39 pass；但 npm 在 Windows 走 cmd 不展开 glob，
    换机器或低版本 Node 有风险，所以最终选显式文件列表。

### P2-5 开机就申请通知权限

- **改动（`dist/app.js`）**
  - 拆成 `notifPermissionGranted()`（只 `checkPermissions()`）与 `requestNotifPermission()`（check 后未授权才 request）。
  - `scheduleReminders()`：boot / 自动重排只 check；未授权时先清掉旧排程再静默返回（不申请、不 toast）。
  - `renderReminders()`：开关 = 用户选择 ∧ 系统授权；每次进入设置页都用 `checkPermissions()` 校准。
    拨开开关时：已授权直接开；未授权 → 打开 `#notifSheet` 应用内解释 → 用户点「允许并开启」才申请。
    被拒 → 开关回弹、`#notifDenyHint` 提示「系统设置 → 应用 → 归眠 → 通知」手动开启。
  - 顺带修了 v3.0.0 的接线缺口：`renderReminders()` 以前从未被调用（设置页提醒区实际是空的），
    现在 `#btnSettings` 点击时调用。
- **测试**：jsdom + 插件桩：未授权启动 → `requestPermissions` 0 次、pending 0、无 toast；拨开关 → 不申请、先弹解释
  （requests 仍 0）、开关回弹为 false；点允许 → requests=1、开关 true、排程 13 条；拒绝场景 → requests=1、hint 可见、
  开关 false、无排程；已授权启动 → 静默排程、开关显示 `true/true/true/false`（与默认选择一致）；关闭某项不弹解释。
- **测不了**：真机系统权限弹框、被拒后手动授权返回的设置页状态（逻辑上每次进入设置页都会重新 check）。

### P2-6 提醒重排触发点缺失

- **改动（`dist/app.js`）**
  - `saveEntry()` / `deleteEntry()`、`confirmAdopt()`、`persistSettings()`（起床/窗口）、`submitIsi()`、ISI 延后按钮
    都调用 `scheduleReminders()`（幂等全量重排）。
  - `scheduleReminders()` 排晨间提醒时跳过已记录日期：提醒日 D 或 D−1 在 `entries` 里已有记录就不排
    （提醒问的是前一晚，所以两天都看）。
- **测试**：jsdom + 桩：
  - 起床设 23:50 使今天 d=0 的晨间提醒（1100）在待办里 → 保存昨晚日记 → 1100 消失、其余 14 条保留；
  - 采纳规则建议（420 → 435 分钟）→ 1201 标题由「今晚建议 01:00 上床」变「今晚建议 00:45 上床」；
  - 改起床 08:00 → 07:00 → 睡前提醒标题变「今晚建议 00:00 上床」；
  - 提交 ISI 后 1300 取消（见 P1-2 测试）。

### P2-7 guardAI 收到 null 抛错

- **改动**：`dist/core.js` 的 `guardAI()` 入口把非对象 `raw`（null / undefined / 字符串 / 数字 / 数组）归一为 `{}`；
  `dist/app.js` 的 `runAIReview()` 也把 `JSON.parse` 得到的非对象归一为 `{}` 再取字段（否则 `parsed.action` 先抛错）。
- **测试**：`tests/v301-import.test.js` 覆盖 8 种输入，返回 `delta=0, next=cur` 不抛错；模糊测试随机注入
  `null / undefined / 'null' / 42 / 'widen' / []` 零异常。

### P2-8 导入不重算，安全下限可被构造文件绕过

- **改动**
  - `dist/core.js`：新增 `sanScale(arr, len, max)`（items 长度/取值/日期校验，**total 一律由 items 重算**，排序取最近 100）
    与 `sanScreening(raw)`（answers 必须是对象，`q1..q9` 若存在必须是布尔值；`level / floorMin / crisis` 一律由
    `screeningLevel(answers)` 重算，answers 缺失/非法返回 null）；`normFloor()` 钳制 `[300, 420]`。
  - `dist/app.js`：`importData()` 改用 `C.sanScale` / `C.sanScreening`；screening 非法整条丢弃并计数（不覆盖已有筛查）；
    `hygiene` 校验 `weekKey` 为合法日期、`items` 为对象，只收 7 个已知键且值 `Boolean()` 化；`floorMin()` 改走 `C.normFloor`。
  - `submitScreen()` 现在也写入 `crisis` 字段（与导入重算结果同形；旧版忽略该字段，数据结构未新增表/索引）。
- **测试**：`tests/v301-import.test.js`（4 条）：`7×4 分 + total 0 → 28`、`8×3 分 + total 1 → 24`、缺失 total 按 items 算、
  越界/错长/非整数/坏日期/非对象全部丢弃、超过 100 截断并排序；`{answers:{q1:true}, level:'high', floorMin:300}` → 重算为
  `high / 360`，`{q9:true}` → `crisis=true`，`{q2:true}` → `caution / 330`，`{q1:'yes'}` / 缺 answers / 数组 → null。
  jsdom 实跑 `importData()`：恶意样本被纠正为 `high + floorMin 360`、ISI 总分 28、ESS 24、hygiene 字符串转布尔且丢弃未知键；
  第二条 `answers:{q1:'yes'}` 的样本 → 现有筛查保留、ISI 非法条目清空、toast「量表弃用 2 条」。

### P2-9 AI payload 没带 ISI 与依从性

- **改动（`dist/app.js`）**：新增 `evidenceSummary()` —— 最近 ISI 总分/日期/分级/较基线变化、
  近 14 天依从性（准时率、平均偏差分钟、连续记录天数）、筛查等级与当前下限；`dataBrief()` 与 `reviewPayload()` 末尾都追加这 3 行。
- **测试**：jsdom 预置 ISI 基线 21 → 最新 14、筛查 high/360、1 晚日记，实际输出（两者都含）：
  `最近 ISI：2026-12-10 总分 14/28（阈下失眠），较基线 -7 分`
  `近 14 天依从性：准时率 100%，平均偏差 0 分钟，连续记录 1 天（1 晚）`
  `红旗筛查：高风险，当前窗口下限 6h`
  篇幅只增 3 行，仍在原 token 量级内。

### P2-10 呼吸练习计时对不上相位

- **改动（`dist/app.js`）**
  - 呼吸：删除 `setInterval(breathTick, 4000)`，改为 `breathPhase()` + `setTimeout` 链；每相位按 4 / 4 / 6 秒调度，
    末段按剩余总时长截断；`stopBreath()` 用 `clearTimeout` 并置 `running=false`。
  - PMR：新增每步 30 秒自动计时 `pmrSchedule()/pmrTick()/startPmrStep()/stopPmr()/pmrGo()/finishPmr()/togglePmrPause()`；
    `renderPmr()` 刷新 `#pmrTimer` 与 `#btnPmrPause`；「下一步」= 跳过本步剩余时间、「上一步」重开上一步 30 秒；
    关闭弹层 / 切到呼吸 / 点遮罩 / Esc 时 `stopRelaxTimers()` 清理计时器。
  - `dist/index.html`：`#pmrPane` 增加「暂停」按钮 `#btnPmrPause`。
- **测试**（jsdom + 假时钟）：5 分钟练习的延迟序列为 `4000, 4000, 6000` ×20 + 末段 `2000`，合计 **300000 ms**；
  推进 299 s 仍在运行、300 s 变「完成」；PMR 30 秒自动进第 2 步、暂停 5 秒读数不变（「已暂停」）、继续后递减、
  下一步到 3/8、上一步回 2/8、切回呼吸清空计时文本。
- **测不了**：真机震动（`navigator.vibrate` 在 Capacitor WebView 中可能无效，延续 v3.0.0 已知限制）。

### P2-11 精确闹钟状态不可见

- **改动**
  - `dist/app.js`：新增 `renderExactAlarm()` —— `checkExactNotificationSetting()` 成功才显示
    `#exactAlarmBox`（「已开启，提醒按点送达」/「未开启，提醒可能差几分钟」）；未开启时显示 `#btnExactAlarm`，
    点击调 `changeExactNotificationSetting()`，回调返回后重新读取状态；网页/不支持抛错时整块隐藏。
  - `dist/index.html`：设置页提醒区加 `#exactAlarmBox`：说明「开启后提醒更准时，不开也能用、可能差几分钟」+ 跳转按钮。
  - `scheduleReminders()` 不变：仍用 `allowWhileIdle: true` 降级，不因精确闹钟未授权而失效。
- **测试**：jsdom 桩：exact=denied → 框可见、按钮可见、文案「未开启，提醒可能差几分钟」；点击 → `changeExactNotificationSetting`
  调用 1 次、状态变 granted、文案「已开启，提醒按点送达」、按钮隐藏；启动即 granted → 按钮隐藏。
- **测不了**：Android 12+ 真机跳转与未授权时的实际漂移（分钟级偏差）。

---

## 回归底线

1. **单测**：`npm test` → 39 pass / 0 fail（Node v24.19.0）。新增 13 条覆盖 P1-1/2/3（含 2 万轮模糊测试）与 P2-7/8；
   旧 26 条未改动全部通过。`node --test tests/*.test.js` 亦 39 pass；`node --test tests/` 在 Node 24 仍报错（P2-4 根因）。
2. **老数据升级**（jsdom + fake-indexeddb）：写入 v2 形态的库（3 条日记、仅 v2 字段的 settings、旧 `kv.chat`，无迁移快照）后重启 →
   `backup-pre-v2` 快照 3 条且 `verified=true`，`backup-pre-v3` 同；旧 chat 迁成 1 个会话；v3 新字段补默认；页面渲染正常
   （近 14 天 SE 89%、3 天、主题 dark/纯黑保持）。**未改**任何迁移函数。
3. **导出/导入往返 + 恶意样本**：导入路径（含恶意筛查、伪造 total、脏 hygiene）已按 P2-8 实测；导出函数 `exportData()` 本轮未改，
   导出的 `screening` 会多一个 `crisis` 布尔字段，再导入时由 `sanScreening` 重算，往返一致。
4. **API Key**：jsdom 填 `sk-test-…` 保存 → `kv.settings.key` 为 `v1:iv:ct` 密文（不含明文），用 `kv.cryptokey` 手动
   `AES-GCM` 解密可还原；重启后占位符仍为「已加密保存（留空不修改）」、状态「Key 已加密保存在本机」。
5. **离线可用**：`dist/` 全部本地资源，jsdom 直接从磁盘加载启动成功（无任何网络请求）；`sw.js` 缓存升到 `guimian-v3.7`、
   预缓存查询串 `?v=302`。真实 Service Worker 更新与缓存淘汰需浏览器环境手验，未自动化。
6. **三主题无视觉回退**：`dist/style.css` 本轮**零改动**；jsdom 实测主题切换 `data-theme` 在 light/dark 间切换、
   纯黑 `data-pureblack=1` 生效。未做像素级截图比对（无改动即无回退风险，如实说明）。
7. **滴定常规路径与 v3.0.0 一致**：未触钳制的 `cur≥floor` 三档 delta/next/文案由用例逐字锁定；旧 26 条用例全绿。
8. **逐条对应**：见上文 11 项。
9. **测不了的**（明说）：真机通知到达/权限弹框、精确闹钟设置页跳转与漂移、震动、真实 Service Worker 更新、
   Android 构建产物的安装运行（本轮只产出 debug APK，未在真机/模拟器安装）。

---

## 更正 v3.0.0 发布说明（`docs/release-v3.0.md`）与实际不符之处

| v3.0.0 说明里的说法 | v3.0.0 代码实际 | v3.0.1 处理 |
|---|---|---|
| §1「联动：`dataBrief()` 与 AI 评审 payload 带上 ISI」、§4「AI payload 也带依从性摘要」 | 两个函数都没有 ISI / 依从性 / 筛查摘要 | P2-9 已补上，v3.0.1 起才成立 |
| §6「授权：只在首次开启提醒时 check → requestPermissions」 | boot 时 `scheduleReminders()` 就 `requestPermissions()`，被拒每次启动 toast | P2-5 改为 boot 只 check，拨开关才解释并申请 |
| §6「ID 固定 1000–1099」 | 实际 `1001+d / 1002+d` 两组重叠，7 天排程互相覆盖 | P1-1 改为 1100 / 1200 / 1300 / 1400 分段 |
| §8「`npm test` 全绿（26 pass）」 | 在 Node 24 下 `node --test tests/` 报 MODULE_NOT_FOUND | P2-4 改显式文件列表；Node 24 下 39 pass |
| §3「呼吸（4-4-6 …）」 | 固定 4 秒 `setInterval`，呼气被截断，5 分钟约 4 分 17 秒结束 | P2-10 改为逐相位 `setTimeout` 链 |
| §7「导入逐条校验」 | 筛查 `level/floorMin` 与 ISI/ESS `total` 直接信任文件值 | P2-8 导入重算 level / floorMin / crisis / total |

---

## 构建

- 环境：JDK 17（`D:\Program Files\Java\jdk-17`）、Android SDK（`D:\Android\Sdk`，Platform 34 由 Gradle 自动补装）、Gradle 8.2.1（wrapper）。
- 命令：`npx cap sync android` → `cd android && ./gradlew assembleDebug --no-daemon`。
- 结果：`BUILD SUCCESSFUL in 2m 59s`（108 tasks）；产物 `android/app/build/outputs/apk/debug/app-debug.apk`
  （4,273,325 字节，debug 签名）。`aapt2 dump badging` 校验：`package: name='com.zx.guimian' versionCode='7' versionName='3.0.1'`；
  APK 内 `assets/public/index.html` 含 `app.js?v=302` 与「归眠 v3.0.1」，`assets/public/app.js` 含 `reminderId` 调用 4 处。
  副本：`D:\guimian\guimian-v3.0.1-debug.apk`（SHA-256 `6a3ce257f1394c15353e178780cd970d4713ccca2457810ae7515282c80cb064`）。
- 说明：**debug 构建**（`assembleDebug`），不是 release 签名包；未在真机/模拟器安装运行。

## 未完成 / 下一轮

- Capacitor 7 / targetSdk 35 升级（本轮明确不做）。
- 真机验证：通知到达/权限流、精确闹钟跳转与漂移、震动、SW 更新。
- 上一轮用过的 jsdom + fake-indexeddb 集成测试未入库，本轮用临时 harness 复验了主要路径（结果见上），未提交测试脚本。
