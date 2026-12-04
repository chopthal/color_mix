/**
 * 판정: 관절 각도(pose.js analyze 결과) ↔ 동작 정의(moves.js judge 검사). "비슷하면 성공".
 * 순수 모듈 (브라우저·node 테스트 공용). 점수·정확도는 화면에 보이지 않는다.
 */
import { MOVES, peakPose, mirrorChecks, poseValue } from './moves.js';

/** 이 시간 동안 모양이 이어지면 성공 (기획서 §7-B 0.3~0.5초) */
export const HOLD_MS = 400;
/** 인식이 잠깐 튀어 모양이 끊겨도 이 시간까지는 이어진 것으로 본다 */
export const GRACE_MS = 150;

const MIRROR = { armL: 'armR', armR: 'armL', legL: 'legR', legR: 'legL', bow: 'bow', spin: 'spin' };

/** 검사 목록(mirrored면 좌우를 바꾼 것)이 자세에 맞는지. 맞으면 0~1 "크기"(키포즈에 가까울수록 1), 아니면 null */
function matchChecks(move, list, mirrored, pose, limbs) {
  const peak = peakPose(move);
  const checks = mirrored ? mirrorChecks(list) : list;
  let closeness = 0;
  for (const [limb, key, lo, hi] of checks) {
    // 숙임·돌기는 몸통(어깨·엉덩이)이 잡혀야 잰다
    const need = limb === 'bow' || limb === 'spin' ? 'core' : limb;
    if (limbs && limbs[need] === false) return null;
    const v = poseValue(pose, limb, key);
    if (v == null || !Number.isFinite(v)) return null;
    const target = poseValue(peak, mirrored ? MIRROR[limb] : limb, key);
    if (v < target - lo || v > target + hi) return null;
    const side = v < target ? lo : hi;
    closeness += side > 0 ? 1 - Math.abs(v - target) / side : 1;
  }
  return checks.length ? closeness / checks.length : 0;
}

function bestOf(id, move, list, pose, limbs) {
  const a = matchChecks(move, list, false, pose, limbs);
  const b = matchChecks(move, list, true, pose, limbs);
  if (a == null && b == null) return null;
  if (b == null || (a != null && a >= b)) return { id, side: 'as-defined', size: a };
  return { id, side: 'mirrored', size: b };
}

/**
 * 한 동작에 대해 지금 자세가 맞는지 (정식 판정 — 동작끼리 겹치지 않는다). 좌우 어느 쪽으로 해도 된다.
 * 반환: null | { id, side: 'as-defined' | 'mirrored', size }
 */
export function matchMove(id, pose, limbs) {
  const move = MOVES[id];
  if (!move || !pose) return null;
  return bestOf(id, move, move.judge, pose, limbs);
}

/** 대안 판정의 크기는 이만큼 줄인다 ("크게 성공"이 되지 않게) */
const ALT_SIZE = 0.6;

/**
 * 배우기·공연에서 "지금 이 동작을 하라"고 했을 때의 판정. 정식 판정 + 동작의 alt(너그러운 대안) 중 하나.
 * 돌려차기는 다리 들기와 몸 돌기 중 하나만 확실해도 성공 (moves.js).
 */
export function matchTarget(id, pose, limbs) {
  const m = matchMove(id, pose, limbs);
  if (m) return m;
  const move = MOVES[id];
  if (!move || !pose || !move.alt) return null;
  for (const list of move.alt) {
    const r = bestOf(id, move, list, pose, limbs);
    if (r) return { ...r, size: r.size * ALT_SIZE, alt: true };
  }
  return null;
}

/** 모든 동작 중 지금 맞는 것들 (테스트·디버그용) */
export function classify(pose, limbs, ids = Object.keys(MOVES)) {
  return ids.map((id) => matchMove(id, pose, limbs)).filter(Boolean);
}

/** 디버그 표시용: 검사마다 현재 값과 허용 범위 */
export function describeChecks(id, pose) {
  const move = MOVES[id];
  if (!move || !pose) return [];
  const peak = peakPose(move);
  return move.judge.map(([limb, key, lo, hi]) => {
    const t = poseValue(peak, limb, key);
    return {
      name: key ? `${limb}.${key}` : limb,
      value: poseValue(pose, limb, key),
      mirrorValue: poseValue(pose, MIRROR[limb], key),
      min: t - lo,
      max: t + hi,
    };
  });
}

/**
 * 유지 시간 판정기. 매 인식 결과마다 update(match, tMs)를 부르면
 * 모양이 HOLD_MS 동안 이어졌을 때 한 번 { size } 를 돌려준다.
 */
export class HoldDetector {
  constructor(holdMs = HOLD_MS, graceMs = GRACE_MS) {
    this.holdMs = holdMs;
    this.graceMs = graceMs;
    this.reset();
  }
  reset() {
    this.since = null;
    this.lastHit = null;
    this.best = 0;
  }
  update(match, tMs) {
    if (match) {
      if (this.since == null || (this.lastHit != null && tMs - this.lastHit > this.graceMs)) {
        this.since = tMs;
        this.best = 0;
      }
      this.lastHit = tMs;
      this.best = Math.max(this.best, match.size);
      if (tMs - this.since >= this.holdMs) {
        const out = { size: this.best, heldMs: tMs - this.since };
        this.reset();
        return out;
      }
    } else if (this.lastHit != null && tMs - this.lastHit > this.graceMs) {
      this.since = null;
      this.lastHit = null;
      this.best = 0;
    }
    return null;
  }
}
