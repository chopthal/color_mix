/**
 * 호야 시범 키프레임 단위 테스트 (node --test tools/taekwondo/demo.test.mjs).
 * 기대 출처:
 *   - 시범의 멈춤 자세가 그 동작의 판정을 통과하고 다른 동작으로 분류되지 않는다: 기획서 §7-A "동작 정의 하나로 세 곳"
 *     (아이가 호야 멈춤 자세를 그대로 따라 하면 그 동작으로 성공해야 한다)
 *   - 끝에서 0.4초 이상 멈춤, 뻗기 0.12~0.2초: 2026-12-05 사용자 iPad 피드백 → 오케스트레이터 브리프 (태권도 기본동작 절도)
 *   - 시범 한 번이 공연 4박 안에 끝난다: game.js performance() 가 마디 1박·5박에 시범을 다시 틀기 때문 (출처: 코드 읽기)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, MOVE_IDS, mirrorPose, demoPoseAt, demoDuration, demoPose } from '../../games/taekwondo-dance/js/moves.js';
import { analyze } from '../../games/taekwondo-dance/js/pose.js';
import { classify, matchTarget } from '../../games/taekwondo-dance/js/judge.js';
import { rng, frameFor } from './synth.mjs';

// music.js → audio.js 가 window 를 읽는다 (브라우저 모듈). 곡 빠르기만 쓰려고 빈 window 를 둔다
globalThis.window ??= {};
const { SONGS } = await import('../../games/taekwondo-dance/js/music.js');

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const VARIANTS = [
  { scale: 1, yawDeg: 0, distance: 2.0 },
  { scale: 0.85, yawDeg: 12, distance: 1.7 },
  { scale: 1.15, yawDeg: -12, distance: 2.3 },
];
/** 뻗는 동작 (인사·주춤서기는 숙이기·앉기라 빠르게 뻗지 않는다) */
const STRIKES = ['jireugi', 'makgi', 'apchagi', 'manse', 'yeopchagi', 'dollyeochagi'];

const holdKeys = (move) => move.demo.filter(([, name]) => name === 'hold');

for (const id of MOVE_IDS) {
  test(`${id}: 시범 멈춤 자세를 따라 하면 ${id}로 성공, 다른 동작으로는 안 봄 (좌우 둘 다)`, () => {
    const hold = demoPose(MOVES[id], 'hold');
    assert.ok(hold, 'demo 에 hold 자세가 있다');
    for (const [side, pose] of [['그대로', hold], ['좌우 바꿈', mirrorPose(hold)]]) {
      for (const seed of SEEDS) {
        for (const variant of VARIANTS) {
          const f = frameFor(pose, { rand: rng(seed), ...variant });
          const a = analyze(f.landmarks, f.worldLandmarks);
          const where = `${side} seed ${seed} ${JSON.stringify(variant)}`;
          assert.ok(matchTarget(id, a.pose, a.limbs), `${where}: ${id} 판정 통과`);
          const others = classify(a.pose, a.limbs).map((m) => m.id).filter((x) => x !== id);
          assert.deepEqual(others, [], `${where}: 다른 동작으로 분류`);
        }
      }
    }
  });
}

test('시범: 멈춤 자세에서 0.4초 이상 멈추고, 그동안 자세가 그대로다 (보통 빠르기·천천히 둘 다)', () => {
  for (const id of MOVE_IDS) {
    const move = MOVES[id];
    const keys = holdKeys(move);
    assert.ok(keys.length >= 2, `${id}: hold 키가 둘 이상`);
    const t0 = keys[0][0];
    const t1 = keys[keys.length - 1][0];
    assert.ok(t1 - t0 >= 0.4, `${id}: 멈춤 ${(t1 - t0).toFixed(2)}초`);
    const hold = demoPose(move, 'hold');
    for (const slow of [1, 1.6]) {
      for (const t of [t0, (t0 + t1) / 2, t1]) {
        const p = demoPoseAt(move, t * slow, slow);
        for (const l of ['armL', 'armR', 'legL', 'legR']) {
          for (const k of ['raise', 'fwd', 'bend']) assert.ok(Math.abs(p[l][k] - hold[l][k]) < 1e-6, `${id} ${l}.${k} t=${t} slow=${slow}`);
        }
        assert.ok(Math.abs(p.bow - hold.bow) < 1e-6 && Math.abs(p.turn - hold.turn) < 1e-6, `${id} bow/turn t=${t}`);
      }
    }
  }
});

test('시범: 뻗는 동작은 장전에서 끝 자세까지 0.12~0.2초 만에 뻗는다', () => {
  for (const id of STRIKES) {
    const keys = MOVES[id].demo;
    const i = keys.findIndex(([, name]) => name === 'hold');
    assert.ok(i > 0, `${id}: hold 키`);
    const dt = keys[i][0] - keys[i - 1][0];
    assert.ok(dt >= 0.12 - 1e-9 && dt <= 0.2 + 1e-9, `${id}: 뻗기 ${dt.toFixed(2)}초`);
    assert.notEqual(keys[i - 1][1], 'hold', `${id}: 뻗기 앞은 다른 자세(장전)`);
  }
});

test('시범 한 번은 가장 빠른 곡의 4박 안에 끝나고, 쉬는 자세로 시작·끝난다', () => {
  const fastest = Math.max(...Object.values(SONGS).map((s) => s.bpm));
  const fourBeats = (4 * 60) / fastest;
  for (const id of MOVE_IDS) {
    const move = MOVES[id];
    assert.ok(demoDuration(move) <= fourBeats, `${id}: ${demoDuration(move)}초 > 4박 ${fourBeats.toFixed(2)}초`);
    assert.equal(move.demo[0][1], 'rest', `${id}: 시작`);
    assert.equal(move.demo[move.demo.length - 1][1], 'rest', `${id}: 끝`);
  }
});
