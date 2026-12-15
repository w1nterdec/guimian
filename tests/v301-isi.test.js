/* 归眠 v3.0.1 · P1-2 ISI 延后到期（node --test）
   只测 dist/core.js 的纯函数，不碰 DOM / IndexedDB。 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../dist/core.js');

const TODAY = '2026-12-15';

test('P1-2 isiDue：第 14 天到期，延后一次到第 17 天、两次到第 20 天', () => {
  const base = '2026-12-01';
  assert.equal(C.isiDue(null, 0, TODAY), true);                 // 没做过 → 立即
  assert.equal(C.isiDue(base, 0, '2026-12-14'), false);         // 第 13 天
  assert.equal(C.isiDue(base, 0, '2026-12-15'), true);          // 第 14 天

  // 第一次延后（+3 天）：第 16 天不该出现，第 17 天出现
  assert.equal(C.isiDue(base, 3, '2026-12-16'), false);
  assert.equal(C.isiDue(base, 3, '2026-12-17'), false);
  assert.equal(C.isiDue(base, 3, '2026-12-18'), true);

  // 第二次延后（累计 +6 天）：第 19 天不该出现，第 20 天出现
  assert.equal(C.isiDue(base, 6, '2026-12-19'), false);
  assert.equal(C.isiDue(base, 6, '2026-12-20'), false);
  assert.equal(C.isiDue(base, 6, '2026-12-21'), true);

  // 旧公式是 14 - snooze（越延后越早到期）：这些日子旧公式会提前弹出 → 现在必须仍为 false
  assert.equal(C.isiDue(base, 6, '2026-12-15'), false);
  assert.equal(C.isiDue(base, 3, '2026-12-12'), false);

  // 提交后计数清零 → 以上次提交日为基线：第 33 天未到、第 34 天到期
  assert.equal(C.isiDue('2026-12-21', 0, '2027-01-03'), false);
  assert.equal(C.isiDue('2026-12-21', 0, '2027-01-04'), true);
});
