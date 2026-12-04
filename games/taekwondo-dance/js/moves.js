/**
 * 동작 정의 SSOT — 한 번 정의해 세 곳에 쓴다 (기획서 §7-A).
 *   ① 호야 시범 애니메이션 (demo 키프레임)
 *   ② 인식 판정의 목표 (judge: 키포즈 값 ± 허용 범위)
 *   ③ 따라 추기 모드의 '나' 애니메이션 (demo 키프레임)
 * 순수 모듈: 브라우저·node(판정 테스트, fixture 생성) 둘 다 import 한다. three.js·DOM 없음.
 *
 * 자세(Pose) = 관절 각도(도). 좌우는 그 몸의 해부학적 좌우(아이 자신의 왼팔 = armL).
 *   팔·다리(armL/armR/legL/legR):
 *     raise — 위팔(허벅지)이 몸통 아래 방향에서 벌어진 각. 0 = 내림, 90 = 수평, 180 = 머리 위
 *     fwd   — 들린 방향. 0 = 옆, 90 = 앞 (raise가 클 때만 뜻이 있다)
 *     bend  — 팔꿈치(무릎) 굽힘. 0 = 쭉 폄
 *   bow — 몸통 앞으로 숙임(도). 슬라이스 동작에서는 0.
 * 화면에서 아이를 마주 보는 캐릭터(호야 시범, 따라 추기의 '나')는 mirrorPose()로 좌우를 바꿔 쓴다.
 */

export const LIMBS = ['armL', 'armR', 'legL', 'legR'];

export const REST = {
  bow: 0,
  armL: { raise: 12, fwd: 0, bend: 10 },
  armR: { raise: 12, fwd: 0, bend: 10 },
  legL: { raise: 4, fwd: 0, bend: 0 },
  legR: { raise: 4, fwd: 0, bend: 0 },
};

/** 판정 검사: [관절, 값, 아래 허용, 위 허용] — 키포즈 값에서 (값-아래)~(값+위) 안이면 통과 */
const MOVES_LIST = [
  {
    id: 'manse',
    label: '만세 기합',
    line: 'demoManse',
    hint: 'hintManse',
    pose: {
      armL: { raise: 165, fwd: 10, bend: 10 },
      armR: { raise: 165, fwd: 10, bend: 10 },
    },
    judge: [
      ['armL', 'raise', 45, 30],
      ['armR', 'raise', 45, 30],
    ],
    /** 키프레임 [초, 'rest' | 'peak'] */
    demo: [[0, 'rest'], [0.35, 'peak'], [1.35, 'peak'], [1.8, 'rest']],
  },
  {
    id: 'jireugi',
    label: '지르기',
    line: 'demoJireugi',
    hint: 'hintJireugi',
    pose: {
      armR: { raise: 90, fwd: 90, bend: 0 },
      armL: { raise: 20, fwd: 60, bend: 120 },
    },
    judge: [
      ['armR', 'raise', 35, 40],
      ['armR', 'fwd', 50, 60],
      ['armR', 'bend', 0, 50],
      ['armL', 'raise', 30, 70],
    ],
    demo: [[0, 'rest'], [0.3, 'peak'], [1.3, 'peak'], [1.7, 'rest']],
  },
  {
    id: 'apchagi',
    label: '앞차기',
    line: 'demoApchagi',
    hint: 'hintApchagi',
    /** 조금만 들어도 성공(넘어지지 않게): 판정 하한 30도. 시범은 70도로 또렷하게 */
    pose: {
      legR: { raise: 70, fwd: 90, bend: 60 },
      armL: { raise: 30, fwd: 70, bend: 100 },
      armR: { raise: 30, fwd: 70, bend: 100 },
    },
    judge: [
      ['legR', 'raise', 40, 50],
      ['legL', 'raise', 10, 21],
    ],
    demo: [[0, 'rest'], [0.4, 'peak'], [1.4, 'peak'], [1.85, 'rest']],
  },
];

/** 슬라이스 순서 (첫 동작 = 만세 기합, 기획서 §4) */
export const SLICE_ORDER = ['manse', 'jireugi', 'apchagi'];

export const MOVES = Object.fromEntries(MOVES_LIST.map((m) => [m.id, m]));

/* ---------- 자세 계산 ---------- */

function clonePose(p) {
  return {
    bow: p.bow || 0,
    armL: { ...p.armL },
    armR: { ...p.armR },
    legL: { ...p.legL },
    legR: { ...p.legR },
  };
}

/** 쉬는 자세 위에 동작 키포즈를 덮은 완전한 자세 */
export function peakPose(move) {
  const out = clonePose(REST);
  for (const k of Object.keys(move.pose)) {
    if (k === 'bow') out.bow = move.pose.bow;
    else out[k] = { ...out[k], ...move.pose[k] };
  }
  return out;
}

export function mirrorPose(p) {
  return { bow: p.bow || 0, armL: { ...p.armR }, armR: { ...p.armL }, legL: { ...p.legR }, legR: { ...p.legL } };
}

const MIRROR_LIMB = { armL: 'armR', armR: 'armL', legL: 'legR', legR: 'legL' };

/** 판정 검사의 좌우를 바꾼 것 (한 팔·한 다리 동작은 어느 쪽으로 해도 성공) */
export function mirrorChecks(checks) {
  return checks.map(([limb, key, lo, hi]) => [MIRROR_LIMB[limb], key, lo, hi]);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpPose(a, b, t) {
  const out = { bow: lerp(a.bow || 0, b.bow || 0, t) };
  for (const l of LIMBS) {
    out[l] = {
      raise: lerp(a[l].raise, b[l].raise, t),
      fwd: lerp(a[l].fwd, b[l].fwd, t),
      bend: lerp(a[l].bend, b[l].bend, t),
    };
  }
  return out;
}

const smooth = (t) => t * t * (3 - 2 * t);

export function demoDuration(move, slow = 1) {
  return move.demo[move.demo.length - 1][0] * slow;
}

/** 시범 키프레임에서 t초의 자세. slow > 1 이면 천천히 */
export function demoPoseAt(move, t, slow = 1) {
  const peak = peakPose(move);
  const pick = (name) => (name === 'peak' ? peak : REST);
  const keys = move.demo;
  const tt = t / slow;
  if (tt <= keys[0][0]) return pick(keys[0][1]);
  for (let i = 1; i < keys.length; i++) {
    if (tt <= keys[i][0]) {
      const [t0, n0] = keys[i - 1];
      const [t1, n1] = keys[i];
      return lerpPose(pick(n0), pick(n1), smooth((tt - t0) / (t1 - t0)));
    }
  }
  return pick(keys[keys.length - 1][1]);
}
