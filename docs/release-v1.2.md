# 归眠 v1.2

> 真离线 · 安全硬化 · 新图标

## 这次改了什么

### 离线（原来是假离线）

PWA 之前只有 manifest，能装但不能断网用——白屏。现在补了 `dist/sw.js`：

- 安装时预缓存 9 个静态文件
- 导航请求网络优先，断网回退缓存（保证拿到最新 index.html）
- 静态资源缓存优先、后台刷新
- `/chat/completions` 完全不接管
- 缓存版本 `guimian-v2`，改版本号即清旧缓存

### 安全

| 面 | 处理 |
|---|---|
| 导入 | 字段白名单 + 日期时间真实校验（`2026-13-40`、`2026-02-30` 都拒）+ 数值 clamp + 备注截断 500 字 + 10 MB 上限 + `db.transaction` 回滚 + 版本协商 |
| 渲染 | 日记列表改 `createElement` + `textContent`，用户字段不进 `innerHTML` |
| CSP | `default-src 'self'; script-src 'self'` |
| API Key | AES-GCM 封存，密钥为不可导出的 CryptoKey，同存本地 |
| 传输 | 自定义 base 强制 https；60 秒 `AbortController` 超时；离线短路 |
| 提示注入 | 数据摘要置于独立消息并声明不可信；备注进 prompt 前截断 120 字 |

### 算法修正

- **倒计时**：`bed = wake − window` 为负时只做了显示归一，差值仍用未归一值算。实测 `wake=05:00` 会显示「已过 220 分钟」。现在先归一再取圆环最短距离。
- **近 7 天**：原来是 `slice(-7)`（最近 7 条），断档三周仍拿旧数据算。现在按日历日过滤。
- **滴定**：只有下限没有上限，SE 一直高会一路放宽。补 600 分钟上限，到界改文案。
- **样本门槛**：不足 7 晚不给建议，改为明确文案而不是静默不动。
- **`[hidden]` 失效**：`.btn{display:inline-flex}` 覆盖了 `[hidden]` 的默认 `display:none`，导致「样本不足时隐藏采纳按钮」永远藏不住。加全局 `[hidden]{display:none!important}`。

### 图标

- 新增 `tools/final_icon.py`：金色月牙 + 上下两条鼠尾草绿「睡眠窗口」线
- Android 自适应图标：前景层按 66% 安全区，背景 `#0A0C11`
- 5 档 mipmap（48/72/96/144/192）+ 48/72px 单独做光学补偿版（线加粗、月牙略大）
- PWA 补 `icon-maskable-512`，manifest 加 `id`、`description`、`shortcuts`（长按「记录昨晚」直达）

### 无障碍

日记条目 `div` → `button`（可 Tab 聚焦）；弹层 `role=dialog` + `aria-modal` + Esc 关闭 + Tab 循环 + 关闭归还焦点；toast `role=status aria-live=polite`；去掉 `maximum-scale=1`；小字色 `#767469 → #8a887d`。

## 安装

**Android**：下载 `guimian-v1.2.apk`（4.1 MB，`com.zx.guimian`，targetSdk 34），允许「未知来源」安装。覆盖安装，数据不动。

**浏览器**：https://hub.chenzhixing.cc.cd/guimian/ ，加到主屏幕即可离线使用。

## 校验

```
APK     sha256 06c1eae2f66352981709e437e7319179…
包名    com.zx.guimian     versionCode 3 / versionName 1.2
图标    APK 内 ic_launcher.png 与源文件逐像素一致
离线    CDP 断网后重载，四页正常渲染
XSS     注入 <img onerror> 不执行，DOM 无 img 节点
导入    5 条混合样本 → 2 条入库、3 条跳过
滴定    595→600 封顶 / n=6 不动 / 302→300 触底
Key     库内为 v1: 密文，密钥 extractable=false，解密回原文
```

## 已知缺口

- 无手环自动同步，全部手动录入
- 无 Capacitor 本地通知插件，返回键与提醒未接
- 无周报 PDF、无多设备同步
- 无端到端自动化测试（靠 `window.__guimian` 调试口 + 浏览器内用例验证）

---

**不替代医生。** 出现持续三个月以上失眠、白天功能严重受损，或睡眠呼吸暂停、不宁腿、情绪危机等红旗症状，请就诊睡眠专科。