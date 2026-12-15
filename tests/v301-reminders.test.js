/* 归眠 v3.0.1 · P1-1 提醒 ID 分段（node --test）
   只测 dist/core.js 的纯函数，不碰 DOM / IndexedDB。 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../dist/core.js');

test('P1-1 提醒 ID 分段：晨间 1100+d / 睡前 1200+d / ISI 1300 / 每周 1400', () => {
  assert.deepEqual(C.REMINDER_IDS, { diary: 1100, bedtime: 1200, isi: 1300, weekly: 1400, days: 7 });
  for (let d = 0; d < 7; d++) {
    assert.equal(C.reminderId('diary', d), 1100 + d);
    assert.equal(C.reminderId('bedtime', d), 1200 + d);
  }
  assert.equal(C.reminderId('isi'), 1300);
  assert.equal(C.reminderId('weekly'), 1400);
  assert.equal(C.reminderId('unknown'), null);
});

test('P1-1 七天晨间+睡前 ID 无重复，不再互相覆盖', () => {
  const ids = C.reminderIds();
  assert.equal(ids.length, 16);
  assert.equal(new Set(ids).size, ids.length);
  // 模拟 getPending()：同 ID 调度会替换旧通知 → 用 Map 去重后仍应是 14 条（7 晨间 + 7 睡前）
  const pending = new Map();
  for (let d = 0; d < 7; d++) {
    pending.set(C.reminderId('diary', d), 'diary');
    pending.set(C.reminderId('bedtime', d), 'bedtime');
  }
  assert.equal(pending.size, 14);
  assert.equal([...pending.values()].filter((v) => v === 'diary').length, 7);
  assert.equal([...pending.values()].filter((v) => v === 'bedtime').length, 7);
  // 旧方案 1001+d / 1002+d 在第 2 天晨间与第 1 天睡前撞 ID；新分段不相交
  assert.notEqual(C.reminderId('diary', 1), C.reminderId('bedtime', 0));
  const diarySet = new Set(Array.from({ length: 7 }, (_, d) => C.reminderId('diary', d)));
  for (let d = 0; d < 7; d++) assert.equal(diarySet.has(C.reminderId('bedtime', d)), false);
  assert.equal(diarySet.has(C.reminderId('isi')), false);
  assert.equal(diarySet.has(C.reminderId('weekly')), false);
});
