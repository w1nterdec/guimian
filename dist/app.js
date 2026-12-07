/* 归眠 · CBT-I 睡眠教练
   本地优先：Dexie(IndexedDB) 存日记，设置与对话也只在本机。
   AI 直连服务商，不经过任何自建服务器。 */

'use strict';

/* ---------------- 数据库 ---------------- */
const db = new Dexie('guimian');
db.version(1).stores({
  entries: 'date',
  kv: 'k',
});
const DEFAULT_SETTINGS = {
  wake: '08:00',
  windowMin: 420,
  provider: 'deepseek',
  base: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  key: '',
};
const PROVIDERS = {
  deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  bailian: { base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  custom: { base: '', model: '' },
};

let settings = { ...DEFAULT_SETTINGS };
let entries = [];          // 按日期升序
let editingDate = null;    // 正在编辑的日期，null 表示新增
let chatHistory = [];      // [{role, content}]
let streaming = false;
let pendingNext = null;   // 待采纳的建议窗口（分钟）

/* ---------------- 工具 ---------------- */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(t._tid);
  t._tid = setTimeout(() => t.classList.remove('on'), 2200);
}

const pad = (n) => String(n).padStart(2, '0');

function todayISO(offsetDay = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDay);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function hm(str) {
  if (!str || !str.includes(':')) return 0;
  const [h, m] = str.split(':').map(Number);
  return h * 60 + m;
}
const toHM = (min) => `${pad(Math.floor(((min % 1440) + 1440) % 1440 / 60))}:${pad(((min % 60) + 60) % 60)}`;
const fmtDur = (min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? `${h}h${pad(m)}m` : `${h}h`;
};

/* ---------------- 计算 ---------------- */
function analyze(e) {
  const lo = hm(e.lightsOut), wk = hm(e.wake);
  let tib = wk - lo;
  if (tib <= 0) tib += 1440;
  const tst = Math.max(0, tib - (e.sol || 0) - (e.waso || 0));
  return {
    ...e,
    tib,
    tst,
    se: tib > 0 ? (tst / tib) * 100 : 0,
    eff: tib - tst,          // 躺床上没睡着的时间
  };
}

function window7() {
  // 最近 7 条记录（按日期升序取末尾）
  const recent = entries.slice(-7).map(analyze);
  if (!recent.length) return null;
  const avg = (k) => recent.reduce((s, x) => s + x[k], 0) / recent.length;
  return {
    n: recent.length,
    se: avg('se'),
    tib: avg('tib'),
    tst: avg('tst'),
    sol: avg('sol'),
    waso: avg('waso'),
    list: recent,
  };
}

function titration(stat) {
  const cur = settings.windowMin;
  const wake = hm(settings.wake);
  if (settings.lastAdopt) {
    const days = Math.floor((Date.now() - new Date(settings.lastAdopt + 'T00:00:00').getTime()) / 86400000);
    if (days >= 0 && days < 7) {
      const left = 7 - days;
      return {
        delta: 0, next: cur, locked: true,
        text: '本周已调整 · 先稳住',
        sub: `窗口 ${fmtDur(cur)} 保持不动，${left} 天后再评估`,
      };
    }
  }
  if (!stat) {
    return { delta: 0, next: cur, text: '还没有记录，先用 7 小时窗口起步。', sub: '至少攒 7 天数据才开始调整。' };
  }
  if (stat.n < 5) {
    return { delta: 0, next: cur, text: `已记录 ${stat.n} 天，再坚持几天。`, sub: '数据太少时调整会让你更累，先不动。' };
  }
  let delta = 0, text = '', sub = '';
  if (stat.se >= 85) {
    delta = 15;
    text = '高于 85% 目标 · 可以放宽';
    sub = `上床 ${toHM(wake - cur)} → <b style="color:var(--ink)">${toHM(wake - cur - 15)}</b>（窗口 +15 分钟）`;
  } else if (stat.se >= 80) {
    text = '落在 80–85% · 保持不动';
    sub = `窗口维持 ${fmtDur(cur)} 不变，起床仍是 ${settings.wake}`;
  } else {
    delta = -15;
    text = '低于 80% 目标 · 需要收紧';
    sub = `上床 ${toHM(wake - cur)} → <b style="color:var(--ink)">${toHM(wake - cur + 15)}</b>（窗口 −15 分钟，白天更困是正常的）`;
  }
  const next = Math.max(300, cur + delta);
  if (next === cur && delta !== 0) {
    text = '已到 5 小时下限';
    sub = '窗口不能再缩了，这时候该找睡眠专科医生';
  }
  return { delta, next, text, sub };
}

function bedtimeForTonight() {
  const wake = hm(settings.wake);
  return wake - settings.windowMin;
}

/* ---------------- 睡眠卫生 ---------------- */
const TIPS = [
  '床只用来睡觉。躺下 20 分钟还清醒就起身，到暗光下做点无聊的事，有困意再回来——这是刺激控制，比硬躺管用。',
  '固定起床时间比固定上床时间重要得多。周末多睡两小时，等于给自己制造了一次时差。',
  '下午两点以后别再碰咖啡因。它在体内的半衰期约 5 小时，一杯下午茶到半夜还剩四分之一。',
  '酒精让人更快入睡，但会切碎后半夜的深睡。喝完睡得"沉"是错觉，第二天更累。',
  '白天别补长觉。真要睡，控制在 20 分钟以内、下午 3 点前结束。',
  '睡前 1 小时把屏幕调暗、把待办写下来。脑子反复过事，往往是因为怕忘，不是真的睡不着。',
  '卧室温度 18–20℃ 最利于入睡。太暖会推迟核心体温下降，入睡变慢。',
];

/* ---------------- 渲染：今晚 ---------------- */
function renderTonight() {
  const stat = window7();
  const bed = bedtimeForTonight();
  $('#bedTime').innerHTML = `${toHM(bed).slice(0, 2)}<span>:</span>${toHM(bed).slice(3)}`;

  // 倒计时
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let diff = bed - nowMin;
  if (diff < -720) diff += 1440;
  const cd = $('#countdown');
  if (diff > 0) {
    cd.textContent = diff > 60 ? `还有 ${Math.floor(diff / 60)} 小时 ${diff % 60} 分钟` : `还有 ${diff} 分钟`;
    cd.style.color = diff < 60 ? 'var(--gold)' : 'var(--sage)';
  } else {
    const tst = stat ? Math.round(stat.tst) : 0;
    cd.textContent = tst ? `已过 ${Math.abs(diff)} 分钟 · 目标实睡 ${fmtDur(tst)}` : `已过 ${Math.abs(diff)} 分钟`;
    cd.style.color = 'var(--ink-faint)';
  }

  // 窗口条：最后一晚的占用（实睡 / 呆躺 / 未用窗口）
  const bar = $('#windowBar');
  const last = entries.length ? analyze(entries[entries.length - 1]) : null;
  const w = settings.windowMin;
  if (last) {
    const scale = Math.max(last.tib, w);
    const p1 = (last.tst / scale) * 100;
    const p2 = (last.eff / scale) * 100;
    const p3 = Math.max(0, 100 - p1 - p2);
    bar.innerHTML = `<i class="slept" style="width:${p1}%"></i>
                     <i class="awake" style="width:${p2}%"></i>
                     <i class="window" style="width:${p3}%"></i>`;
    $('#lgSleep').textContent = fmtDur(last.tst);
    $('#barLabel').textContent = `最后一晚 ${last.lightsOut}–${last.wake} · 在床 ${fmtDur(last.tib)}`;
  } else {
    bar.innerHTML = `<i class="window" style="width:100%"></i>`;
    $('#lgSleep').textContent = '—';
    $('#barLabel').textContent = '还没有记录';
  }
  $('#lgWindow').textContent = fmtDur(w);

  $('#sSE').textContent = stat ? stat.se.toFixed(0) + '%' : '--';
  $('#sSE').style.color = !stat ? 'var(--ink)' : stat.se >= 85 ? 'var(--ok)' : stat.se >= 80 ? 'var(--warn)' : 'var(--danger)';
  $('#sSOL').textContent = stat ? Math.round(stat.sol) + ' 分' : '--';
  $('#sDays').textContent = entries.length ? entries.length + ' 天' : '--';

  // 今天是否已记录
  const yest = todayISO(-1);
  const today = entries.find((e) => e.date === todayISO())
             || entries.find((e) => e.date === yest);
  $('#todayHint').textContent = today
    ? `${today.lightsOut} 上床 · ${today.wake} 起床，已记录`
    : '昨晚的数据还没填，补上才能算进滴定';
  $('#btnRecord').textContent = today ? '修改昨晚记录' : '记录昨晚';

  // 睡眠卫生提示：按天轮换
  const dayIdx = Math.floor(Date.now() / 86400000) % TIPS.length;
  $('#tipText').textContent = TIPS[dayIdx];

  // 本周动作
  const t = titration(stat);
  pendingNext = t.next;
  const advice = $('#adviceCard');
  if (stat) {
    advice.hidden = false;
    $('#adviceText').innerHTML =
      `<b style="color:var(--gold);font-weight:500;display:block">${t.text}</b>
       <span class="dim" style="font-size:13.5px;display:block;margin-top:6px">${t.sub}</span>`;
    const btn = $('#btnAdoptHome');
    btn.hidden = t.locked || t.next === settings.windowMin;
    btn.textContent = `采纳建议：上床 ${toHM(hm(settings.wake) - t.next)} · 窗口 ${fmtDur(t.next)}`;
  } else {
    advice.hidden = true;
  }
}

/* ---------------- 渲染：日记 ---------------- */
function renderDiary() {
  const list = $('#diaryList');
  const empty = $('#diaryEmpty');
  list.innerHTML = '';
  if (!entries.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  [...entries].reverse().forEach((e) => {
    const a = analyze(e);
    const d = new Date(e.date + 'T00:00:00');
    const label = `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
    const el = document.createElement('div');
    el.className = 'card glass item';
    el.dataset.date = e.date;
    el.innerHTML = `
      <div class="l">
        <b>${label} · ${e.lightsOut}–${e.wake}</b>
        <small>入睡 ${e.sol} 分 · 夜醒 ${e.awake ?? 0} 次${e.waso ? ' · 清醒 ' + e.waso + ' 分' : ''}${e.nap ? ' · 午睡 ' + e.nap + ' 分' : ''}</small>
      </div>
      <div class="r">
        <b style="color:${a.se >= 85 ? 'var(--ok)' : a.se >= 80 ? 'var(--warn)' : 'var(--danger)'}">${a.se.toFixed(0)}%</b>
        <small>实睡 ${fmtDur(a.tst)}</small>
      </div>`;
    el.addEventListener('click', () => openEntry(e.date));
    list.appendChild(el);
  });
}

/* ---------------- 渲染：趋势 ---------------- */
function renderCharts() {
  const data = entries.slice(-14).map(analyze);
  drawSE(data);
  drawTIB(data);

  const stat = window7();
  const t = titration(stat);
  $('#titrText').innerHTML = `<b style="font-weight:500">${t.text}</b>
    <span class="dim" style="display:block;margin-top:6px;font-size:13.5px">${t.sub}</span>`;
  $('#titrWindow').textContent = fmtDur(t.next);
  const tb = $('#btnAdoptTrend');
  tb.hidden = t.locked || t.next === settings.windowMin;
  tb.textContent = `采纳建议：上床 ${toHM(hm(settings.wake) - t.next)} · 窗口 ${fmtDur(t.next)}`;
}

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function drawSE(data) {
  const svg = $('#chartSE');
  svg.innerHTML = '';
  const W = 320, H = 150, PL = 6, PR = 6, PT = 12, PB = 22;
  const iw = W - PL - PR, ih = H - PT - PB;
  [70, 85, 100].forEach((v) => {
    const y = PT + ih - ((v - 70) / 30) * ih;
    svg.appendChild(svgEl('line', { x1: PL, x2: W - PR, y1: y, y2: y, class: v === 85 ? 'target' : 'grid-l' }));
    svg.appendChild(Object.assign(svgEl('text', { x: PL + 1, y: y - 3 }), { textContent: v + '%' }));
  });
  if (!data.length) return;
  const x = (i) => PL + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v) => PT + ih - ((Math.max(70, Math.min(100, v)) - 70) / 30) * ih;
  const pts = data.map((d, i) => `${x(i)},${y(d.se)}`).join(' ');
  svg.appendChild(svgEl('polyline', { points: pts, class: 'ln' }));
  data.forEach((d, i) => {
    svg.appendChild(svgEl('circle', { cx: x(i), cy: y(d.se), r: 2.4, class: 'dot' }));
  });
  // 日期标签：首尾
  const lab = (i, anchor) => {
    const t = svgEl('text', { x: x(i), y: H - 6, 'text-anchor': anchor });
    t.textContent = data[i].date.slice(5).replace('-', '/');
    svg.appendChild(t);
  };
  lab(0, 'start');
  if (data.length > 1) lab(data.length - 1, 'end');
  if (data.length >= 6) lab(Math.floor(data.length / 2), 'middle');
}

function drawTIB(data) {
  const svg = $('#chartTIB');
  svg.innerHTML = '';
  const W = 320, H = 150, PL = 6, PR = 6, PT = 12, PB = 22;
  const iw = W - PL - PR, ih = H - PT - PB;
  if (!data.length) return;
  const maxV = Math.max(...data.map((d) => d.tib), 480) * 1.08;
  const bw = Math.min(16, (iw / data.length) * 0.62);
  data.forEach((d, i) => {
    const cx = PL + ((i + 0.5) / data.length) * iw;
    const hTib = (d.tib / maxV) * ih;
    const hTst = (d.tst / maxV) * ih;
    svg.appendChild(svgEl('rect', { x: cx - bw / 2, y: PT + ih - hTib, width: bw, height: hTib, rx: 3, class: 'bar' }));
    svg.appendChild(svgEl('rect', { x: cx - bw / 2, y: PT + ih - hTst, width: bw, height: hTst, rx: 3, fill: 'rgba(143,185,168,.55)' }));
  });
  const y0 = PT + ih - (480 / maxV) * ih;
  svg.appendChild(svgEl('line', { x1: PL, x2: W - PR, y1: y0, y2: y0, class: 'target' }));
  const t = svgEl('text', { x: PL + 1, y: y0 - 3 });
  t.textContent = '8h';
  svg.appendChild(t);
  const lab = (i, anchor) => {
    const cx = PL + ((i + 0.5) / data.length) * iw;
    const el = svgEl('text', { x: cx, y: H - 6, 'text-anchor': anchor });
    el.textContent = data[i].date.slice(5).replace('-', '/');
    svg.appendChild(el);
  };
  lab(0, 'start');
  if (data.length > 1) lab(data.length - 1, 'end');
}

/* ---------------- 弹层 ---------------- */
function openSheet(sel) {
  const w = $(sel);
  w.classList.add('on');
  document.body.style.overflow = 'hidden';
}
function closeSheet(sel) {
  const w = $(sel);
  w.classList.remove('on');
  document.body.style.overflow = '';
}

function openEntry(date) {
  const iso = date || todayISO();
  editingDate = date || null;
  const e = entries.find((x) => x.date === iso);
  $('#entryTitle').textContent = e ? '修改记录' : date ? '补记' : '记录昨晚';
  $('#fDate').value = iso;
  $('#fLightsOut').value = e?.lightsOut || (e ? '23:30' : defaultLightsOut());
  $('#fWake').value = e?.wake || settings.wake;
  $('#fSOL').value = e?.sol ?? 20;
  $('#fWASO').value = e?.waso ?? 15;
  $('#fAwake').value = e?.awake ?? 1;
  $('#fNap').value = e?.nap ?? 0;
  $('#fNote').value = e?.note || '';
  setSeg('#segMood', e?.mood ?? 7);
  setSeg('#segSub', e?.sub ?? 0);
  $('#btnDeleteEntry').hidden = !e;
  openSheet('#entrySheet');
}

function defaultLightsOut() {
  const bed = bedtimeForTonight();
  return toHM(bed);
}

function setSeg(sel, v) {
  $$(sel + ' button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === Number(v)));
}
function getSeg(sel) {
  const on = $(sel + ' button.on');
  return on ? Number(on.dataset.v) : 0;
}

async function saveEntry() {
  const date = $('#fDate').value || todayISO();
  const rec = {
    date,
    lightsOut: $('#fLightsOut').value || '23:30',
    wake: $('#fWake').value || settings.wake,
    sol: Math.max(0, Number($('#fSOL').value) || 0),
    waso: Math.max(0, Number($('#fWASO').value) || 0),
    awake: Math.max(0, Number($('#fAwake').value) || 0),
    nap: Math.max(0, Number($('#fNap').value) || 0),
    mood: getSeg('#segMood'),
    sub: getSeg('#segSub'),
    note: $('#fNote').value.trim(),
    updatedAt: Date.now(),
  };
  const a = analyze(rec);
  if (a.tib < 120) { toast('在床时间太短，检查一下关灯/起床时间'); return; }
  if (a.tst <= 0) { toast('实睡算出来是 0，入睡用时或夜醒时长填错了吧'); return; }
  await db.entries.put(rec);
  await loadEntries();
  closeSheet('#entrySheet');
  toast('已保存');
  renderAll();
}

async function deleteEntry() {
  const date = $('#fDate').value;
  if (!date) return;
  await db.entries.delete(date);
  await loadEntries();
  closeSheet('#entrySheet');
  toast('已删除');
  renderAll();
}

/* ---------------- 设置 ---------------- */
async function loadSettings() {
  const row = await db.kv.get('settings');
  settings = { ...DEFAULT_SETTINGS, ...(row?.v || {}) };
}
async function saveSettings(opts) {
  settings = { ...settings, ...opts };
  await db.kv.put({ k: 'settings', v: settings });
}

function fillSettingsUI() {
  $('#sWake').value = settings.wake;
  $('#sWindow').value = (settings.windowMin / 60).toFixed(2).replace(/\.?0+$/, '');
  $('#sProvider').value = settings.provider;
  $('#sBase').value = settings.base;
  $('#sModel').value = settings.model;
  $('#sKey').value = settings.key;
}

function applyProviderDefaults() {
  const p = $('#sProvider').value;
  const preset = PROVIDERS[p];
  if (preset && preset.base) {
    $('#sBase').value = preset.base;
    $('#sModel').value = preset.model;
  }
  $('#sBase').readOnly = p !== 'custom';
  $('#sModel').readOnly = p !== 'custom';
}

async function persistSettings() {
  const hours = Number($('#sWindow').value);
  if (!(hours >= 5 && hours <= 10)) { toast('窗口请在 5–10 小时之间'); return; }
  await saveSettings({
    wake: $('#sWake').value || '08:00',
    windowMin: Math.round(hours * 60),
    provider: $('#sProvider').value,
    base: $('#sBase').value.trim(),
    model: $('#sModel').value.trim(),
    key: $('#sKey').value.trim(),
  });
  toast('设置已保存');
  closeSheet('#settingsSheet');
  renderAll();
}

/* ---------------- 教练 ---------------- */
const SYSTEM_PROMPT = `你是 CBT-I（失眠认知行为治疗）教练，用中文简洁回答。

硬性边界：
1. 不做临床诊断，不推荐或调整任何处方药，不提供药物剂量；涉及药物只说"需医生评估"。
2. 出现以下情况立即停止自助流程并建议就医：响亮打鼾伴憋醒/窒息感、白天不可抗拒嗜睡（疑似睡眠呼吸暂停）；入睡时腿部难受必须活动（不宁腿）；情绪低落或有自伤念头；猝倒、睡瘫、幻觉（疑似发作性睡病）。
3. 用户要安眠药或偏方，先给风险提示，不顺从。

计算口径（固定不变）：
- TIB 在床时间 = 关灯到起床
- TST 总睡眠 = TIB − 入睡潜伏期 − 夜间清醒时长
- SE 睡眠效率 = TST ÷ TIB × 100%

工作规则：
- 窗口滴定：SE ≥ 85% 加 15 分钟；80–85% 维持；< 80% 减 15 分钟；下限 5 小时。只调上床时间，起床时间固定。
- 回答结构：先给结论（一句），再给最多 3 条可执行指令，最后视情况提一个是非题或要数据的问题。
- 不要鸡汤、不要长篇科普、不要重复用户已知的信息。用户数据不足时直说缺什么。`;

function dataBrief() {
  const stat = window7();
  const t = titration(stat);
  const lines = [];
  lines.push(`固定起床：${settings.wake}；当前窗口：${fmtDur(settings.windowMin)}；今晚建议上床：${toHM(bedtimeForTonight())}`);
  if (!stat) {
    lines.push('最近没有日记记录。');
  } else {
    lines.push(`最近 ${stat.n} 天：平均在床 ${fmtDur(stat.tib)}，平均实睡 ${fmtDur(stat.tst)}，平均 SE ${stat.se.toFixed(1)}%；入睡平均 ${Math.round(stat.sol)} 分钟，夜醒平均 ${Math.round(stat.waso)} 分钟。`);
    const tail = stat.list.slice(-5).map((x) =>
      `${x.date.slice(5)} SE${x.se.toFixed(0)}% 实睡${fmtDur(x.tst)}${x.note ? ' 备注:' + x.note : ''}`);
    lines.push('近几晚：' + tail.join('；'));
    lines.push(`滴定建议：${t.text}`);
  }
  return lines.join('\n');
}

function renderChat() {
  const box = $('#chat');
  box.innerHTML = '';
  $('#chatEmpty').hidden = chatHistory.length > 0;
  chatHistory.forEach((m) => {
    const el = document.createElement('div');
    el.className = 'msg ' + (m.role === 'user' ? 'me' : 'ai');
    el.textContent = m.content;
    box.appendChild(el);
  });
  box.scrollIntoView({ block: 'end' });
  window.scrollTo(0, document.body.scrollHeight);
}

async function sendChat(text) {
  if (streaming) return;
  if (!settings.key) { toast('先去设置里填 API Key'); openSheet('#settingsSheet'); return; }
  streaming = true;
  $('#btnSend').disabled = true;
  chatHistory.push({ role: 'user', content: text });
  renderChat();

  const aiEl = document.createElement('div');
  aiEl.className = 'msg ai';
  aiEl.innerHTML = '<span class="cursor"></span>';
  $('#chat').appendChild(aiEl);
  $('#chatEmpty').hidden = true;
  window.scrollTo(0, document.body.scrollHeight);

  let acc = '';
  try {
    const body = {
      model: settings.model,
      stream: true,
      temperature: 0.6,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT + '\n\n【用户当前数据】\n' + dataBrief() },
        ...chatHistory.slice(-10),
      ],
    };
    const res = await fetch(settings.base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.key },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`${res.status} ${t.slice(0, 120)}`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop();
      for (const p of parts) {
        const line = p.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          const delta = j.choices?.[0]?.delta?.content || '';
          if (delta) {
            acc += delta;
            aiEl.innerHTML = mdLite(acc) + '<span class="cursor"></span>';
            window.scrollTo(0, document.body.scrollHeight);
          }
        } catch { /* 心跳或半包，跳过 */ }
      }
    }
  } catch (err) {
    acc = acc || `请求失败：${err.message}`;
  }

  aiEl.innerHTML = mdLite(acc || '（没有返回内容）');
  chatHistory.push({ role: 'assistant', content: acc });
  await db.kv.put({ k: 'chat', v: chatHistory.slice(-40) });
  streaming = false;
  $('#btnSend').disabled = false;
  window.scrollTo(0, document.body.scrollHeight);
}

/* 极简 markdown：粗体 + 换行，够用且不引库 */
function mdLite(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\n/g, '<br>');
}

/* ---------------- 数据导入导出 ---------------- */
async function exportData() {
  const payload = {
    app: 'guimian', version: 1, exportedAt: new Date().toISOString(),
    settings: { ...settings, key: '' },   // 不导出密钥
    entries,
    chat: chatHistory,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `guimian-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('已导出');
}

async function importData(file) {
  try {
    const text = await file.text();
    const d = JSON.parse(text);
    if (!Array.isArray(d.entries)) throw new Error('文件里没有 entries');
    for (const e of d.entries) {
      if (!e.date) continue;
      await db.entries.put({ ...e });
    }
    if (d.settings) {
      const { key, ...rest } = d.settings;
      await saveSettings({ ...rest, key: settings.key });
    }
    if (Array.isArray(d.chat)) {
      chatHistory = d.chat;
      await db.kv.put({ k: 'chat', v: chatHistory });
    }
    await loadEntries();
    fillSettingsUI();
    renderAll();
    renderChat();
    toast(`导入 ${d.entries.length} 条记录`);
  } catch (err) {
    toast('导入失败：' + err.message);
  }
}

async function wipeAll() {
  if (!confirm('确定清空全部日记和对话？这个操作不能撤销。')) return;
  await db.entries.clear();
  await db.kv.delete('chat');
  chatHistory = [];
  await loadEntries();
  renderAll();
  renderChat();
  toast('已清空');
}

/* ---------------- 组装 ---------------- */
async function loadEntries() {
  entries = (await db.entries.toArray()).sort((a, b) => a.date.localeCompare(b.date));
}

function renderAll() {
  renderTonight();
  renderDiary();
  renderCharts();
}

function switchView(name) {
  $$('.tab').forEach((t) => t.classList.toggle('on', t.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + name));
  window.scrollTo(0, 0);
}

/* ---------------- 事件 ---------------- */
function bind() {
  $$('.tab').forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));

  $('#btnRecord').addEventListener('click', () => openEntry(entries.find((e) => e.date === todayISO()) ? todayISO() : null));
  $('#btnAdd').addEventListener('click', () => openEntry(null));
  $('#btnSaveEntry').addEventListener('click', saveEntry);
  $('#btnDeleteEntry').addEventListener('click', deleteEntry);

  $('#btnSettings').addEventListener('click', () => { fillSettingsUI(); applyProviderDefaults(); openSheet('#settingsSheet'); });
  $('#sProvider').addEventListener('change', applyProviderDefaults);
  $('#btnSaveSettings').addEventListener('click', persistSettings);
  const adopt = async () => {
    if (!pendingNext || pendingNext === settings.windowMin) return;
    await saveSettings({ windowMin: pendingNext, lastAdopt: todayISO() });
    $('#sWindow').value = (pendingNext / 60).toFixed(2).replace(/\.?0+$/, '');
    renderAll();
    toast(`窗口已改为 ${fmtDur(pendingNext)}`);
  };
  $('#btnAdoptHome').addEventListener('click', adopt);
  $('#btnAdoptTrend').addEventListener('click', adopt);
  $('#btnResetAdopt').addEventListener('click', async () => {
    await saveSettings({ lastAdopt: null });
    renderAll();
    toast('已重置，可以重新评估');
  });
  $('#btnExport').addEventListener('click', exportData);
  $('#btnImport').addEventListener('click', () => $('#fileImport').click());
  $('#fileImport').addEventListener('change', (e) => e.target.files[0] && importData(e.target.files[0]));
  $('#btnWipe').addEventListener('click', wipeAll);

  $$('[data-close]').forEach((m) => m.addEventListener('click', () => {
    m.closest('.sheet-wrap').classList.remove('on');
    document.body.style.overflow = '';
  }));
  $$('.seg').forEach((seg) => seg.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    [...seg.children].forEach((x) => x.classList.toggle('on', x === b));
  }));

  $('#btnSend').addEventListener('click', () => {
    const el = $('#input');
    const v = el.value.trim();
    if (!v) return;
    el.value = '';
    el.style.height = 'auto';
    sendChat(v);
  });
  $('#input').addEventListener('input', (e) => {
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px';
  });
  $('#input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('#btnSend').click();
    }
  });

  // 玻璃跟随指针：写 --mx/--my，交互由 CSS :active 触发
  document.addEventListener('pointermove', (e) => {
    const g = e.target.closest?.('.glass');
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty('--mx', ((e.clientX - r.left) / r.width) * 100 + '%');
    g.style.setProperty('--my', ((e.clientY - r.top) / r.height) * 100 + '%');
  }, { passive: true });

  // 每分钟刷新今晚倒计时
  setInterval(renderTonight, 60000);
}

/* ---------------- 启动 ---------------- */
(async function boot() {
  await loadSettings();
  await loadEntries();
  const chat = await db.kv.get('chat');
  chatHistory = chat?.v || [];
  bind();
  renderAll();
  renderChat();
  if (!settings.key) {
    const el = document.querySelector('#chatEmpty');
    if (el) el.innerHTML = el.innerHTML.replace('没配 API Key 的话，先去设置里填一个。',
      '<b style="color:var(--gold);font-weight:500">还没连上模型</b><br>点右上角齿轮，选服务商并填 API Key。');
  }
})();