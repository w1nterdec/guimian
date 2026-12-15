/* 归眠 v3.0.1 · P1-3 滴定 / 护栏不变量（node --test）
   只测 dist/core.js 的纯函数，不碰 DOM / IndexedDB。 */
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

function isoBack(offset) {
  const d = new Date(TODAY + 'T00:00:00');
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 连续 n 晚，从 today 前一天往回推 */
function nights(n, opts) {
  return Array.from({ length: n }, (_, i) => night(isoBack(i + 1), opts));
}

const SE_HIGH = nights(7, { sol: 20, waso: 20 });   // ≈ 90%
const SE_MID = nights(7, { sol: 40, waso: 36 });    // ≈ 82%
const SE_LOW = nights(7, { sol: 60, waso: 45 });    // ≈ 75%

/** P1-3 三条不变量：delta === next - cur；|delta| ≤ 15；保持时 next === cur；文案方向与 delta 一致 */
function assertInvariants(out, cur, label = '') {
  assert.equal(out.delta, out.next - cur, `${label}: delta 必须等于 next - cur（delta=${out.delta}, next=${out.next}, cur=${cur}）`);
  assert.ok(Math.abs(out.delta) <= 15, `${label}: |delta| 必须 ≤ 15，实际 ${out.delta}`);
  if (out.delta === 0) assert.equal(out.next, cur, `${label}: delta=0 时 next 必须等于 cur`);
  if (out.delta > 0) {
    assert.ok(!/不能再缩/.test(String(out.text || '')), `${label}: 放宽时文案方向错误：${out.text}`);
    assert.ok(!/需要收紧/.test(String(out.text || '')), `${label}: 放宽时文案方向错误：${out.text}`);
  }
  if (out.delta < 0) {
    assert.ok(!/可以放宽|放宽到/.test(String(out.text || '')), `${label}: 收紧时文案方向错误：${out.text}`);
  }
  assert.ok(out.next >= 300 && out.next <= 600, `${label}: next 越界 ${out.next}`);
}

test('P1-3 cur<floor × 三档 SE：规则侧进入下限恢复，delta=min(15, floor-cur)', () => {
  for (const [label, entries] of [['SE≥85', SE_HIGH], ['SE80-85', SE_MID], ['SE<80', SE_LOW]]) {
    const s = { ...SETTINGS, windowMin: 330 };
    const t = C.titration(entries, s, TODAY, 360);
    assertInvariants(t, 330, `规则 ${label}`);
    assert.equal(t.recovery, 'floor');
    assert.equal(t.delta, 15);
    assert.equal(t.next, 345);
    assert.match(t.text, /低于安全下限/);
    assert.match(t.text, /这周不做睡眠限制收紧/);
    assert.ok(t.sub.includes('+15'));
  }
  // floor - cur < 15：只走到 floor，不越过
  const t2 = C.titration(SE_LOW, { ...SETTINGS, windowMin: 350 }, TODAY, 360);
  assertInvariants(t2, 350, '规则 350');
  assert.equal(t2.recovery, 'floor');
  assert.equal(t2.delta, 10);
  assert.equal(t2.next, 360);
});

test('P1-3 cur<floor × 三档 SE：guardAI 侧只许向 floor 靠拢，LLM 收紧/保持一律改写', () => {
  const raws = [
    { action: 'tighten', deltaMin: -15 },
    { action: 'hold', deltaMin: 0 },
    { action: 'widen', deltaMin: 15 },
    null,
    {},
  ];
  for (const [label, entries] of [['SE≥85', SE_HIGH], ['SE80-85', SE_MID], ['SE<80', SE_LOW]]) {
    for (const raw of raws) {
      const s = { ...SETTINGS, windowMin: 330 };
      const rule = C.titration(entries, s, TODAY, 360);
      const g = C.guardAI(raw, rule, s, TODAY, 360, entries);
      assertInvariants(g, 330, `护栏 ${label}`);
      assert.equal(g.delta, 15, `${label} raw=${JSON.stringify(raw)}`);
      assert.equal(g.next, 345);
      assert.equal(g.recovery, 'floor');
      if (raw && raw.action === 'widen') {
        assert.equal(g.forced, false);            // 本来就建议 +15，与靠拢步一致，无需改写
      } else {
        assert.equal(g.forced, true);
        assert.ok(g.notes.some((n) => /靠拢|安全下限/.test(n)), `${label}: 改写要在 notes 说明`);
      }
    }
  }
  // 350 → 只补 10 分钟，不越过 floor；LLM 建议放宽 15 也钳到 +10
  const s2 = { ...SETTINGS, windowMin: 350 };
  const g2 = C.guardAI({ action: 'widen', deltaMin: 15 }, null, s2, TODAY, 360, SE_LOW);
  assertInvariants(g2, 350, '护栏 350');
  assert.equal(g2.delta, 10);
  assert.equal(g2.next, 360);
  assert.equal(g2.forced, true);
});

test('P1-3 锁定期内 cur<floor：规则与护栏都保持不动（采纳后仍走 7 天锁）', () => {
  const s = { ...SETTINGS, windowMin: 330, lastAdopt: TODAY };
  const t = C.titration(SE_LOW, s, TODAY, 360);
  assertInvariants(t, 330, '锁定 规则');
  assert.equal(t.locked, true);
  assert.equal(t.delta, 0);
  assert.equal(t.next, 330);
  const g = C.guardAI({ action: 'tighten', deltaMin: -15 }, null, s, TODAY, 360, SE_LOW);
  assertInvariants(g, 330, '锁定 护栏');
  assert.equal(g.delta, 0);
  assert.equal(g.next, 330);
  assert.ok(g.notes.some((n) => n.includes('锁定')));
});

test('P1-3 capped 文案按实际方向生成：放宽撞上限不说「不能再缩」，收紧撞下限才说', () => {
  // 放宽撞 10 小时上限：594 → 600，实际 +6，文案说上限
  const up = C.titration(SE_HIGH, { ...SETTINGS, windowMin: 594 }, TODAY, 300);
  assertInvariants(up, 594, '上限 594');
  assert.equal(up.next, 600);
  assert.equal(up.delta, 6);
  assert.equal(up.capped, true);
  assert.match(up.text, /10 小时上限/);
  assert.ok(!/不能再缩/.test(up.text + up.sub));

  // 已在 600：保持
  const up0 = C.titration(SE_HIGH, { ...SETTINGS, windowMin: 600 }, TODAY, 300);
  assertInvariants(up0, 600, '上限 600');
  assert.equal(up0.delta, 0);
  assert.equal(up0.next, 600);
  assert.equal(up0.capped, true);

  // 收紧撞 5 小时下限：310 → 300，实际 −10
  const down = C.titration(SE_LOW, { ...SETTINGS, windowMin: 310 }, TODAY, 300);
  assertInvariants(down, 310, '下限 310');
  assert.equal(down.next, 300);
  assert.equal(down.delta, -10);
  assert.equal(down.capped, true);
  assert.match(down.text, /5 小时下限/);

  // 收紧撞筛查下限 360：370 → 360，实际 −10，文案说筛查抬高
  const scr = C.titration(SE_LOW, { ...SETTINGS, windowMin: 370 }, TODAY, 360);
  assertInvariants(scr, 370, '筛查下限 370');
  assert.equal(scr.next, 360);
  assert.equal(scr.delta, -10);
  assert.match(scr.text, /红旗筛查/);

  // 已在筛查下限：delta 0，保持
  const atFloor = C.titration(SE_LOW, { ...SETTINGS, windowMin: 360 }, TODAY, 360);
  assertInvariants(atFloor, 360, '筛查下限 360');
  assert.equal(atFloor.delta, 0);
  assert.equal(atFloor.next, 360);
  assert.equal(atFloor.capped, true);
});

test('P1-3 常规 cur≥floor 三档（未触钳制）与 v3.0.0 一致', () => {
  const s = { ...SETTINGS, windowMin: 420 };
  const hi = C.titration(SE_HIGH, s, TODAY, 300);
  assert.equal(hi.delta, 15);
  assert.equal(hi.next, 435);
  assert.equal(hi.capped, false);
  assert.equal(hi.text, '效率高于 85% · 可以放宽');

  const mid = C.titration(SE_MID, s, TODAY, 300);
  assert.equal(mid.delta, 0);
  assert.equal(mid.next, 420);
  assert.equal(mid.capped, false);
  assert.equal(mid.text, '落在 80–85% · 保持不动');

  const low = C.titration(SE_LOW, s, TODAY, 300);
  assert.equal(low.delta, -15);
  assert.equal(low.next, 405);
  assert.equal(low.capped, false);
  assert.equal(low.text, '效率低于 80% · 需要收紧');
});

/* 确定性 PRNG，保证模糊测试可复现 */
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('P1-3 模糊测试：随机 cur/floor/entries，规则与护栏不变量零违反', () => {
  const rnd = mulberry32(20261215);
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const pad2 = (n) => String(n).padStart(2, '0');

  for (let i = 0; i < 20000; i++) {
    // 随机日记：0..16 晚，随机 SE（含非法条目）
    const n = int(0, 16);
    const entries = [];
    for (let k = 0; k < n; k++) {
      const off = int(1, 16);
      entries.push(night(isoBack(off), {
        lo: `${pad2(int(19, 23))}:${pad2(int(0, 59))}`,
        wake: `${pad2(int(5, 11))}:${pad2(int(0, 59))}`,
        sol: int(0, 150),
        waso: int(0, 150),
      }));
    }
    const cur = int(300, 600);
    const floor = pick([300, 330, 360, 420, 280, 500, undefined, 'x']);
    const locked = rnd() < 0.2;
    const s = { wake: `${pad2(int(4, 11))}:${pad2(int(0, 59))}`, windowMin: cur, lastAdopt: locked ? TODAY : null };
    const minWin = C.normFloor(floor);

    const t = C.titration(entries, s, TODAY, floor);
    assertInvariants(t, cur, `fuzz#${i} 规则 cur=${cur} floor=${floor}`);

    // 下限恢复：未锁定时必须向 floor 靠拢一步（不受 SE 分档影响）
    if (!locked && cur < minWin) {
      assert.equal(t.recovery, 'floor', `fuzz#${i} 应该进入下限恢复`);
      assert.equal(t.delta, Math.min(15, minWin - cur), `fuzz#${i} 恢复步长`);
      assert.equal(t.next, cur + t.delta);
    }

    // 护栏：随机 LLM 输出（含 null / 字符串 / 数字 / 数组）
    const raw = pick([
      { action: pick(['widen', 'hold', 'tighten']), deltaMin: pick([-15, 0, 15, 30, -30]) },
      { action: 'tighten', deltaMin: 15 },
      null, undefined, 'null', 42, 'widen', [],
    ]);
    const g = C.guardAI(raw, t, s, TODAY, floor, entries);
    assertInvariants(g, cur, `fuzz#${i} 护栏 cur=${cur} floor=${floor}`);
    if (!locked && cur < minWin) {
      assert.equal(g.delta, Math.min(15, minWin - cur), `fuzz#${i} 护栏恢复步长`);
      assert.equal(g.next, cur + g.delta);
      assert.equal(g.delta, t.delta, `fuzz#${i} 规则与护栏恢复步长一致`);
    }
  }
});
