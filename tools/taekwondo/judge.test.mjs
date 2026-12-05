/**
 * 판정 단위 테스트 (node --test tools/taekwondo/judge.test.mjs).
 * 입력: 동작 정의(moves.js)에서 synth.mjs가 만든 합성 관절 좌표 + seed 고정 노이즈.
 * 기대 라벨 출처: docs/games/taekwondo-dance.md §3-2 동작 표 (그 동작의 키포즈 → 그 동작 하나만 인식,
 *               쉬는 자세 → 아무 동작도 아님, 한 팔·한 다리 동작은 좌우 어느 쪽도 성공).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, MOVE_IDS, REST, peakPose, mirrorPose, lerpPose } from '../../games/taekwondo-dance/js/moves.js';
import { analyze, LandmarkSmoother } from '../../games/taekwondo-dance/js/pose.js';
import { classify, matchMove, matchTarget, HoldDetector, HOLD_MS } from '../../games/taekwondo-dance/js/judge.js';
import { rng, frameFor } from './synth.mjs';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const VARIANTS = [
  { scale: 1, yawDeg: 0, distance: 2.0 },
  { scale: 0.85, yawDeg: 12, distance: 1.7 },
  { scale: 1.15, yawDeg: -12, distance: 2.3 },
];

function labelsFor(pose, seed, variant) {
  const f = frameFor(pose, { rand: rng(seed), ...variant });
  const a = analyze(f.landmarks, f.worldLandmarks);
  assert.equal(a.body, 'full', 'full body should be in frame');
  return classify(a.pose, a.limbs).map((m) => m.id).sort();
}

/**
 * 게임과 같은 흐름: 30fps 프레임마다 One Euro(LandmarkSmoother) → analyze → matchMove → HoldDetector.
 * frames 동안 성공한 동작 id 목록(중복 없이)을 돌려준다.
 */
function heldMoves(pose, seed, { frames = 30, variant = VARIANTS[0] } = {}) {
  const rand = rng(seed);
  const smoother = new LandmarkSmoother();
  const holds = Object.fromEntries(MOVE_IDS.map((id) => [id, new HoldDetector()]));
  const fired = new Set();
  for (let i = 0; i < frames; i++) {
    const tMs = i * 33.3;
    const f = frameFor(pose, { rand, ...variant });
    const lm = smoother.smooth(f.landmarks, 'i', tMs / 1000);
    const wl = smoother.smooth(f.worldLandmarks, 'w', tMs / 1000);
    const a = analyze(lm, wl);
    for (const id of MOVE_IDS) if (holds[id].update(matchMove(id, a.pose, a.limbs), tMs)) fired.add(id);
  }
  return [...fired].sort();
}

test('동작 8개가 다 정의돼 있다 (기획서 §3-2)', () => {
  assert.deepEqual([...MOVE_IDS].sort(), ['apchagi', 'dollyeochagi', 'insa', 'jireugi', 'juchum', 'makgi', 'manse', 'yeopchagi']);
});

for (const id of MOVE_IDS) {
  test(`${id}: 키포즈 → ${id} 하나만 인식 (seed ${SEEDS.length}개 × 체형·각도 ${VARIANTS.length}개)`, () => {
    for (const seed of SEEDS) {
      for (const variant of VARIANTS) {
        assert.deepEqual(labelsFor(peakPose(MOVES[id]), seed, variant), [id], `seed ${seed} ${JSON.stringify(variant)}`);
      }
    }
  });

  test(`${id}: 좌우를 바꾼 자세도 ${id}`, () => {
    for (const seed of SEEDS) {
      assert.deepEqual(labelsFor(mirrorPose(peakPose(MOVES[id])), seed, VARIANTS[0]), [id], `seed ${seed}`);
    }
  });
}

test('쉬는 자세 → 아무 동작도 아님', () => {
  for (const seed of SEEDS) {
    for (const variant of VARIANTS) assert.deepEqual(labelsFor(REST, seed, variant), [], `seed ${seed}`);
  }
});

test('반쯤 한 동작(쉬는 자세와 키포즈 사이 25%)은 아직 아님', () => {
  for (const id of MOVE_IDS) {
    const p = lerpPose(REST, peakPose(MOVES[id]), 0.25);
    for (const seed of SEEDS) assert.deepEqual(labelsFor(p, seed, VARIANTS[0]), [], `${id} seed ${seed}`);
  }
});

test('앞차기는 다리를 조금만 들어도(허벅지 40도) 1초 안에 성공 — 게임과 같은 필터·유지 판정', () => {
  const p = peakPose(MOVES.apchagi);
  p.legR = { ...p.legR, raise: 40 };
  for (const seed of SEEDS) assert.deepEqual(heldMoves(p, seed), ['apchagi'], `seed ${seed}`);
});

test('필터·유지 판정 거치면: 키포즈는 그 동작만, 쉬는 자세는 3초 서 있어도 아무것도 아님', () => {
  for (const seed of SEEDS) {
    for (const id of MOVE_IDS) assert.deepEqual(heldMoves(peakPose(MOVES[id]), seed), [id], `${id} seed ${seed}`);
    for (const variant of VARIANTS) assert.deepEqual(heldMoves(REST, seed, { frames: 90, variant }), [], `rest seed ${seed}`);
  }
});

test('다리가 안 잡히면(너무 가까움) partial, 다리 동작은 판정하지 않음', () => {
  const f = frameFor(peakPose(MOVES.apchagi), { rand: rng(3), distance: 0.9 });
  const a = analyze(f.landmarks, f.worldLandmarks);
  assert.equal(a.body, 'partial');
  assert.equal(matchMove('apchagi', a.pose, a.limbs), null);
});

test('유지 판정: 인식 프레임(33ms)마다 HOLD_MS 이상 이어져야 한 번 성공, 짧으면 아님', () => {
  const hit = { size: 0.8 };
  const h = new HoldDetector();
  const DT = 33;
  let t = 0;
  const feed = (m, ms) => {
    const fired = [];
    for (const end = t + ms; t < end; t += DT) {
      const r = h.update(m, t);
      if (r) fired.push(r);
    }
    return fired;
  };
  assert.equal(feed(hit, HOLD_MS - 100).length, 0, '짧게 하면 아님');
  assert.equal(feed(null, 300).length, 0, '유예보다 길게 끊김');
  assert.equal(feed(hit, HOLD_MS - 100).length, 0, '끊긴 뒤 다시 처음부터 잰다');
  feed(null, 300);
  const fired = feed(hit, HOLD_MS + 60);
  assert.equal(fired.length, 1, '한 번만 성공');
  assert.equal(fired[0].size, 0.8);
  feed(null, 300);
  assert.equal(feed({ size: 1 }, 100).length + feed(null, 66).length + feed({ size: 1 }, HOLD_MS - 40).length, 1,
    '유예(150ms) 안의 짧은 끊김은 이어진 것으로 본다');
});

test('옆차기는 다리를 옆으로 조금만 들어도(허벅지 35도) 성공, 앞차기로 보지 않음', () => {
  const p = peakPose(MOVES.yeopchagi);
  p.legR = { ...p.legR, raise: 35 };
  for (const seed of SEEDS) assert.deepEqual(heldMoves(p, seed), ['yeopchagi'], `seed ${seed}`);
});

test('돌려차기(목표일 때): 다리 들기나 몸 돌기 하나만 확실해도 성공 — 정식 분류는 겹치지 않음', () => {
  const legOnly = peakPose(MOVES.apchagi);
  const spinOnly = { ...REST, turn: 55 };
  const variant = VARIANTS[0];
  for (const seed of SEEDS) {
    for (const [name, pose, labels] of [['다리만', legOnly, ['apchagi']], ['몸만', spinOnly, []]]) {
      const f = frameFor(pose, { rand: rng(seed), ...variant });
      const a = analyze(f.landmarks, f.worldLandmarks);
      assert.ok(matchTarget('dollyeochagi', a.pose, a.limbs), `${name} seed ${seed}: 돌려차기 목표로 성공`);
      assert.equal(matchMove('dollyeochagi', a.pose, a.limbs), null, `${name} seed ${seed}: 정식 돌려차기는 아님`);
      assert.deepEqual(classify(a.pose, a.limbs).map((m) => m.id), labels, `${name} seed ${seed}: 분류`);
    }
  }
});

test('목표 판정(matchTarget)은 다른 동작의 키포즈를 받지 않는다 — 돌려차기 대안 말고는', () => {
  for (const seed of SEEDS.slice(0, 4)) {
    for (const target of MOVE_IDS) {
      for (const shown of MOVE_IDS) {
        if (shown === target) continue;
        if (target === 'dollyeochagi' && (shown === 'apchagi' || shown === 'yeopchagi')) continue;
        const f = frameFor(peakPose(MOVES[shown]), { rand: rng(seed) });
        const a = analyze(f.landmarks, f.worldLandmarks);
        assert.equal(matchTarget(target, a.pose, a.limbs), null, `target ${target} ← ${shown} seed ${seed}`);
      }
    }
  }
});

test('숙여 인사해도 다리는 선 자세 그대로 잰다 (분신 다리가 들리지 않게)', () => {
  const f = frameFor(peakPose(MOVES.insa), { rand: rng(5) });
  const a = analyze(f.landmarks, f.worldLandmarks);
  assert.ok(a.pose.bow > 30, `bow ${a.pose.bow}`);
  for (const l of ['legL', 'legR']) assert.ok(a.pose[l].raise < 20, `${l} raise ${a.pose[l].raise}`);
});
