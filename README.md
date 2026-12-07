# 归眠 · CBT-I 睡眠教练

失眠认知行为治疗的本地优先实现。数据只存手机，AI 请求从手机直连服务商。

## 目录

```
dist/                      前端（无需构建，直接可跑）
  index.html               四个页面 + 两个底部弹层，语义化标签，无框架
  style.css                设计变量与玻璃材质：近黑底 #0a0c11、暖金 #d8a657、鼠尾草绿 #8fb9a8
  app.js                   全部逻辑：数据库 / 算法 / 渲染 / AI 流式 / 导入导出
  vendor/dexie.min.js      IndexedDB 封装（本地内置，不依赖 CDN）
  manifest.webmanifest     PWA 清单
  icon-*.png               图标
capacitor.config.json      APK 壳配置（appId com.zx.guimian）
package.json
```

## 运行

```bash
# 浏览器预览（无构建步骤）
cd dist && python3 -m http.server 8123

# 打 APK
npm i
npx cap add android        # 仅首次
npx cap copy android
cd android && ./gradlew assembleDebug
# 产物 android/app/build/outputs/apk/debug/app-debug.apk
```

需要 JDK 21、Android SDK（compileSdk 34）。小内存机器给 `gradle.properties` 加
`org.gradle.jvmargs=-Xmx640m`、`org.gradle.daemon=false`。

## 数据模型（Dexie / IndexedDB，库名 `guimian`）

```js
entries: 'date'   // 一晚一条，date 为主键 YYYY-MM-DD
  { date, lightsOut, wake, sol, waso, awake, nap, mood, sub, note, updatedAt }

kv: 'k'           // 键值表
  settings -> { wake, windowMin, provider, base, model, key, lastAdopt }
  chat     -> [{ role, content }, ...]   // 最近 40 条
```

`sol` 入睡潜伏期（分）、`waso` 夜间清醒总时长（分）、`nap` 午睡（分）、
`sub` 咖啡/酒精（0 无 / 1 咖啡 / 2 酒）。

## 算法（app.js · analyze / window7 / titration）

```
TIB 在床时间 = 起床 − 关灯（跨零点自动 +1440）
TST 总睡眠   = TIB − sol − waso
SE  效率     = TST ÷ TIB × 100
```

滴定（每周一次，只调上床时间，起床固定）：

| 7 天平均 SE | 动作 |
|---|---|
| ≥ 85% | 窗口 +15 分钟 |
| 80–85% | 维持 |
| < 80% | 窗口 −15 分钟 |
| 下限 | 300 分钟（5 小时），到顶提示就医 |

采纳后写 `settings.lastAdopt = 今天`，7 天内不再给新建议 —— CBT-I 按周调整，
天天调等于没调。设置里可「重置滴定节奏」。

## AI 教练

OpenAI 兼容 `/chat/completions`，SSE 流式解析（按 `\n\n` 切事件，取 `data:` 行，
`[DONE]` 结束）。每次请求把 `dataBrief()` 生成的真实数据摘要拼进 system prompt：
窗口、7 天 SE、平均在床/实睡、平均入睡、近五晚 SE 与备注。

system prompt 里写死了三条硬边界：不做诊断、不给药物剂量、出现睡眠呼吸暂停/
不宁腿/情绪危机等红旗立即建议就医。

预设：DeepSeek / 阿里百炼 / OpenAI，也可自定义 base 与 model。
Key 只存本机 IndexedDB，不上传任何服务器。

## 已实现 / 未实现

- 有：日记增删改、7 天统计、SE 折线、在床实睡柱状、滴定与采纳、AI 流式对话、
  JSON 导入导出、清空、PWA 离线、APK 壳
- 无：手环自动同步、本地通知、周报 PDF、多设备同步

## 注意

营养/睡眠类应用不替代医生。出现持续三个月以上失眠、白天功能严重受损、
或提示性红旗症状，去看睡眠专科。