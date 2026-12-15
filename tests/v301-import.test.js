/* 归眠 v3.0.1 · P2-7 guardAI 空输入 + P2-8 导入重算（node --test）
   只测 dist/core.js 的纯函数，不碰 DOM / IndexedDB。 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../dist/core.js');

const TODAY = '2026-12-15';
const SETTINGS = { wake: '08:00', windowMin: 420, lastAdopt: null };

function night(date, { lo = '01:00', wake = '08:00', sol = 20, waso = 22 } = {}) {
  return { date, lightsOut: lo, wake, sol, waso, awake: 1, nap: 0, mood: 7, sub: 0, note: '' };
}

function isoBack(offset) {
  const d = new Date(TODAY + 'T00:00:00');
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nights(n, opts) {
  return Array.from({ length: n }, (_, i) => night(isoBack(i + 1), opts));
}

const SE_HIGH = nights(7, { sol: 20, waso: 20 });   // ≈ 90%
const SE_LOW = nights(7, { sol: 60, waso: 45 });    // ≈ 75%

function assertInvariants(out, cur, label = '') {
  assert.equal(out.delta, out.next - cur, `${label}: delta 必须等于 next - cur`);
  assert.ok(Math.abs(out.delta) <= 15, `${label}: |delta| 必须 ≤ 15，实际 ${out.delta}`);
  if (out.delta === 0) assert.equal(out.next, cur, `${label}: delta=0 时 next 必须等于 cur`);
  assert.ok(out.next >= 300 && out.next <= 600, `${label}: next 越界 ${out.next}`);
}

/* ---------------- P2-7 guardAI 空输入 ---------------- */
test('P2-7 guardAI 收到 null/undefined/字符串/数字不抛错，走护栏保持', () => {
  for (const raw of [null, undefined, 'null', 'hello', 42, NaN, true, []]) {
    const g = C.guardAI(raw, { delta: 0 }, SETTINGS, TODAY, 300, SE_HIGH);
    assert.equal(g.delta, 0, `raw=${String(raw)}`);
    assert.equal(g.next, SETTINGS.windowMin);
    assert.equal(typeof g.forced, 'boolean');
    assert.ok(Array.isArray(g.notes));
  }
});

/* ---------------- P2-8 导入重算 ---------------- */
test('P2-8 sanScale：total 一律由 items 重算，不信文件里的值', () => {
  const isi = C.sanScale([{ date: '2026-12-01', items: [4, 4, 4, 4, 4, 4, 4], total: 0 }], 7, 4);
  assert.equal(isi.length, 1);
  assert.equal(isi[0].total, 28);
  assert.deepEqual(isi[0].items, [4, 4, 4, 4, 4, 4, 4]);

  const ess = C.sanScale([{ date: '2026-12-01', items: [3, 3, 3, 3, 3, 3, 3, 3], total: 1 }], 8, 3);
  assert.equal(ess.length, 1);
  assert.equal(ess[0].total, 24);

  // total 缺失 / 非法也按 items 重算
  const noTotal = C.sanScale([{ date: '2026-12-02', items: [1, 1, 1, 1, 1, 1, 1] }], 7, 4);
  assert.equal(noTotal.length, 1);
  assert.equal(noTotal[0].total, 7);

  // items 非法：越界 / 长度不对 / 非整数 / 日期非法 / 非对象 → 丢弃
  const bad = C.sanScale([
    { date: '2026-12-01', items: [5, 0, 0, 0, 0, 0, 0], total: 5 },
    { date: '2026-12-02', items: [1, 1, 1], total: 3 },
    { date: '2026-12-03', items: [1.5, 0, 0, 0, 0, 0, 0], total: 1 },
    { date: 'bad-date', items: [1, 0, 0, 0, 0, 0, 0], total: 1 },
    { date: '2026-12-04', items: null, total: 0 },
    null,
  ], 7, 4);
  assert.equal(bad.length, 0);

  // 排序 + 上限 100
  const many = Array.from({ length: 105 }, (_, k) => ({
    date: `2026-01-${String((k % 28) + 1).padStart(2, '0')}`,
    items: [1, 1, 1, 1, 1, 1, 1], total: 999,
  }));
  const kept = C.sanScale(many, 7, 4);
  assert.equal(kept.length, 100);
  assert.ok(kept.every((x) => x.total === 7));
  for (let k = 1; k < kept.length; k++) assert.ok(kept[k - 1].date <= kept[k].date);
});

test('P2-8 sanScreening：由 answers 重算 level/floorMin/crisis，恶意样本被纠正', () => {
  const evil = C.sanScreening({ answers: { q1: true }, level: 'high', floorMin: 300 });
  assert.equal(evil.level, 'high');
  assert.equal(evil.floorMin, 360);
  assert.equal(evil.crisis, false);
  assert.equal(evil.answers.q1, true);
  assert.equal(evil.answers.q9, false);

  const evil2 = C.sanScreening({ answers: { q9: true, q2: true }, level: 'pass', floorMin: 300 });
  assert.equal(evil2.level, 'high');
  assert.equal(evil2.floorMin, 360);
  assert.equal(evil2.crisis, true);

  const caution = C.sanScreening({ answers: { q2: true }, level: 'pass', floorMin: 300 });
  assert.equal(caution.level, 'caution');
  assert.equal(caution.floorMin, 330);

  const pass = C.sanScreening({ answers: {}, level: 'high', floorMin: 360 });
  assert.equal(pass.level, 'pass');
  assert.equal(pass.floorMin, 300);

  // answers 缺失 / 非法 → 整条丢弃
  assert.equal(C.sanScreening({ level: 'high', floorMin: 360 }), null);
  assert.equal(C.sanScreening({ answers: null, level: 'high' }), null);
  assert.equal(C.sanScreening({ answers: { q1: 'yes' }, level: 'high' }), null);
  assert.equal(C.sanScreening({ answers: { q1: 1 }, level: 'high' }), null);
  assert.equal(C.sanScreening({ answers: [true] }), null);
  assert.equal(C.sanScreening('nope'), null);
  assert.equal(C.sanScreening(null), null);
});

test('P2-8 normFloor 钳制到 [300,420]，滴定与护栏都按钳制后的下限', () => {
  assert.equal(C.normFloor(undefined), 300);
  assert.equal(C.normFloor('abc'), 300);
  assert.equal(C.normFloor(200), 300);
  assert.equal(C.normFloor(330), 330);
  assert.equal(C.normFloor(360), 360);
  assert.equal(C.normFloor(420), 420);
  assert.equal(C.normFloor(999), 420);

  // 脏 floor=999 → minWin=420；cur=430 收紧：430-15=415 被钳到 420，实际 −10
  const t = C.titration(SE_LOW, { ...SETTINGS, windowMin: 430 }, TODAY, 999);
  assertInvariants(t, 430, '脏 floor 430');
  assert.equal(t.next, 420);
  assert.equal(t.delta, -10);

  // cur=400 < 420 → 下限恢复一步 +15 到 415（不是直接跳到 420）
  const t2 = C.titration(SE_LOW, { ...SETTINGS, windowMin: 400 }, TODAY, 999);
  assertInvariants(t2, 400, '脏 floor 400');
  assert.equal(t2.next, 415);
  assert.equal(t2.delta, 15);
  assert.equal(t2.recovery, 'floor');

  // 护栏同样按钳制后的下限
  const g = C.guardAI({ action: 'widen', deltaMin: 15 }, null, { ...SETTINGS, windowMin: 400 }, TODAY, 999, SE_LOW);
  assertInvariants(g, 400, '脏 floor 护栏');
  assert.equal(g.delta, 15);
  assert.equal(g.next, 415);
});
