<div align="center">

# 归眠 · Guimian

**把 CBT-I 睡眠教练装进手机，数据只存本机**

![Capacitor](https://img.shields.io/badge/Capacitor-6-1199EE?logo=capacitor&logoColor=white) ![PWA](https://img.shields.io/badge/PWA-Offline-5A0FC8?logo=pwa&logoColor=white) ![Vanilla JS](https://img.shields.io/badge/Vanilla-JS-F7DF1E?logo=javascript&logoColor=black) ![IndexedDB](https://img.shields.io/badge/IndexedDB-Dexie-2A9D8F) ![Android](https://img.shields.io/badge/Android-SDK%2034-3DDC84?logo=android&logoColor=white)

睡眠日记 · 睡眠效率算法 · 窗口滴定 · AI 流式教练 · 离线可用

[功能](#功能) · [目录结构](#目录结构) · [核心技术](#核心技术) · [快速开始](#快速开始) · [数据模型](#数据模型) · [算法](#算法) · [AI 教练](#ai-教练) · [已知缺口](#已知缺口) · [变更记录](#变更记录)

</div>

---

一款失眠认知行为治疗（CBT-I）的**本地优先**实现。前端是无框架、无构建步骤的 PWA，数据全部存在手机 IndexedDB 里；AI 请求从手机直连服务商，不经过任何中间服务器。

> **不替代医生。** 营养 / 睡眠类应用不能取代医疗诊断。出现持续三个月以上失眠、白天功能严重受损，或睡眠呼吸暂停、不宁腿、情绪危机等红旗症状，请去看睡眠专科。

## 功能

- **睡眠日记**：每晚一条记录 —— 关灯与起床时间、入睡潜伏期、夜间清醒时长、午睡、情绪、咖啡 / 酒精、备注；支持增删改，一晚一条（日期为主键）。日记页提供**月历 / 列表双模式**：月历有记录的日期打 SE 色点，任意日期可点开补记或修改，历史能翻到最早一条。
- **今晚建议**：按固定起床时间倒推今晚的建议上床时间；滴定建议未采纳时在首页直接给出「采纳」按钮。
- **范围统计**：7 / 14 / 30 / 90 天 / 全部，分段控件切换，今晚页与趋势页同步；输出平均 SE、在床、实睡、入睡、夜醒、连续记录、历史最佳。
- **趋势图表**：手写 SVG —— SE 平滑曲线（含 80–85% 目标带、入场描绘动画）与在床 / 实睡柱状图，随范围切换重建。
- **窗口滴定**：规则引擎按样本门槛与平均 SE 给出 ±15 分钟建议，采纳后 7 天锁定；**可请求 LLM 评审**，但 LLM 输出必须过代码护栏（delta 只能 −15/0/+15、窗口钳制 300–600、锁定期与样本不足强制 hold、与规则反向时二次确认）。采纳/拒绝都写决策日志（`kv.titrationLog`，上限 100 条）。
- **AI 教练**：OpenAI 兼容接口 SSE 流式对话，每次请求自动拼入真实数据摘要；内置 DeepSeek / 阿里百炼 / OpenAI 预设，也可自定义。
- **ISI 量表**：7 题、0–28 分，首次做基线、之后每 14 天到期；趋势页折线 + 四档色带 + 与基线差值解读。
- **红旗筛查 + ESS**：9 题是/否，分级 pass/caution/high 决定窗口下限（300/330/360）；高危横幅常驻、危机提示 12356；ESS 8 场景自评，>10 提示白天嗜睡与驾驶风险。
- **行为模块（全离线）**：刺激控制清单与执行率、想法记录（情境/想法/证据/平衡说法）、呼吸与渐进式肌肉放松、睡眠卫生周自查。
- **依从性**：处方上床 vs 实际关灯偏差、准时率、起床准时率、连续记录，直接由日记推算。
- **关联观察**：咖啡因/酒精/午睡分组均值对比（每组 ≥5 晚才显示，非因果表述）。
- **本地提醒**：晨间日记 / 睡前 / 双周评估 / 每周回顾，安卓 App 内申请通知权限，未授权精确闹钟时降级为非精确调度。
- **数据管理**：JSON 导入导出（v1.2 / v2.0 / v2.0.1 / v3 兼容）、一键清空。
- **离线可用**：Service Worker 预缓存全部静态资源，断网可打开、可记录；导航网络优先，静态资源缓存优先后台刷新。

## 目录结构

```
sleepsmith/
├── dist/                      前端（无需构建，直接可跑）
│   ├── index.html             四个页面 + 两个底部弹层，语义化标签，无框架
│   ├── style.css              M3 令牌体系：种子色 #5FA88F 生成 primary/secondary/tertiary，
│   │                          深色 / 浅色 / 纯黑三套，层级靠 surface-container 色阶
│   ├── app.js                 全部逻辑：数据库 / 算法 / 渲染 / AI 流式 / 导入导出
│   ├── vendor/dexie.min.js    IndexedDB 封装（本地内置，不依赖 CDN）
│   ├── manifest.webmanifest   PWA 清单
│   └── icon-192.png / icon-512.png
├── android/                   Capacitor 生成的原生壳工程（appId com.zx.guimian）
│   ├── app/src/main/          MainActivity、AndroidManifest、res 资源
│   ├── gradle/wrapper/        Gradle wrapper
│   └── build.gradle / settings.gradle / variables.gradle / gradle.properties
├── capacitor.config.json      APK 壳配置
├── package.json / package-lock.json
├── .gitignore
└── README.md
```

## 核心技术

| 技术 | 体现 |
|---|---|
| 无框架前端 | 语义化 HTML + 原生 CSS 变量 + 754 行 vanilla JS，无构建步骤，`dist/` 直接可跑 |
| 本地优先存储 | Dexie 封装 IndexedDB，库名 `guimian`，仅 `entries` / `kv` 两张表 |
| 数据可视化 | 手写 SVG（`svgEl` / `drawSE` / `drawTIB`），不引入图表库 |
| 流式 AI | OpenAI 兼容 `/chat/completions`，SSE 按 `\n\n` 切事件、取 `data:` 行、`[DONE]` 收尾 |
| 跨端壳 | Capacitor 6 + Android Gradle 工程，compileSdk 34 |
| 离线能力 | Service Worker 预缓存 9 个静态文件 + 本地内置 `dexie.min.js`，无 CDN 依赖 |
| 安全模型 | 导入字段白名单 + 事务回滚 + 版本协商；列表渲染全 `textContent`；CSP `script-src 'self'`；Key 以 AES-GCM 封存 |

## 快速开始

### 浏览器预览

```bash
cd dist && python3 -m http.server 8123
```

### 打 APK

```bash
npm i
npx cap add android        # 仅首次
npx cap copy android
cd android && ./gradlew assembleDebug
# 产物 android/app/build/outputs/apk/debug/app-debug.apk
```

需要 JDK 21、Android SDK（compileSdk 34）。小内存机器给 `gradle.properties` 加
`org.gradle.jvmargs=-Xmx640m`、`org.gradle.daemon=false`。

## 使用说明

1. 首次打开先进入**设置**：填写固定起床时间与初始睡眠窗口，选择 AI 服务商并填入 API Key。
2. 每晚在**今晚**页记录当晚数据；**日记**页可补录、修改、删除任意一天。
3. 攒够 5 天以上记录后，**趋势**页会给出滴定建议 —— 采纳后窗口立即调整，7 天内不再给新建议。
4. **教练**页可与 AI 对话，AI 会读取你的窗口、7 天 SE、近五晚数据与备注。

## 数据模型

Dexie / IndexedDB，库名 `guimian`：

```js
entries: 'date'   // 一晚一条，date 为主键 YYYY-MM-DD
  { date, lightsOut, wake, sol, waso, awake, nap, mood, sub, note, updatedAt }

kv: 'k'           // 键值表
  settings -> { wake, windowMin, provider, base, model, key, lastAdopt }
  chat     -> [{ role, content }, ...]   // 最近 40 条
```

`sol` 入睡潜伏期（分）、`waso` 夜间清醒总时长（分）、`nap` 午睡（分）、
`sub` 咖啡 / 酒精（0 无 / 1 咖啡 / 2 酒）。

## 算法

`app.js` 中的 `analyze` / `statsFor` / `sampleGate` / `titration` / `guardAI`：

```
TIB 在床时间 = 起床 − 关灯（跨零点自动 +1440）
TST 总睡眠   = TIB − sol − waso
SE  效率     = TST ÷ TIB × 100
```

滴定每周一次，只调上床时间，起床时间固定：

| 平均 SE | 动作 |
|---|---|
| ≥ 85% | 窗口 +15 分钟 |
| 80–85% | 维持 |
| < 80% | 窗口 −15 分钟 |
| 下限 | 300 分钟（5 小时），到顶提示就医 |

**样本门槛（v2 起双条件）**：7 天内 ≥5 晚，或 14 天内 ≥7 晚，满足其一即可评估；
都不满足时直接告诉用户还差几晚、按当前速度大概哪天能评估。

采纳后写 `settings.lastAdopt = 今天`，7 天内不再给新建议 —— CBT-I 按周调整，天天调等于没调。

**AI 评审的护栏**（`guardAI`，代码先于 UI）：`deltaMin` 只接受 −15/0/+15；`action` 与 `deltaMin`
不一致时以 `action` 为准并标记；锁定期、样本不足强制 hold；窗口钳制 [300,600]；与规则方向
相反时在界面上显式提示并要求二次确认。解析失败 / 超时 / 非 2xx → 静默降级为纯规则，
标注「AI 评审不可用」，不白屏、不报错弹窗。

## AI 教练

OpenAI 兼容 `/chat/completions`，SSE 流式解析。每次请求把 `dataBrief()` 生成的真实数据摘要拼进 system prompt：窗口、7 天 SE、平均在床 / 实睡、平均入睡、近五晚 SE 与备注。

system prompt 里写死了三条硬边界：不做诊断、不给药物剂量、出现睡眠呼吸暂停 / 不宁腿 / 情绪危机等红旗立即建议就医。

预设 DeepSeek / 阿里百炼 / OpenAI，也可自定义 base 与 model。自定义地址**必须是 https**，否则拒绝保存。

**Key 只存本机**：以 AES-GCM 加密后写入 IndexedDB，密钥是 WebCrypto 生成的不可导出 `CryptoKey`，同样存本地。这挡得住「翻库 / 磁盘镜像」，挡不住同源恶意脚本——安全边界等于「本机可信」。设置里可一键清除。

请求带 60 秒超时（`AbortController`），离线时直接提示不发请求。数据摘要放在独立 user 消息里并声明为不可信输入，备注进 prompt 前截断 120 字，降低提示注入面。

## 设计系统（v2）

| 维度 | 取值 |
|---|---|
| 种子色 | `#5FA88F`（鼠尾草青）→ M3 色调板，暖金降为 tertiary 点缀 |
| 主题 | 深色 / 浅色 / 跟随系统，外加「纯黑」开关（OLED 省电，仅深色生效） |
| 形状 | 8 / 12 / 16 / 20 / 28 / 999，卡片 28、按钮全胶囊、弹层顶部 28 |
| 间距 | 4dp 网格，页面边距 20、卡片内边距 20、卡片间距 12 |
| 层级 | surface-container 色阶，不靠投影；纯黑下补 1px 发丝描边 |
| 动效 | 强调 `cubic-bezier(.2,0,0,1)`；状态 150ms、视图 300ms、弹层 350ms、图表 600ms |
| Dock | 悬浮玻璃岛，`backdrop-filter: blur(24px) saturate(180%)`，弹簧滑块，不支持时退回 92% 不透明 |

无障碍：所有颜色来自令牌（on- 配对天然达标）；dock 每项 ≥56×56、`aria-current`、
`:focus-visible` 焦点环；`prefers-reduced-motion` 全局降级。

## 权限与隐私

申请的系统权限只有 5 个，全部与「提醒」直接相关：

| 权限 | 用途 |
|---|---|
| `INTERNET` | 直连你自己配置的 AI 服务商 |
| `POST_NOTIFICATIONS` | 本地提醒（Android 13+ 运行时申请） |
| `SCHEDULE_EXACT_ALARM` | 提醒准时；未授权时自动降级为非精确调度 |
| `RECEIVE_BOOT_COMPLETED` | 重启后恢复已排提醒 |
| `VIBRATE` | 呼吸练习结束提示 |

**不申请**：定位、通讯录、短信、通话记录、相册、麦克风、摄像头、无障碍、悬浮窗。

`allowBackup=false` + `dataExtractionRules` 排除全部域：系统备份与换机迁移都不会带走应用数据，
换机请用应用内「导出备份 / 导入备份」。

## 测试

```bash
npm test        # node --test tests/core.test.js + tests/v301-*.test.js，39 条用例覆盖滴定/护栏/门槛/量表/依从性/提醒 ID/导入重算
```

## 已知缺口

- 无手环 / 穿戴设备自动同步，全部数据需手动录入。
- 无本地通知，不会主动提醒记录或上床时间。
- 无周报 PDF 导出，导出仅支持 JSON。
- 无多设备同步，数据无法在设备间迁移（只能靠导入导出）。
- 无 Capacitor 本地通知插件，返回键与提醒均未接。
- 未做端到端自动化测试，算法与渲染逻辑靠 `window.__guimian` 调试口 + 浏览器内用例人工验证。

## 变更记录

1. 初始化仓库：前端 `dist/` + Capacitor Android 壳工程入库，新增 `.gitignore` 排除 Gradle 构建产物、APK 与密钥文件。
2. README 按仓库统一格式重写，补充核心技术表、使用说明与已知缺口。
3. **v1.1 硬化**：新增 `sw.js`（真离线）；导入白名单 + `db.transaction` 回滚 + 版本协商 + 10 MB 上限；日记列表改 `createElement`/`textContent` 并加 CSP；Key 改 AES-GCM 封存；修复倒计时未归一、`slice(-7)` 非日历 7 天、滴定无上限、`[hidden]` 被 `display` 覆盖等缺陷。
4. **v2.0**：M3 材质重做（三主题 + 纯黑 + 玻璃 dock）；日记改月历/列表双模式并支持任意日期补记；统计范围 7/14/30/90/全部；样本门槛改双条件；滴定接入 LLM 评审并加代码护栏与决策日志；迁移前自动快照 `kv.backup-pre-v2` 并校验条数；导入兼容 v1.2 备份；SW 升 `guimian-v3.3`，versionName 2.0.0 / versionCode 4。详见 `docs/release-v2.0.md`。
5. **v3.0**：ISI 量表、红旗筛查（分级决定窗口下限）、ESS、四个行为模块、依从性与关联观察、本地提醒（POST_NOTIFICATIONS / SCHEDULE_EXACT_ALARM）、`allowBackup=false`；纯逻辑抽到 `dist/core.js` 并加 `node:test` 26 条用例。详见 `docs/release-v3.0.md`。
6. **v1.2 图标**：新增 `tools/final_icon.py`，月牙 + 上下两条「睡眠窗口」线；Android 自适应图标（前景层 66% 安全区）+ 5 档 mipmap + 48/72px 光学补偿版；PWA 补 `icon-maskable-512`，manifest 加 `id`、`description`、`shortcuts`。
7. **v3.0.1**：3 个 P1 + 8 个 P2 修复 —— 提醒 ID 分段（1100/1200/1300/1400）不再互相覆盖；ISI 延后改为推后 3 天、满两次后卡片常驻；滴定/护栏统一「delta === next − cur、|delta| ≤ 15」，cur 低于筛查下限时先向下限靠拢；boot 不再申请通知权限；补提醒重排触发点；导入重算筛查与量表总分；AI payload 带 ISI/依从性/筛查；呼吸按 4-4-6 相位计时、PMR 每步 30 秒自动计时；设置页显示精确闹钟状态。`npm test` 39 条用例。详见 `docs/release-v3.0.1.md`。
8. **v3.0.2**：数据备份重做 —— Android App 内导出改走 `@capacitor/filesystem`（写缓存）+ `@capacitor/share`（系统分享面板），浏览器保持 JSON 下载；新增「本机备份」（`kv.snapshots` 最多 5 份，每日首次打开自动、导入/清空/恢复前自动留底，可恢复/删除）；新增「粘贴文本导入」与备份文本复制兜底；导入三入口共用 `validateBackup` / `applyImport`。详见 `docs/release-v3.0.2.md`。
