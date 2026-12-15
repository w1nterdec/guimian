/* 归眠核心逻辑测试（node --test）
   只测 dist/core.js，不碰 DOM / IndexedDB。 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../dist/core.js');

const TODAY = '2026-12-15';
const SETTINGS = { wake: '08:00', windowMin: 420, lastAdopt: null };

/** 造一晚：默认 01:00–08:00（TIB 420），用 sol+waso 控制 SE */
function night(date, { lo = '01:00', wake = '08:00', sol = 20, waso = 22 } = {}) {
  return { date, lightsOut: lo, wake, sol, waso, awake: 1, nap: 0, mood: 7, sub: 0, note: '' };
}

/** 连续 n 晚，从 today 前一天往回推 */
function nights(n, opts) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(TODAY + 'T00:00:00');
    d.setDate(d.getDate() - (i + 1));
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return night(iso, opts);
  });
}

/* ---------------- 时间工具 ---------------- */
test('parseHM 挡掉非法时间', () => {
  assert.equal(C.parseHM('23:30'), 1410);
  assert.equal(C.parseHM('24:00'), null);
  assert.equal(C.parseHM('8:00'), 480);
  assert.equal(C.parseHM('abc'), null);
});

test('minutesBetween 跨午夜', () => {
  assert.equal(C.minutesBetween('23:30', '01:00'), 90);
  assert.equal(C.minutesBetween('01:00', '08:00'), 420);
});

test('analyze 计算 TIB/TST/SE', () => {
  const a = C.analyze(night('2026-12-14', { sol: 30, waso: 30 }));
  assert.equal(a.tib, 420);
  assert.equal(a.tst, 360);
  assert.equal(Math.round(a.se), 86);
  assert.equal(a.valid, true);
});

test('analyze 挡掉过短/过长在床', () => {
  assert.equal(C.analyze(night('2026-12-14', { lo: '07:00', wake: '08:00' })).valid, false);
  assert.ok(C.analyze(night('2026-12-14', { lo: '08:00', wake: '01:00' })).valid === false
    || C.analyze(night('2026-12-14', { lo: '08:00', wake: '01:00' })).tib > 900);
});

/* ---------------- 样本门槛 ---------------- */
test('样本门槛：7 天 4 晚不足，14 天 8 晚通过', () => {
  const at = (off) => {
    const d = new Date(TODAY + 'T00:00:00');
    d.setDate(d.getDate() - off);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  // 最近 7 天只有 4 晚，8–11 天前再补 4 晚 → 14 天内共 8 晚
  const list = [1, 2, 3, 6, 8, 9, 10, 11].map((off) => night(at(off)));
  const gate = C.sampleGate(list, TODAY);
  assert.equal(gate.ok, true);
  assert.equal(gate.n7, 4);
  assert.equal(gate.n14, 8);
  assert.equal(gate.days, 14);
  assert.match(gate.basis, /14 天内 8 晚/);
});

test('样本门槛：都不满足时给出还差几晚', () => {
  const gate = C.sampleGate(nights(3), TODAY);
  assert.equal(gate.ok, false);
  assert.match(gate.text, /再记 \d+ 晚/);
});

/* ---------------- 滴定 ---------------- */
test('滴定三档：SE ≥85 放宽 / 80–85 保持 / <80 收紧', () => {
  const hi = C.titration(nights(7, { sol: 20, waso: 20 }), SETTINGS, TODAY, 300);
  assert.equal(hi.delta, 15);
  assert.equal(hi.next, 435);

  const mid = C.titration(nights(7, { sol: 40, waso: 36 }), SETTINGS, TODAY, 300);
  assert.equal(mid.delta, 0);
  assert.equal(mid.next, 420);

  const low = C.titration(nights(7, { sol: 60, waso: 45 }), SETTINGS, TODAY, 300);
  assert.equal(low.delta, -15);
  assert.equal(low.next, 405);
});

test('滴定钳制：上限 600、下限 300（无筛查）', () => {
  const up = C.titration(nights(7, { sol: 20, waso: 20 }), { ...SETTINGS, windowMin: 600 }, TODAY, 300);
  assert.equal(up.next, 600);
  assert.equal(up.capped, true);

  const down = C.titration(nights(7, { sol: 60, waso: 45 }), { ...SETTINGS, windowMin: 300 }, TODAY, 300);
  assert.equal(down.next, 300);
  assert.equal(down.capped, true);
});

test('滴定下限被红旗筛查抬高到 360', () => {
  const down = C.titration(nights(7, { sol: 60, waso: 45 }), { ...SETTINGS, windowMin: 360 }, TODAY, 360);
  assert.equal(down.next, 360);
  assert.equal(down.capped, true);
  assert.match(down.text, /红旗筛查/);
});

test('采纳后 7 天内锁定', () => {
  const t = C.titration(nights(7, { sol: 20, waso: 20 }), { ...SETTINGS, lastAdopt: TODAY }, TODAY, 300);
  assert.equal(t.locked, true);
  assert.equal(t.delta, 0);
});

/* ---------------- AI 护栏 ---------------- */
test('guardAI：action 与 delta 冲突时按 action 取', () => {
  const entries = nights(7, { sol: 20, waso: 20 });
  const g = C.guardAI({ action: 'hold', deltaMin: 15 }, { delta: 15 }, SETTINGS, TODAY, 300, entries);
  assert.equal(g.delta, 0);
  assert.equal(g.forced, true);
});

test('guardAI：锁定期内强制保持', () => {
  const entries = nights(7, { sol: 20, waso: 20 });
  const g = C.guardAI({ action: 'widen', deltaMin: 15 }, { delta: 15 },
    { ...SETTINGS, lastAdopt: TODAY }, TODAY, 300, entries);
  assert.equal(g.delta, 0);
  assert.ok(g.notes.some((n) => n.includes('锁定')));
});

test('guardAI：样本不足强制保持、非法 delta 归一', () => {
  const g1 = C.guardAI({ action: 'widen', deltaMin: 15 }, { delta: 15 }, SETTINGS, TODAY, 300, nights(2));
  assert.equal(g1.delta, 0);
  assert.ok(g1.notes.some((n) => n.includes('样本不足')));

  const g2 = C.guardAI({ action: 'hold', deltaMin: 30 }, { delta: 0 }, SETTINGS, TODAY, 300, nights(7));
  assert.equal(g2.delta, 0);
});

test('guardAI：与规则方向相反时标 disagree', () => {
  const entries = nights(7, { sol: 60, waso: 45 });
  const rule = C.titration(entries, SETTINGS, TODAY, 300);   // -15
  const g = C.guardAI({ action: 'widen', deltaMin: 15 }, rule, SETTINGS, TODAY, 300, entries);
  assert.equal(g.disagree, true);
});

test('guardAI：下限受筛查抬高', () => {
  const entries = nights(7, { sol: 60, waso: 45 });
  const g = C.guardAI({ action: 'tighten', deltaMin: -15 }, { delta: -15 },
    { ...SETTINGS, windowMin: 360 }, TODAY, 360, entries);
  assert.equal(g.next, 360);
  assert.equal(g.delta, 0);
});

/* ---------------- ISI ---------------- */
test('ISI 计分与分级边界', () => {
  assert.equal(C.isiTotal([0, 0, 0, 0, 0, 0, 0]), 0);
  assert.equal(C.isiTotal([4, 4, 4, 4, 4, 4, 4]), 28);
  assert.equal(C.isiTotal([1, 0, 0]), null);          // 长度不对
  assert.equal(C.isiTotal([5, 0, 0, 0, 0, 0, 0]), null); // 越界

  assert.equal(C.isiSeverity(7).level, 'none');
  assert.equal(C.isiSeverity(8).level, 'sub');
  assert.equal(C.isiSeverity(14).level, 'sub');
  assert.equal(C.isiSeverity(15).level, 'moderate');
  assert.equal(C.isiSeverity(21).level, 'moderate');
  assert.equal(C.isiSeverity(22).level, 'severe');
});

test('ISI 差值解读：≥6 分改善 / <8 缓解 / ≥6 恶化', () => {
  assert.match(C.isiInterpret(10, 18).text, /临床意义的改善/);
  assert.match(C.isiInterpret(7, 20).text, /缓解/);
  assert.match(C.isiInterpret(20, 12).text, /明显变差/);
  assert.equal(C.isiInterpret(15, 15).delta, 0);
});

/* ---------------- ESS ---------------- */
test('ESS 分级边界', () => {
  assert.equal(C.essLevel(10).level, 'normal');
  assert.equal(C.essLevel(11).level, 'high');
  assert.equal(C.essLevel(16).level, 'high');
  assert.equal(C.essLevel(17).level, 'severe');
  assert.equal(C.essTotal([3, 3, 3, 3, 3, 3, 3, 3]), 24);
});

/* ---------------- 筛查分级 ---------------- */
test('筛查：全否 pass，下限 300', () => {
  const r = C.screeningLevel({});
  assert.equal(r.level, 'pass');
  assert.equal(r.floorMin, 300);
  assert.equal(r.crisis, false);
});

test('筛查：打鼾（q1）判 high，下限 360', () => {
  const r = C.screeningLevel({ q1: true });
  assert.equal(r.level, 'high');
  assert.equal(r.floorMin, 360);
});

test('筛查：不宁腿（q2）判 caution，下限 330', () => {
  const r = C.screeningLevel({ q2: true });
  assert.equal(r.level, 'caution');
  assert.equal(r.floorMin, 330);
});

test('筛查：q9 触发危机标记', () => {
  const r = C.screeningLevel({ q9: true });
  assert.equal(r.crisis, true);
  assert.equal(r.level, 'high');
});

/* ---------------- 依从性 ---------------- */
test('依从性：偏差符号与准时率', () => {
  const entries = [
    { ...night('2026-12-14', { lo: '01:10' }) },   // +10 准时
    { ...night('2026-12-13', { lo: '00:00' }) },   // -60 提前
    { ...night('2026-12-12', { lo: '02:30' }) },   // +90 推迟
    { ...night('2026-12-11', { lo: '01:00' }) },   // 0 准时
  ];
  const a = C.adherence(entries, SETTINGS, TODAY, 14);
  assert.equal(a.n, 4);
  assert.equal(a.onTime, 2);
  assert.equal(a.early, 1);
  assert.equal(a.late, 1);
  assert.equal(Math.round(a.avgDelta), 10);
});

test('依从性：跨午夜不出现 23 小时误差', () => {
  const e = [{ ...night('2026-12-14', { lo: '23:50' }) }];   // 处方 01:00，提前 70 分钟
  const a = C.adherence(e, SETTINGS, TODAY, 14);
  assert.equal(a.early, 1);
  assert.ok(Math.abs(a.avgDelta) <= 90, `avgDelta=${a.avgDelta}`);
});

/* ---------------- 关联观察 ---------------- */
test('关联观察：样本不足时 ok=false 并给 shortfall', () => {
  const list = C.correlations(nights(4, { sol: 20 }), 90, TODAY);
  assert.equal(list.every((g) => g.ok === false), true);
  assert.ok(list[0].shortfall > 0);
});

test('关联观察：两组都 ≥5 晚时给均值', () => {
  const entries = [
    ...nights(6).map((e) => ({ ...e, nap: 30 })),
    ...nights(6).map((e) => ({ ...e, date: e.date.replace(/\d\d$/, (m) => String(Number(m) - 0).padStart(2, '0')), nap: 0 })),
  ];
  const res = C.correlations(entries, 90, TODAY).find((g) => g.key === 'nap');
  assert.equal(res.nYes >= 5, true);
});