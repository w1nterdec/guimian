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

- **睡眠日记**：每晚一条记录 —— 关灯与起床时间、入睡潜伏期、夜间清醒时长、午睡、情绪、咖啡 / 酒精、备注；支持增删改，一晚一条（日期为主键）。
- **今晚建议**：按固定起床时间倒推今晚的建议上床时间；滴定建议未采纳时在首页直接给出「采纳」按钮。
- **7 天统计**：平均在床时间、平均实睡时间、平均睡眠效率（SE）、平均入睡潜伏期与夜醒时长。
- **趋势图表**：近 14 晚的 SE 折线与在床 / 实睡柱状图，手写 SVG 绘制，不引入图表库。
- **窗口滴定**：按 7 天平均 SE 给出 ±15 分钟的睡眠窗口建议，采纳后 7 天内锁定不再重复调整；设置里可重置滴定节奏。
- **AI 教练**：OpenAI 兼容接口 SSE 流式对话，每次请求自动拼入真实数据摘要；内置 DeepSeek / 阿里百炼 / OpenAI 预设，也可自定义。
- **数据管理**：JSON 导入导出、一键清空。
- **离线可用**：Service Worker 预缓存全部静态资源，断网可打开、可记录；导航网络优先，静态资源缓存优先后台刷新。

## 目录结构

```
sleepsmith/
├── dist/                      前端（无需构建，直接可跑）
│   ├── index.html             四个页面 + 两个底部弹层，语义化标签，无框架
│   ├── style.css              设计变量与玻璃材质：近黑底 #0a0c11、暖金 #d8a657、鼠尾草绿 #8fb9a8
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

`app.js` 中的 `analyze` / `window7` / `titration`：

```
TIB 在床时间 = 起床 − 关灯（跨零点自动 +1440）
TST 总睡眠   = TIB − sol − waso
SE  效率     = TST ÷ TIB × 100
```

滴定每周一次，只调上床时间，起床时间固定：

| 7 天平均 SE | 动作 |
|---|---|
| ≥ 85% | 窗口 +15 分钟 |
| 80–85% | 维持 |
| < 80% | 窗口 −15 分钟 |
| 下限 | 300 分钟（5 小时），到顶提示就医 |

采纳后写 `settings.lastAdopt = 今天`，7 天内不再给新建议 —— CBT-I 按周调整，
天天调等于没调。记录不足 5 天时不给建议，避免数据太少时误判。

## AI 教练

OpenAI 兼容 `/chat/completions`，SSE 流式解析。每次请求把 `dataBrief()` 生成的真实数据摘要拼进 system prompt：窗口、7 天 SE、平均在床 / 实睡、平均入睡、近五晚 SE 与备注。

system prompt 里写死了三条硬边界：不做诊断、不给药物剂量、出现睡眠呼吸暂停 / 不宁腿 / 情绪危机等红旗立即建议就医。

预设 DeepSeek / 阿里百炼 / OpenAI，也可自定义 base 与 model。自定义地址**必须是 https**，否则拒绝保存。

**Key 只存本机**：以 AES-GCM 加密后写入 IndexedDB，密钥是 WebCrypto 生成的不可导出 `CryptoKey`，同样存本地。这挡得住「翻库 / 磁盘镜像」，挡不住同源恶意脚本——安全边界等于「本机可信」。设置里可一键清除。

请求带 60 秒超时（`AbortController`），离线时直接提示不发请求。数据摘要放在独立 user 消息里并声明为不可信输入，备注进 prompt 前截断 120 字，降低提示注入面。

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
4. **v1.2 图标**：新增 `tools/final_icon.py`，月牙 + 上下两条「睡眠窗口」线；Android 自适应图标（前景层 66% 安全区）+ 5 档 mipmap + 48/72px 光学补偿版；PWA 补 `icon-maskable-512`，manifest 加 `id`、`description`、`shortcuts`。
