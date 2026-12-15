# 归眠 v3.0 发布说明

日期：2026-12-15　版本：`versionName 3.0.0` / `versionCode 6` / SW 缓存 `guimian-v3.5` / `DATA_VERSION 3`

这一版把归眠从「睡眠限制记录工具」补成一套完整的自助 CBT-I：疗效量表、红旗筛查、
四个行为模块、依从性与关联观察，再加上工程地基（core.js + node:test）。

---

## 0.5 上一轮遗留修复

| 问题 | 改法 |
|---|---|
| 月历「查看这一晚」点了没反应 | 内联 `onclick` 在 CSP `script-src 'self'` 下被拦，改成 `data-open-date` + `addEventListener`；全仓已无内联事件处理器 |
| 最近导出重启后丢失 | 写入 `kv.lastBackupAt`，启动时读回 |
| 重启后不记得当前会话 | 会话 id 存 `settings.chatSessionId`，启动恢复；会话被删则回退最近更新 |

---

## 1. ISI 失眠严重程度量表

- 7 题 × 0–4 分，回忆期近两周；总分 0–28，分级 0–7 / 8–14 / 15–21 / 22–28。
- 数据：`kv.isi` = `[{ date, items:[7], total }]`，上限 100 条。
- 节奏：没做过 → 立即提示基线；之后每 14 天到期，今晚页出卡片；可延后 3 天，最多两次。
- 作答：底部弹层整表，顶部进度条，未答完不能提交。
- 提交后：总分 + 分级 + 与基线差值的解读（<8 缓解 / 降 ≥6 显著改善 / 升 ≥6 明显变差）。
- 趋势页：折线 + 四档背景色带 + 最近一次分数与日期 + 较基线变化。
- 联动：`dataBrief()` 与 AI 评审 payload 带上 ISI；≥22 时提示就医。

## 2. 红旗筛查 + ESS

- 9 题是/否，首次进入 v3 自动弹出，可跳过（设置页留「未完成筛查」标记）。
- 分级写死在 `core.screeningLevel()`：
  - `q9=true` → 危机卡片 + 全国心理援助热线 12356（不阻断）
  - `q1/q3/q4/q5/q6` 任一 → high：今晚页常驻横幅、窗口下限抬到 **360**
  - `q2/q7/q8` 任一 → caution：下限 **330** + 对应建议
  - 全否 → pass，下限 300
- 下限通过 `floorMin()` 同时进规则引擎 `titration()` 与 `guardAI()`，两侧一致。
- ESS：8 个场景 × 0–3，`kv.ess`；>10 白天过度嗜睡、>16 重度，与筛查第 6 题同等提示。

## 3. 四个行为模块（全部离线）

1. **刺激控制**：今晚页模块入口 → 5 条清单；日记新增 `gotUp` 字段（昨晚清醒超 20 分钟是否起身），
   趋势页/模块卡显示近 14 天执行率。
2. **想法记录**：情境 / 自动想法 / 证据 / 平衡想法 + 情绪强度前后；`kv.thoughts` 上限 200，可删。
3. **放松训练**：呼吸（4-4-6，圆圈缩放 + 3/5/10 分钟 + 震动提示）、渐进式肌肉放松（8 个肌群逐步）。
4. **睡眠卫生周自查**：7 项 × 按周记录到 `kv.hygiene`，不打分。

## 4. 依从性

`core.adherence()` 用已有日记算：处方上床 = 起床 − 窗口，逐晚偏差（跨午夜归一到 ±720 分钟）、
准时率、起床准时率、连续记录天数。趋势页卡片展示；准时率 <50% 时文案改为「先稳执行」，
不改 delta 逻辑。AI payload 也带依从性摘要。

## 5. 关联观察

咖啡因/酒精/午睡三组，每组两组各 ≥5 晚才展示均值差，样本不足显示「再记 N 天就能比较」。
文案是非因果表述。

## 6. 提醒（安卓 App 内）

- 插件 `@capacitor/local-notifications@6`；浏览器/PWA 无插件时整块隐藏。
- 四种提醒：晨间日记（起床 +30 分）、睡前（上床 −30 分）、ISI 到期（次日 10 点）、每周回顾（周日 20 点）。
- 授权：只在首次开启提醒时 `checkPermissions → requestPermissions`；被拒则开关回弹 + 提示。
- 精确闹钟：`SCHEDULE_EXACT_ALARM` 已声明；未授权时用 `allowWhileIdle` 非精确调度，不失效。
- 幂等：启动时先 `getPending()` 全部取消，再排未来 7 天，ID 固定 1000–1099。
- 点击路由：`localNotificationActionPerformed` → record / isi / trend / tonight。

## 7. 数据与导出

- `DATA_VERSION` 升 3；导出新增 `isi / ess / screening / thoughts / hygiene` 与 settings 新字段。
- 导入逐条校验：ISI 必须 7 项 0–4、ESS 必须 8 项 0–3、screening.level 枚举、thoughts 字段类型；
  非法条目丢弃并计数，不让整个导入失败。条目本体非法仍走事务回滚。
- 迁移：`backup-pre-v3` 快照（含 entries + 全部 kv），建快照当场校验 + `verified`，之后只查「变少」。

## 8. 测试

- 纯逻辑抽到 `dist/core.js`（`window.GuimianCore` / `module.exports`），app.js 只留包装。
- `tests/core.test.js` 用 `node:test`，26 条用例：滴定三档与钳制、采纳锁、双条件门槛、
  guardAI 的 action/delta 冲突与强制 hold、筛查分级与 floor、ISI/ESS 边界、跨午夜时间、依从性符号。
- `npm test` 全绿（26 pass / 0 fail）。

## 9. 平台（**未完成项，如实说明**）

- **Capacitor 仍为 6.2.4，targetSdk 34**，没有升到 7/35。原因：升 7 需要重建原生工程
  （AGP 8.7.2 + Gradle 8.9 + 模板变更），当前环境里重建风险高于收益；本轮先把功能与测试补齐，
  升级单独一轮做。
- 已完成：`allowBackup=false` + `dataExtractionRules` 排除全部域（换机只能靠导出/导入）；
  通知权限只申请 `POST_NOTIFICATIONS / SCHEDULE_EXACT_ALARM / RECEIVE_BOOT_COMPLETED / VIBRATE`，
  没有定位、通讯录、短信、相机、麦克风、无障碍、悬浮窗。
- Android 15 edge-to-edge 未实测（targetSdk 34 下系统不强制）。

## 10. 已知限制

- 通知的精确闹钟分支只在代码里做了降级，未在 Android 14 真机上验「未授权精确闹钟」时的实际漂移。
- 呼吸/PMR 的震动依赖 `navigator.vibrate`，Capacitor WebView 里可能无效（无报错）。
- ISI/ESS 是自评量表，不是诊断；分数只用于追踪趋势与就医提示。
- 升级 Capacitor 7 之前，Play 上架仍需 targetSdk 35——这是下一轮的事。