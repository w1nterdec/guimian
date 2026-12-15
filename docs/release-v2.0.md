# 归眠 v2.0 发布说明

日期：2026-12-15　版本：`versionName 2.0.0` / `versionCode 4` / SW 缓存 `guimian-v3.1`

这一版只做三件事：**把界面换成 Material 3 材质**、**补上日记与滴定真正缺的功能**、
**保证老用户一条记录都不丢**。没有换技术栈，没有加构建步骤，`dist/` 仍是四个文件直接可跑。

---

## 1. 界面：从「深黑玻璃」到 M3 材质

旧版的漂移光团、颗粒噪点、全屏玻璃卡片全部删除 —— 过时而且费电。

**令牌体系**：种子色 `#5FA88F`（鼠尾草青）生成 primary / secondary / tertiary 三组色调，
暖金降级为 tertiary 点缀（品牌记忆保留，但不再是主色）。颜色全部走 CSS 变量，
组件里不允许出现硬编码十六进制。

| 主题 | 说明 |
|---|---|
| 深色（默认） | 睡眠场景，`surface #0F1512` |
| 浅色 | `surface #F6FAF7`，白天/强光下用 |
| 跟随系统 | 监听 `prefers-color-scheme` |
| 纯黑 | 深色下的附加开关，`surface #000000`，卡片补 1px 发丝描边保层级，OLED 省电 |

**层级**：靠 surface-container 色阶，不靠投影。卡片 `container-low`、卡片内嵌块
`container-high`、弹层 `container-high`。只有 dock 和弹层允许投影。

**形状与间距**：圆角 8/12/16/20/28/999；间距严格 4dp 网格，页面边距 20、卡片内边距 20、
卡片间距 12。

**Dock**：全宽 tabbar 换成居中悬浮玻璃岛（`min(92vw, 420px)`，高 64，距底 14 + 安全区）。
`backdrop-filter: blur(24px) saturate(180%)`，伪元素 + mask 做 1px 渐变描边，
选中项是一块 `secondary-container` 胶囊在图标后滑动（450ms 弹簧缓动），
图标未选中描边、选中填充。不支持 `backdrop-filter` 时退回 92% 不透明 —— 不会糊成一团。

**动效**：状态 150ms、视图切换 300ms（淡入 + 上移 8px）、弹层 350ms、图表 600ms，
强调曲线 `cubic-bezier(.2,0,0,1)`。`prefers-reduced-motion` 全局降到近零。
删掉了旧版「玻璃跟随指针」的 `pointermove` 监听（每帧写 CSS 变量，掉帧且没意义）。

---

## 2. 功能：三个真问题

### 2.1 日记「只保存 6 天」——数据没丢，是视图把历史藏起来了

旧版只渲染 `entries` 全量列表，但统计和滴定只看最近 7 个日历日，漏记一晚就永远差一晚。

现在日记页拆成两种模式：

- **月历**：周一起始的月网格，有记录的日期在数字下方打一个 SE 色点
  （≥85% primary / 80–85% tertiary / <80% error），今天有描边；任意日期可点开补记或修改；
  可无限往前翻月。月度卡片会显示「这个月最后一晚」的摘要。
- **列表**：全量倒序，每条显示时间、入睡、夜醒、SE、实睡。

两模式共用同一个编辑弹层；关灯/起床时间改成 15 分钟步进器，不再暴露浏览器原生 `time` 控件。

### 2.2 统计范围可切换

趋势页顶部 7 / 14 / 30 / 90 / 全部，分段控件带滑动指示器。范围写进
`settings.statsRange`，今晚页的 SE 环形与「近 N 天效率」跟着变。默认 14 天。

### 2.3 滴定：样本门槛 + LLM 评审

**门槛**：原来是「最近 7 个日历日满 7 晚」，漏一天就永远达不到。现在双条件：

```
7 天内 ≥ 5 晚　或　14 天内 ≥ 7 晚   → 可评估
都不满足 → 明确告诉用户还差几晚、按当前速度哪天能评估
```

**LLM 评审**（用户主动点击才发请求）：

- 输入：最近 28 天逐晚数据（日期、上下床、SOL、WASO、TIB、TST、SE、午睡、咖啡因/酒精、备注摘要
  60 字）+ 聚合统计 + 当前窗口 + 锁定状态 + 规则结论。整包控制在 ~2k tokens。
- 输出强制 JSON：`{action, deltaMin, rationale, risks, confidence}`，失败/超时/非 2xx
  一律静默降级为规则建议并标注「AI 评审不可用」。
- **代码护栏 `guardAI()` 在 UI 之前**：`deltaMin` 只认 −15/0/+15；`action` 与 `deltaMin`
  冲突时按 `action` 取并标记；锁定期、样本不足强制 hold；窗口钳制 [300,600]；
  与规则方向相反时界面显式提示，采纳要走二次确认弹层。
- 界面：规则建议与 AI 评审上下并排（手机窄屏左右并排会把理由挤碎），各自显示 delta 与理由，
  AI 卡额外列风险提示与护栏备注。
- **决策日志**：采纳/拒绝都写 `kv.titrationLog`（数组，上限 100 条），趋势页可看最近 12 条。

医疗红线没动：建议永远要用户点「采纳」才生效，LLM 不能直接改 `settings.windowMin`。

---

## 3. 数据：老用户零丢失

数据库**没有升 version**：库名仍是 `guimian`，表仍是 `entries: 'date'` / `kv: 'k'`。
新数据全部塞进 kv（`settings` 新字段、`titrationLog`、`backup-pre-v2`），
所以不存在结构迁移，也就不存在迁移失败。

具体保障：

1. **首次进 v2 自动快照**：检测到有记录且没有 `backup-pre-v2` 时，把全量 entries +
   settings + chat 打包写进 `kv.backup-pre-v2`（带时间戳与条数）。
2. **条数校验**：快照后比对 `entries.count()` 与快照条数，不一致直接抛错并提示导出备份。
3. **settings 合并**：`{ ...DEFAULT_SETTINGS_V2, ...stored }` —— 老字段（wake/windowMin/
   provider/base/model/key/lastAdopt）原样保留，新字段（theme/pureBlack/statsRange）补默认值。
4. **Key 不动**：`cryptokey` 与密文 `v1:iv:ct` 一个字没改，升级后已保存的 Key 直接能解密。
5. **导入兼容**：接受 `version: 1`（v1.2）与 `version: 2` 的备份；条目走原有白名单 +
   `db.transaction` 回滚；settings 里新字段做白名单校验后才写。
6. **数据完整性展示**：设置页「数据」区显示总晚数、最早/最晚日期、最近备份时间。

---

## 4. 验收结果（自测）

**老数据升级**（构造 34 晚 v1.2 格式数据，settings 只有 6 个老字段）：

```
升级前 entries 34 → 升级后 34
settings 合并：theme=system / pureBlack=false / statsRange=14 自动补齐
kv.backup-pre-v2 快照条数 = 34，时间戳已写
计数校验通过，无回滚
```

**导入 v1.2 备份**（3 条 10 月记录）：

```
entries 34 → 37，跳过 0 条
settings.wake 08:00 → 07:30、windowMin 420 → 390 生效
chat 导入 2 条
```

**滴定与护栏**：

| 场景 | 结果 |
|---|---|
| 样本 6 晚（7 天内） | 门槛通过（≥5），规则给出「80–85% 保持」 |
| 采纳后 | `windowMin` 写入、`lastAdopt` 写入、`lockState().left = 7`、日志 +1 |
| 锁定期内再评估 | 返回 `locked: true`，文案「本周已调整 · 先稳住」 |
| LLM 想 +15 而规则是 hold | `guardAI` 保留 +15 但不标 disagree（规则 delta=0），UI 提示锁定期/样本状态 |
| LLM 想 −15 而规则 +15 | `disagree=true`，界面出现二次确认提示 |
| LLM 输出 `deltaMin: 30` | 归一到 0（不在 −15/0/15 集合内） |
| 窗口 595 时 LLM 想 +15 | 钳到 600，标记「已按 5–10 小时钳制」 |

**离线**：SW 升 `guimian-v3.1`，PRECACHE 清单与新文件对齐（9 项），旧缓存自动清理；
断网刷新可打开、可写日记、可看统计，AI 入口给「当前离线」提示。

**无障碍**：dock 每项 56×56、`aria-current="page"`；弹层 `role="dialog"` + `aria-modal` +
Tab 焦点循环 + Esc 关闭；所有按钮 `:focus-visible` 有 2px primary 焦点环；
环形进度补 `aria-label`；`prefers-reduced-motion` 全局降级。

**截图**：360 / 390 / 430 三档宽度 × 深色 / 浅色 / 纯黑，四视图均无横向溢出、
dock 不遮挡内容、指示器滑动正常。

---

## 5. 已知限制

- 无本地通知（Capacitor LocalNotifications 未接），不会主动提醒记录或上床。
- 无手环同步，数据全靠手录。
- LLM 评审的输入里包含备注摘要（每人 60 字），上传前会告诉用户，但无法逐条脱敏 —— 
  如果备注里有敏感内容，用户需要自己先删。
- 决策日志存 kv 单键，上限 100 条，超出丢最旧的。
- 未做端到端自动化测试；验收靠浏览器内 `window.__guimian` 调试口 + 人工用例。