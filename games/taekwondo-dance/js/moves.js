/**
 * 동작 정의 SSOT — 한 번 정의해 세 곳에 쓴다 (기획서 §7-A).
 *   ① 호야 시범 애니메이션 (demo 키프레임)
 *   ② 인식 판정의 목표 (judge: 키포즈 값 ± 허용 범위)
 *   ③ 따라 추기 모드·공연의 '나' 애니메이션 (demo 키프레임)
 * 순수 모듈: 브라우저·node(판정 테스트, fixture 생성) 둘 다 import 한다. three.js·DOM 없음.
 *
 * 자세(Pose) = 관절 각도(도). 좌우는 그 몸의 해부학적 좌우(아이 자신의 왼팔 = armL).
 *   팔·다리(armL/armR/legL/legR):
 *     raise — 위팔(허벅지)이 몸통 아래 방향에서 벌어진 각. 0 = 내림, 90 = 수평, 180 = 머리 위
 *     fwd   — 들린 방향. 0 = 옆, 90 = 앞 (raise가 클 때만 뜻이 있다)
 *     bend  — 팔꿈치(무릎) 굽힘. 0 = 쭉 폄
 *   bow  — 몸통 앞으로 숙임(도)
 *   turn — 몸 전체가 돈 각(도). + = 배가 몸의 왼쪽으로 돈다
 * 판정 검사 [부위, 값, 아래 허용, 위 허용]: 부위가 'bow'면 숙임, 'spin'이면 |turn|(어느 쪽으로 돌아도 같다). 값은 null.
 * 화면에서 아이를 마주 보는 캐릭터(호야 시범, 따라 추기의 '나')는 mirrorPose()로 좌우를 바꿔 쓴다.
 */
import { MOVE_LABELS } from './lines.js';

export const LIMBS = ['armL', 'armR', 'legL', 'legR'];

export const REST = {
  bow: 0,
  turn: 0,
  armL: { raise: 12, fwd: 0, bend: 10 },
  armR: { raise: 12, fwd: 0, bend: 10 },
  legL: { raise: 4, fwd: 0, bend: 0 },
  legR: { raise: 4, fwd: 0, bend: 0 },
};

const GUARD = { raise: 25, fwd: 65, bend: 110 };
/** 차기 동작의 디딤발: 거의 곧게 (주춤서기와 겹치지 않게 25도까지) */
const STANDING = ['legL', 'raise', 10, 21];
/** 앞차기·옆차기는 몸을 크게 돌리지 않는다 (32도부터는 돌려차기) */
const NO_SPIN = ['spin', null, 0, 31];

/**
 * 열리는 때(belt): 0 = 처음부터, 1 = 노란띠, 2 = 초록띠 (기획서 §3-2).
 * fx: 무대 효과 종류 (stage.js effect) · color: 성공 때 조명 색 · icon: 버튼·카드 그림.
 */
const MOVES_LIST = [
  {
    id: 'insa',
    line: 'demoInsa',
    hint: 'hintInsa',
    icon: '🙇',
    color: 0xffa6c9,
    fx: 'petals',
    belt: 0,
    pose: { bow: 42 },
    judge: [['bow', null, 24, 40]],
    demo: [[0, 'rest'], [0.55, 'peak'], [1.45, 'peak'], [1.95, 'rest']],
  },
  {
    id: 'jireugi',
    line: 'demoJireugi',
    hint: 'hintJireugi',
    icon: '👊',
    color: 0xffd34d,
    fx: 'star',
    belt: 0,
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
    id: 'makgi',
    line: 'demoMakgi',
    hint: 'hintMakgi',
    icon: '🛡️',
    color: 0x7fd6ff,
    fx: 'shield',
    belt: 0,
    /** 아래팔이 이마 위로 가로놓이게. 지르기(팔 높이 130도까지)와 겹치지 않게 132도부터 */
    pose: {
      armR: { raise: 155, fwd: 30, bend: 55 },
      armL: { raise: 20, fwd: 60, bend: 120 },
    },
    judge: [
      ['armR', 'raise', 23, 25],
      ['armL', 'raise', 20, 55],
    ],
    demo: [[0, 'rest'], [0.35, 'peak'], [1.35, 'peak'], [1.8, 'rest']],
  },
  {
    id: 'apchagi',
    line: 'demoApchagi',
    hint: 'hintApchagi',
    icon: '🦵',
    color: 0x5ec8f0,
    fx: 'drops',
    belt: 0,
    /** 조금만 들어도 성공(넘어지지 않게): 판정 하한 30도. 시범은 70도로 또렷하게 */
    pose: {
      legR: { raise: 70, fwd: 90, bend: 60 },
      armL: { raise: 30, fwd: 70, bend: 100 },
      armR: { raise: 30, fwd: 70, bend: 100 },
    },
    judge: [
      ['legR', 'raise', 40, 50],
      ['legR', 'fwd', 49, 60],
      STANDING,
      NO_SPIN,
    ],
    demo: [[0, 'rest'], [0.4, 'peak'], [1.4, 'peak'], [1.85, 'rest']],
  },
  {
    id: 'juchum',
    line: 'demoJuchum',
    hint: 'hintJuchum',
    icon: '🐴',
    color: 0x8fe07a,
    fx: 'ripple',
    belt: 0,
    /**
     * 두 다리를 벌리고 무릎을 굽힌다. 판정은 두 다리 벌림만 본다: 무릎 굽힘 각은 합성 노이즈만으로도
     * 쉬는 자세에서 40도까지 흔들려 가르는 힘이 없다. 디딤발이 곧은 차기와 겹치지 않게 다리는 26도부터
     */
    pose: {
      legL: { raise: 38, fwd: 20, bend: 45 },
      legR: { raise: 38, fwd: 20, bend: 45 },
      armL: GUARD,
      armR: GUARD,
    },
    judge: [
      ['legL', 'raise', 12, 40],
      ['legR', 'raise', 12, 40],
    ],
    demo: [[0, 'rest'], [0.45, 'peak'], [1.45, 'peak'], [1.9, 'rest']],
  },
  {
    id: 'manse',
    line: 'demoManse',
    hint: 'hintManse',
    icon: '🙌',
    color: 0xfff2b0,
    fx: 'flash',
    belt: 0,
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
    id: 'yeopchagi',
    line: 'demoYeopchagi',
    hint: 'hintYeopchagi',
    icon: '🌈',
    color: 0xc9a0ff,
    fx: 'rainbow',
    belt: 1,
    /** "다리를 옆으로 살짝": 판정 하한 28도. 앞차기와는 다리 방향(옆 ↔ 앞)으로 가른다 */
    pose: {
      legR: { raise: 55, fwd: 0, bend: 15 },
      armR: { raise: 45, fwd: 10, bend: 80 },
      armL: GUARD,
    },
    judge: [
      ['legR', 'raise', 27, 50],
      ['legR', 'fwd', 45, 40],
      STANDING,
      NO_SPIN,
    ],
    demo: [[0, 'rest'], [0.45, 'peak'], [1.45, 'peak'], [1.9, 'rest']],
  },
  {
    id: 'dollyeochagi',
    line: 'demoDollyeochagi',
    hint: 'hintDollyeochagi',
    icon: '🌀',
    color: 0xffa24d,
    fx: 'whirl',
    belt: 2,
    /** 한 다리 들고 몸 돌리기. 정식 판정(분류)은 둘 다, 목표일 때는 alt 중 하나만 확실해도 성공 (judge.js matchTarget) */
    pose: {
      turn: 60,
      legR: { raise: 60, fwd: 50, bend: 50 },
      armL: GUARD,
      armR: GUARD,
    },
    judge: [
      ['legR', 'raise', 30, 60],
      STANDING,
      ['spin', null, 28, 120],
    ],
    alt: [
      // 다리만 확실히 들었다 (방향 무관)
      [['legR', 'raise', 25, 60], STANDING],
      // 몸만 확실히 돌았다 (45도 이상)
      [['spin', null, 15, 120]],
    ],
    demo: [[0, 'rest'], [0.5, 'peak'], [1.45, 'peak'], [1.95, 'rest']],
  },
];

for (const m of MOVES_LIST) m.label = MOVE_LABELS[m.id];

export const MOVES = Object.fromEntries(MOVES_LIST.map((m) => [m.id, m]));
export const MOVE_IDS = MOVES_LIST.map((m) => m.id);

/** 첫 판 배우기 순서 (첫 동작 = 만세 기합, 기획서 §4) */
export const FIRST_ROUND = ['manse', 'jireugi', 'apchagi'];
/** 한 판에 배우는 동작 수 (인사는 매 판 시작·끝에 따로) */
export const ROUND_SIZE = 3;

/** 띠 순번(0 = 흰띠)에서 열린 동작 */
export function openMoveIds(belt) {
  return MOVES_LIST.filter((m) => m.belt <= belt).map((m) => m.id);
}

/* ---------- 자세 계산 ---------- */

function clonePose(p) {
  return {
    bow: p.bow || 0,
    turn: p.turn || 0,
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
    if (k === 'bow' || k === 'turn') out[k] = move.pose[k];
    else out[k] = { ...out[k], ...move.pose[k] };
  }
  return out;
}

export function mirrorPose(p) {
  return { bow: p.bow || 0, turn: -(p.turn || 0), armL: { ...p.armR }, armR: { ...p.armL }, legL: { ...p.legR }, legR: { ...p.legL } };
}

const MIRROR_LIMB = { armL: 'armR', armR: 'armL', legL: 'legR', legR: 'legL', bow: 'bow', spin: 'spin' };

/** 판정 검사의 좌우를 바꾼 것 (한 팔·한 다리 동작은 어느 쪽으로 해도 성공) */
export function mirrorChecks(checks) {
  return checks.map(([limb, key, lo, hi]) => [MIRROR_LIMB[limb], key, lo, hi]);
}

/** 판정 검사가 보는 값 (자세 형식 그대로 또는 'bow'·'spin') */
export function poseValue(pose, limb, key) {
  if (!pose) return null;
  if (limb === 'bow') return pose.bow;
  if (limb === 'spin') return pose.turn == null ? null : Math.abs(pose.turn);
  return pose[limb] ? pose[limb][key] : null;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpPose(a, b, t) {
  const out = { bow: lerp(a.bow || 0, b.bow || 0, t), turn: lerp(a.turn || 0, b.turn || 0, t) };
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
