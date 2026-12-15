/* 归眠 · 纯逻辑核心（core.js）
   这里只放「不碰 DOM、不碰存储」的计算：时间工具、睡眠指标、滴定规则与护栏、
   量表计分、筛查分级、依从性、关联观察。

   浏览器：<script src="core.js"></script> → window.GuimianCore
   Node：require('./core.js') → module.exports（用于 node:test）
   函数一律显式传参（entries / settings / today），不读全局，保证可测。 */

(function (root) {
  'use strict';

  /* ---------------- 常量 ---------------- */
  const LIMITS = {
    MIN_TIB: 120,
    MAX_TIB: 900,
    MIN_WINDOW: 300,
    MAX_WINDOW: 600,
    ADOPT_LOCK_DAYS: 7,
    NOTE_MAX: 500,
    REQUEST_TIMEOUT_MS: 60000,
    DATA_VERSION: 3,
    LOG_MAX: 100,
    AI_DAYS: 28,
  };

  const GATE = { shortDays: 7, shortNeed: 5, longDays: 14, longNeed: 7 };

  /* 红旗筛查的窗口下限：pass 300 / caution 330 / high 360 */
  const FLOOR = { pass: 300, caution: 330, high: 360 };

  /* 本地提醒 ID 分段（互不重叠）：晨间 1100+d / 睡前 1200+d（d=0..6）/ ISI 1300 / 每周 1400 */
  const REMINDER_IDS = { diary: 1100, bedtime: 1200, isi: 1300, weekly: 1400, days: 7 };

  /* ISI 每 14 天到期；可延后 3 天、最多两次 */
  const ISI_DUE_DAYS = 14;

  /* ---------------- 时间工具 ---------------- */
  const pad = (n) => String(n).padStart(2, '0');

  function todayISO(offsetDay = 0, now = new Date()) {
    const d = new Date(now.getTime());
    d.setDate(d.getDate() + offsetDay);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function parseDateISO(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(str + 'T00:00:00');
    if (Number.isNaN(dt.getTime())) return null;
    if (dt.getFullYear() !== y || dt.getMonth() + 1 !== m || dt.getDate() !== d) return null;
    return str;
  }

  function parseHM(str) {
    if (typeof str !== 'string') return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(str.trim());
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  const normMin = (min) => ((min % 1440) + 1440) % 1440;
  const toHM = (min) => `${pad(Math.floor(normMin(min) / 60))}:${pad(normMin(min) % 60)}`;
  const fmtDur = (min) => {
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    return m ? `${h}h${pad(m)}m` : `${h}h`;
  };

  function clampNum(v, lo, hi, fallback = 0) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, Math.round(n)));
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** 提醒 ID：day 偏移只对晨间/睡前有意义（0..6），ISI/每周为固定 ID */
  function reminderId(kind, dayOffset = 0) {
    const base = REMINDER_IDS[kind];
    if (typeof base !== 'number') return null;
    if (kind === 'diary' || kind === 'bedtime') {
      return base + clampNum(dayOffset, 0, REMINDER_IDS.days - 1);
    }
    return base;
  }

  /** 一次 7 天全量排程会用到的全部提醒 ID（晨间+睡前+ISI+每周），用于断言无重复 */
  function reminderIds(days = REMINDER_IDS.days) {
    const out = [];
    const n = clampNum(days, 1, REMINDER_IDS.days);
    for (let d = 0; d < n; d++) {
      out.push(reminderId('diary', d), reminderId('bedtime', d));
    }
    out.push(REMINDER_IDS.isi, REMINDER_IDS.weekly);
    return out;
  }

  function dayDiff(fromISO, toISO) {
    const a = new Date(fromISO + 'T00:00:00');
    const b = new Date(toISO + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  /** 两个 HH:MM 的分钟差（b - a），跨午夜按 +1440 处理 */
  function minutesBetween(aHM, bHM) {
    const a = parseHM(aHM), b = parseHM(bHM);
    if (a === null || b === null) return null;
    let d = b - a;
    if (d <= 0) d += 1440;
    return d;
  }

  /* ---------------- 睡眠指标 ---------------- */
  function analyze(e) {
    const lo = parseHM(e && e.lightsOut);
    const wk = parseHM(e && e.wake);
    if (lo === null || wk === null) return { ...e, valid: false, reason: '时间格式非法' };

    let tib = wk - lo;
    if (tib <= 0) tib += 1440;
    if (tib < LIMITS.MIN_TIB) return { ...e, valid: false, reason: '在床时间过短' };
    if (tib > LIMITS.MAX_TIB) return { ...e, valid: false, reason: '在床时间超过 15 小时' };

    const sol = clampNum(e.sol, 0, 600, 0);
    const waso = clampNum(e.waso, 0, 600, 0);
    const tst = Math.max(0, tib - sol - waso);
    return {
      ...e, valid: true, sol, waso, tib, tst,
      se: tib > 0 ? (tst / tib) * 100 : 0,
      awakeInBed: tib - tst,
    };
  }

  function entriesInRange(entries, days, today) {
    const from = days > 0 ? todayISO(-(days - 1), new Date(today + 'T00:00:00')) : '0000-01-01';
    return (entries || [])
      .filter((e) => e.date >= from && e.date <= today)
      .map(analyze)
      .filter((a) => a.valid);
  }

  function statsFor(entries, days, today) {
    const list = entriesInRange(entries, days, today);
    if (!list.length) return null;
    const avg = (k) => list.reduce((s, x) => s + x[k], 0) / list.length;
    return {
      n: list.length, list,
      se: avg('se'), tib: avg('tib'), tst: avg('tst'), sol: avg('sol'), waso: avg('waso'),
      best: Math.max(...list.map((x) => x.se)),
    };
  }

  /** 样本门槛：7 天内 ≥5 晚 或 14 天内 ≥7 晚 */
  function sampleGate(entries, today) {
    const n7 = entriesInRange(entries, GATE.shortDays, today).length;
    const n14 = entriesInRange(entries, GATE.longDays, today).length;
    if (n7 >= GATE.shortNeed) {
      return { ok: true, n: n7, n7, n14, days: GATE.shortDays, basis: `7 天内 ${n7} 晚` };
    }
    if (n14 >= GATE.longNeed) {
      return { ok: true, n: n14, n7, n14, days: GATE.longDays, basis: `14 天内 ${n14} 晚` };
    }
    const need = Math.max(0, GATE.shortNeed - n7);
    return {
      ok: false, n: n7, n7, n14, days: 0,
      needShort: need,
      needLong: Math.max(0, GATE.longNeed - n14),
      text: n14 >= 3
        ? `再记 ${Math.max(0, GATE.longNeed - n14)} 晚（14 天内满 ${GATE.longNeed} 晚）就能评估`
        : `再记 ${need} 晚（7 天内满 ${GATE.shortNeed} 晚）就能评估`,
      basis: '',
    };
  }

  function lockState(settings, today) {
    if (!settings || !settings.lastAdopt) return { locked: false, left: 0 };
    const d = dayDiff(settings.lastAdopt, today);
    const left = LIMITS.ADOPT_LOCK_DAYS - d;
    return { locked: d >= 0 && d < LIMITS.ADOPT_LOCK_DAYS, left: Math.max(0, left) };
  }

  /** 规则引擎：唯一有权改窗口的裁决者。floorMin 由红旗筛查抬高 */
  function titration(entries, settings, today, floorMin) {
    const cur = settings.windowMin;
    const wake = parseHM(settings.wake) ?? 480;
    const minWin = Math.max(LIMITS.MIN_WINDOW, floorMin || LIMITS.MIN_WINDOW);

    const lock = lockState(settings, today);
    if (lock.locked) {
      return {
        delta: 0, next: cur, locked: true,
        text: '本周已调整 · 先稳住',
        sub: `窗口 ${fmtDur(cur)} 保持不动，${lock.left} 天后再评估`,
      };
    }

    const gate = sampleGate(entries, today);
    if (!gate.ok) {
      return {
        delta: 0, next: cur, locked: false, insufficient: true,
        text: '样本还不够', sub: gate.text, basis: gate.basis,
      };
    }

    const stat = statsFor(entries, gate.days || GATE.shortDays, today) || statsFor(entries, GATE.longDays, today);
    if (!stat) {
      return { delta: 0, next: cur, text: '还没有记录', sub: `先用 ${fmtDur(cur)} 窗口起步` };
    }

    let delta = 0, text = '', sub = '';
    if (stat.se >= 85) {
      delta = 15;
      text = '效率高于 85% · 可以放宽';
      sub = `上床 ${toHM(wake - cur)} → <b>${toHM(wake - cur - delta)}</b>（窗口 +15 分钟）`;
    } else if (stat.se >= 80) {
      text = '落在 80–85% · 保持不动';
      sub = `窗口维持 ${fmtDur(cur)}，起床仍是 ${settings.wake}`;
    } else {
      delta = -15;
      text = '效率低于 80% · 需要收紧';
      sub = `上床 ${toHM(wake - cur)} → <b>${toHM(wake - cur - delta)}</b>（窗口 −15 分钟，白天更困是正常的）`;
    }

    let next = cur + delta;
    let capped = false;
    if (next > LIMITS.MAX_WINDOW) { next = LIMITS.MAX_WINDOW; capped = true; }
    if (next < minWin) { next = minWin; capped = true; }

    if (capped && delta !== 0) {
      if (next === minWin && minWin > LIMITS.MIN_WINDOW) {
        text = `已到 ${fmtDur(minWin)} 下限（红旗筛查抬高）`;
        sub = '窗口不能再缩了。筛查提示的风险因素需要先就医评估，别继续硬压。';
      } else if (next === LIMITS.MIN_WINDOW) {
        text = '已经到 5 小时下限';
        sub = '窗口不能再缩了。到这个程度，建议找睡眠专科医生评估，别自己硬扛。';
      } else {
        text = '已经到 10 小时上限';
        sub = '睡眠限制的意义到这就够了，别再往后退上床时间。';
      }
    }
    return { delta, next, text, sub, stat, locked: false, capped, basis: gate.basis, days: gate.days };
  }

  /** 代码侧护栏：LLM 只能在这条线上跳。floorMin 由红旗筛查抬高 */
  function guardAI(raw, rule, settings, today, floorMin, entries) {
    const notes = [];
    let delta = [-15, 0, 15].includes(Number(raw && raw.deltaMin)) ? Number(raw.deltaMin) : 0;
    let forced = false;

    const want = raw && raw.action === 'widen' ? 15 : raw && raw.action === 'tighten' ? -15 : 0;
    if (want !== delta) { delta = want; forced = true; notes.push('action 与 deltaMin 不一致，按 action 取'); }

    const lock = lockState(settings, today);
    if (lock.locked && delta !== 0) { delta = 0; forced = true; notes.push('锁定期内强制保持'); }

    // 样本不足时不许动窗口
    const gate = sampleGate(entries || [], today);
    if (!gate.ok && delta !== 0) { delta = 0; forced = true; notes.push('样本不足强制保持'); }

    const minWin = Math.max(LIMITS.MIN_WINDOW, floorMin || LIMITS.MIN_WINDOW);
    const wantNext = settings.windowMin + delta;
    const next = clamp(wantNext, minWin, LIMITS.MAX_WINDOW);
    if (next !== wantNext) { forced = true; notes.push(`已按 ${fmtDur(minWin)}–10 小时钳制`); }

    const disagree = rule && rule.delta !== 0 && delta !== 0 && Math.sign(delta) !== Math.sign(rule.delta);
    if (disagree) notes.push('与规则建议方向相反，需二次确认');

    return { delta: next - settings.windowMin, next, disagree, forced, notes };
  }

  function sanitizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const date = parseDateISO(String(raw.date || ''));
    if (!date) return null;
    const lightsOut = String(raw.lightsOut || '');
    const wake = String(raw.wake || '');
    if (parseHM(lightsOut) === null || parseHM(wake) === null) return null;

    const out = {
      date, lightsOut, wake,
      sol: clampNum(raw.sol, 0, 600),
      waso: clampNum(raw.waso, 0, 600),
      awake: clampNum(raw.awake, 0, 20),
      nap: clampNum(raw.nap, 0, 300),
      mood: clampNum(raw.mood, 1, 10, 7),
      sub: clampNum(raw.sub, 0, 2),
      note: String(raw.note ?? '').slice(0, LIMITS.NOTE_MAX),
      updatedAt: Date.now(),
    };
    return analyze(out).valid ? out : null;
  }

  /* ---------------- ISI 失眠严重程度量表 ---------------- */
  /* 7 题 × 0–4，总分 0–28；0–7 无显著 / 8–14 阈下 / 15–21 中度 / 22–28 重度 */
  const ISI_ITEMS = [
    '入睡困难的严重程度',
    '睡眠维持困难（夜间易醒、醒后难再睡）',
    '清晨太早醒来',
    '对目前睡眠模式的满意程度',
    '睡眠问题对日常功能的干扰',
    '他人注意到生活质量受影响的程度',
    '对目前睡眠问题的担心程度',
  ];
  const ISI_OPTIONS = [
    ['无', '轻度', '中度', '重度', '非常严重'],
    ['无', '轻度', '中度', '重度', '非常严重'],
    ['无', '轻度', '中度', '重度', '非常严重'],
    ['非常满意', '满意', '一般', '不满意', '非常不满意'],
    ['完全没有', '有一点', '相当大', '很大', '极其严重'],
    ['完全没注意', '有一点', '相当多', '很多', '非常多'],
    ['完全不担心', '有一点', '相当担心', '很担心', '非常担心'],
  ];

  function isiTotal(items) {
    if (!Array.isArray(items) || items.length !== 7) return null;
    let sum = 0;
    for (const v of items) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 4) return null;
      sum += n;
    }
    return sum;
  }

  function isiSeverity(total) {
    if (total <= 7) return { level: 'none', label: '无临床显著失眠' };
    if (total <= 14) return { level: 'sub', label: '阈下失眠' };
    if (total <= 21) return { level: 'moderate', label: '中度临床失眠' };
    return { level: 'severe', label: '重度临床失眠' };
  }

  /** 与基线/上次的差值解读 */
  function isiInterpret(total, base) {
    if (base === null || base === undefined) return { delta: null, text: '' };
    const delta = total - base;
    if (total < 8) return { delta, text: '已达缓解标准（总分 <8）' };
    if (delta <= -6) return { delta, text: '有临床意义的改善（下降 ≥6 分）' };
    if (delta >= 6) return { delta, text: '明显变差（上升 ≥6 分），建议复盘或就医' };
    return { delta, text: '变化在测量误差范围内' };
  }

  /** 是否到期：没做过 → 立即到期；之后 dayDiff ≥ 14 + 已延后天数（延后是推后，不是提前） */
  function isiDue(lastDate, snoozeDays = 0, today) {
    if (!lastDate) return true;
    const s = Math.max(0, Math.round(Number(snoozeDays) || 0));
    return dayDiff(lastDate, today) >= ISI_DUE_DAYS + s;
  }

  /* ---------------- ESS 白天嗜睡量表 ---------------- */
  const ESS_SCENES = [
    '坐着阅读时', '看电视时', '在公共场所静坐时', '乘车 1 小时（不含休息）',
    '午后躺下休息时', '坐着与人交谈时', '午餐后静坐时', '开车等红灯时',
  ];
  const ESS_OPTIONS = ['从不打瞌睡', '偶尔打瞌睡', '经常打瞌睡', '总是打瞌睡'];

  function essTotal(items) {
    if (!Array.isArray(items) || items.length !== 8) return null;
    let sum = 0;
    for (const v of items) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 3) return null;
      sum += n;
    }
    return sum;
  }
  function essLevel(total) {
    if (total > 16) return { level: 'severe', label: '重度白天过度嗜睡' };
    if (total > 10) return { level: 'high', label: '白天过度嗜睡' };
    return { level: 'normal', label: '在正常范围' };
  }

  /* ---------------- 红旗筛查 ---------------- */
  const SCREENING_QUESTIONS = [
    '睡觉时响亮打鼾，并有憋气、憋醒，或被家人发现呼吸暂停',
    '入睡时腿部不适、忍不住想动，活动后缓解（不宁腿）',
    '有双相情感障碍（躁郁症）病史，或曾有连续数天精力异常旺盛、几乎不睡也不困',
    '有癫痫病史',
    '梦游、夜惊，或睡梦中做出危险行为',
    '白天不可抗拒地打瞌睡，甚至开车或操作机械时犯困',
    '正在孕期或哺乳期',
    '轮班工作，作息昼夜颠倒',
    '近两周情绪低落明显，或有伤害自己的念头',
  ];

  /** 分级：q9 单独标记危机；q1/3/4/5/6 → high；q2/7/8 → caution */
  function screeningLevel(answers) {
    const a = answers || {};
    const crisis = a.q9 === true;
    const highKeys = ['q1', 'q3', 'q4', 'q5', 'q6'].filter((k) => a[k] === true);
    const cautionKeys = ['q2', 'q7', 'q8'].filter((k) => a[k] === true);

    let level = 'pass';
    if (highKeys.length || crisis) level = 'high';
    else if (cautionKeys.length) level = 'caution';

    return {
      level,
      crisis,
      highKeys,
      cautionKeys,
      floorMin: FLOOR[level],
      reasons: [...highKeys, ...cautionKeys].map((k) => SCREENING_QUESTIONS[Number(k.slice(1)) - 1]),
    };
  }

  /* ---------------- 依从性 ---------------- */
  /** 逐晚：处方上床 = 起床 − 窗口；偏差 = 实际关灯 − 处方（分钟，跨午夜已处理） */
  function adherence(entries, settings, today, days = 14) {
    const list = entriesInRange(entries, days, today);
    if (!list.length) return null;

    const wake = parseHM(settings.wake) ?? 480;
    const prescribed = normMin(wake - settings.windowMin);

    let onTime = 0, early = 0, late = 0, wakeOk = 0;
    const deltas = [];

    for (const e of list) {
      const actual = parseHM(e.lightsOut);
      if (actual === null) continue;
      let d = actual - prescribed;
      // 归一到 [-720, 720) 的最近距离
      if (d < -720) d += 1440;
      if (d > 720) d -= 1440;
      deltas.push(d);
      if (Math.abs(d) <= 15) onTime++;
      else if (d < 0) early++;
      else late++;

      const actualWake = parseHM(e.wake);
      if (actualWake !== null && Math.abs(actualWake - wake) <= 15) wakeOk++;
    }

    const n = deltas.length || 1;
    return {
      n: deltas.length,
      avgDelta: deltas.reduce((s, x) => s + x, 0) / n,
      onTime, early, late,
      onTimeRate: onTime / n,
      wakeOnTimeRate: wakeOk / n,
      streak: streakDays(entries, today),
      controlRate: stimulusControlRate(entries, days, today),
    };
  }

  function streakDays(entries, today) {
    const set = new Set((entries || []).map((e) => e.date));
    let d = today;
    if (!set.has(d)) {
      const y = new Date(today + 'T00:00:00');
      y.setDate(y.getDate() - 1);
      d = `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`;
    }
    let n = 0;
    while (set.has(d)) {
      n++;
      const dt = new Date(d + 'T00:00:00');
      dt.setDate(dt.getDate() - 1);
      d = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    }
    return n;
  }

  /** 刺激控制执行率：勾了「起身了」的晚数 / 有该字段的晚数 */
  function stimulusControlRate(entries, days, today) {
    const list = entriesInRange(entries, days, today).filter((e) => typeof e.gotUp === 'boolean');
    if (!list.length) return null;
    return list.filter((e) => e.gotUp).length / list.length;
  }

  /* ---------------- 关联观察（只给均值差，不做因果） ---------------- */
  function correlations(entries, days = 90, today) {
    const list = entriesInRange(entries, days, today);
    const groups = [
      { key: 'caffeine', label: '咖啡因', metric: 'sol', metricLabel: '入睡潜伏期', test: (e) => e.sub === 1 },
      { key: 'alcohol', label: '酒精', metric: 'waso', metricLabel: '夜间清醒', test: (e) => e.sub === 2 },
      { key: 'nap', label: '午睡', metric: 'se', metricLabel: '睡眠效率', test: (e) => Number(e.nap) > 0 },
    ];

    return groups.map((g) => {
      const yes = list.filter(g.test);
      const no = list.filter((e) => !g.test(e));
      const need = 5;
      const ok = yes.length >= need && no.length >= need;
      const avg = (arr) => arr.reduce((s, x) => s + x[g.metric], 0) / (arr.length || 1);
      return {
        key: g.key, label: g.label, metricLabel: g.metricLabel,
        ok, nYes: yes.length, nNo: no.length, need,
        yes: ok ? avg(yes) : null,
        no: ok ? avg(no) : null,
        shortfall: Math.max(0, need - Math.min(yes.length, no.length)),
      };
    });
  }

  /* ---------------- 导出 ---------------- */
  const api = {
    LIMITS, GATE, FLOOR, REMINDER_IDS, ISI_DUE_DAYS,
    pad, todayISO, parseDateISO, parseHM, normMin, toHM, fmtDur, clampNum, clamp, dayDiff, minutesBetween,
    reminderId, reminderIds,
    analyze, entriesInRange, statsFor, sampleGate, lockState, titration, guardAI, sanitizeEntry,
    ISI_ITEMS, ISI_OPTIONS, isiTotal, isiSeverity, isiInterpret, isiDue,
    ESS_SCENES, ESS_OPTIONS, essTotal, essLevel,
    SCREENING_QUESTIONS, screeningLevel,
    adherence, streakDays, stimulusControlRate, correlations,
  };

  root.GuimianCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);