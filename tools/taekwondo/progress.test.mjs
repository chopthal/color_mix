/**
 * 띠 별 쌓기 단위 테스트 (node --test tools/taekwondo/progress.test.mjs).
 * 기대값 출처: docs/games/taekwondo-dance.md §7 (별 3개마다 다음 띠, 흰→노랑→초록→파랑→빨강→검정→이후 별만, 내려가지 않음),
 *             §3-2 (옆차기 노란띠, 돌려차기 초록띠), 무대 열림 순서는 본편 워커 결정 (js/progress.js 머리 주석).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { beltOf, starsOnBelt, openMoves, openStages, addStar } from '../../games/taekwondo-dance/js/progress.js';

test('별 3개마다 다음 띠, 검은띠 뒤로는 별만', () => {
  const belts = [0, 1, 2, 3, 5, 6, 8, 9, 12, 15, 16, 40].map(beltOf);
  assert.deepEqual(belts, [0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 5, 5]);
  assert.deepEqual([0, 1, 2, 3, 4, 14, 15, 16, 20].map(starsOnBelt), [0, 1, 2, 0, 1, 2, 0, 1, 5]);
});

test('이상한 저장값은 0으로 (내려가거나 터지지 않게)', () => {
  for (const v of [undefined, null, -3, NaN, 'x']) {
    assert.equal(beltOf(v), 0);
    assert.equal(starsOnBelt(v), 0);
  }
});

test('열린 동작: 흰띠 6개, 노란띠 + 옆차기, 초록띠 + 돌려차기', () => {
  assert.deepEqual(openMoves(0).sort(), ['apchagi', 'insa', 'jireugi', 'juchum', 'makgi', 'manse']);
  assert.ok(openMoves(3).includes('yeopchagi') && !openMoves(3).includes('dollyeochagi'));
  assert.ok(openMoves(6).includes('dollyeochagi'));
});

test('열린 무대: 띠로 하나씩, 저장값은 더하기만', () => {
  assert.deepEqual(openStages(0), ['dojang']);
  assert.deepEqual(openStages(3), ['dojang', 'cherry']);
  assert.deepEqual(openStages(6), ['dojang', 'cherry', 'beach']);
  assert.deepEqual(openStages(9), ['dojang', 'cherry', 'beach', 'night']);
  assert.deepEqual(openStages(0, ['night', 'bogus']), ['dojang', 'night']);
});

test('별 달기: 3번째 별에 새 띠 + 새 무대 + 새 동작', () => {
  assert.deepEqual(addStar(0), { stars: 1, belt: 0, newBelt: null, stages: ['dojang'], newStages: [], newMoves: [] });
  const r = addStar(2, ['dojang']);
  assert.equal(r.stars, 3);
  assert.equal(r.newBelt, 1);
  assert.deepEqual(r.newStages, ['cherry']);
  assert.deepEqual(r.newMoves, ['yeopchagi']);
  const g = addStar(5);
  assert.deepEqual([g.newBelt, g.newStages, g.newMoves], [2, ['beach'], ['dollyeochagi']]);
  const b = addStar(8);
  assert.deepEqual([b.newBelt, b.newStages, b.newMoves], [3, ['night'], []]);
  const top = addStar(15);
  assert.deepEqual([top.belt, top.newBelt, top.newStages], [5, null, []]);
});
