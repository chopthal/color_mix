/**
 * 카메라 관절 좌표 → 관절 각도(moves.js의 자세 형식) + 몸이 얼마나 잡혔는지.
 * 순수 모듈 (브라우저·node 판정 테스트 공용). 좌표 생성(fixture)은 tools/taekwondo/synth.mjs 가 따로 한다.
 *
 * 입력은 MediaPipe Pose Landmarker 결과 한 사람 분:
 *   image: 33개 { x, y, z, visibility } — 화면 정규화 좌표(0~1, y 아래로)
 *   world: 33개 { x, y, z, visibility } — 엉덩이 가운데 원점, 미터, y 아래로, z 작을수록 카메라 쪽
 * 각도는 3D world 좌표로 잰다(앞으로 뻗은 팔·무릎도 각도가 줄지 않게). 각도는 몸 크기와 무관하고,
 * 거리 값(손목 높이 등)은 어깨 폭으로 나눠 아이 몸 비율에 맞춘다.
 */

export const LM = {
  nose: 0,
  shoulderL: 11, shoulderR: 12,
  elbowL: 13, elbowR: 14,
  wristL: 15, wristR: 16,
  hipL: 23, hipR: 24,
  kneeL: 25, kneeR: 26,
  ankleL: 27, ankleR: 28,
};

/** 필터·각도에 쓰는 관절 번호 */
export const TRACKED = Object.values(LM);

const LIMB_POINTS = {
  armL: ['shoulderL', 'elbowL', 'wristL'],
  armR: ['shoulderR', 'elbowR', 'wristR'],
  legL: ['hipL', 'kneeL', 'ankleL'],
  legR: ['hipR', 'kneeR', 'ankleR'],
};

const VIS_MIN = 0.5;
const EDGE = 0.02;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const DEG = 180 / Math.PI;
const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * DEG;

const P = (arr, name) => {
  const p = arr[LM[name]];
  return [p.x, p.y, p.z];
};

/** 관절 하나가 잡혔나: 신뢰도 + 화면 안 */
function seen(image, name) {
  const p = image[LM[name]];
  if (!p) return false;
  const v = p.visibility == null ? 1 : p.visibility;
  return v >= VIS_MIN && p.x >= -EDGE && p.x <= 1 + EDGE && p.y >= -EDGE && p.y <= 1 + EDGE;
}

/**
 * 몸이 얼마나 잡혔나.
 *   full    — 어깨·엉덩이·팔다리 전부 (무대에 선 상태)
 *   partial — 어깨는 보이는데 다리 등 일부가 안 보임 (너무 가까움 → "뒤로 콩콩")
 *   none    — 사람 없음
 */
export function bodyStatus(image) {
  if (!image || !image.length) return { body: 'none', limbs: { armL: false, armR: false, legL: false, legR: false, core: false } };
  const limbs = {};
  for (const [limb, pts] of Object.entries(LIMB_POINTS)) limbs[limb] = pts.every((n) => seen(image, n));
  const core = ['shoulderL', 'shoulderR', 'hipL', 'hipR'].every((n) => seen(image, n));
  const shoulders = seen(image, 'shoulderL') && seen(image, 'shoulderR');
  limbs.core = core;
  let body = 'none';
  if (core && limbs.armL && limbs.armR && limbs.legL && limbs.legR) body = 'full';
  else if (shoulders) body = 'partial';
  return { body, limbs };
}

/** 몸통 좌표계: lateral = 몸의 왼쪽, up = 머리 쪽, forward = 배가 향하는 쪽 */
export function bodyFrame(world) {
  const sL = P(world, 'shoulderL');
  const sR = P(world, 'shoulderR');
  const hL = P(world, 'hipL');
  const hR = P(world, 'hipR');
  const lateral = norm(add(sub(sL, sR), sub(hL, hR)));
  const midS = mul(add(sL, sR), 0.5);
  const midH = mul(add(hL, hR), 0.5);
  let up = sub(midS, midH);
  up = norm(sub(up, mul(lateral, dot(up, lateral))));
  const forward = norm(cross(lateral, up));
  const shoulderW = len(sub(sL, sR)) || 1e-6;
  return { lateral, up, forward, midS, midH, shoulderW };
}

/**
 * 다리 좌표계: 엉덩이 좌우 + 카메라의 위(-y). 다리는 숙임과 상관없이 선 몸 기준으로 잰다
 * (캐릭터도 다리가 숙이지 않는 골반에 붙어 있다, rig.js). 카메라가 기울면 그만큼 다리가 든 것처럼 보인다.
 */
export function legFrame(world) {
  const hL = P(world, 'hipL');
  const hR = P(world, 'hipR');
  const up = [0, -1, 0];
  let lateral = sub(hL, hR);
  lateral = norm(sub(lateral, mul(up, dot(lateral, up))));
  const forward = norm(cross(lateral, up));
  return { lateral, up, forward };
}

/** 한 팔·다리의 raise/fwd/bend (moves.js 정의와 같은 뜻) */
function limbAngles(world, frame, limb) {
  const [a, b, c] = LIMB_POINTS[limb].map((n) => P(world, n));
  const upper = sub(b, a);
  const lower = sub(c, b);
  const down = mul(frame.up, -1);
  const raise = angleBetween(upper, down);
  const out = limb.endsWith('L') ? frame.lateral : mul(frame.lateral, -1);
  const h = sub(upper, mul(frame.up, dot(upper, frame.up)));
  let fwd = 0;
  if (len(h) > 1e-4) fwd = Math.atan2(dot(h, frame.forward), dot(h, out)) * DEG;
  const bend = angleBetween(upper, lower);
  return { raise, fwd, bend };
}

/**
 * 관절 좌표 한 프레임 → { pose, body, limbs, features }.
 * features 는 디버그 표시용 (어깨 폭으로 나눈 손목·무릎 높이 포함).
 */
export function analyze(image, world) {
  const status = bodyStatus(image);
  if (status.body === 'none' || !world || !world.length) return { ...status, pose: null, features: null };
  const frame = bodyFrame(world);
  const pose = { bow: 0, turn: 0, armL: null, armR: null, legL: null, legR: null };
  const legs = legFrame(world);
  for (const limb of Object.keys(LIMB_POINTS)) pose[limb] = limbAngles(world, limb.startsWith('leg') ? legs : frame, limb);
  // 숙임: 몸통 위 방향이 카메라 쪽(-z)으로 기운 각
  pose.bow = Math.atan2(-frame.up[2], -frame.up[1]) * DEG;
  // 돌기: 배가 향하는 쪽이 카메라 방향(-z)에서 몸의 왼쪽(정면일 때 +x)으로 돈 각
  pose.turn = Math.atan2(frame.forward[0], -frame.forward[2]) * DEG;
  const rel = (name, base) => dot(sub(P(world, name), base), frame.up) / frame.shoulderW;
  const features = {
    shoulderW: frame.shoulderW,
    wristL: rel('wristL', P(world, 'shoulderL')),
    wristR: rel('wristR', P(world, 'shoulderR')),
    kneeL: rel('kneeL', P(world, 'hipL')),
    kneeR: rel('kneeR', P(world, 'hipR')),
  };
  return { ...status, pose, features };
}

/* ---------- One Euro 필터 (Casiez et al., CHI 2012) ---------- */

class LowPass {
  constructor() {
    this.y = null;
  }
  filter(x, a) {
    this.y = this.y == null ? x : a * x + (1 - a) * this.y;
    return this.y;
  }
}

const alpha = (cutoff, dt) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuro {
  constructor({ minCutoff = 1.5, beta = 0.8, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.x = new LowPass();
    this.dx = new LowPass();
    this.prev = null;
    this.t = null;
  }
  reset() {
    this.x = new LowPass();
    this.dx = new LowPass();
    this.prev = null;
    this.t = null;
  }
  filter(value, tSec) {
    if (this.t == null) {
      this.t = tSec;
      this.prev = value;
      this.dx.filter(0, 1);
      return this.x.filter(value, 1);
    }
    const dt = Math.max(1e-3, tSec - this.t);
    this.t = tSec;
    const d = (value - this.prev) / dt;
    this.prev = value;
    const ed = this.dx.filter(d, alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(ed);
    return this.x.filter(value, alpha(cutoff, dt));
  }
}

/** 쓰는 관절의 world·image 좌표를 One Euro로 거른다. 몸이 사라지면 초기화 */
export class LandmarkSmoother {
  constructor(opts) {
    this.opts = opts;
    this.filters = new Map();
  }
  reset() {
    this.filters.clear();
  }
  _f(key) {
    let f = this.filters.get(key);
    if (!f) {
      f = new OneEuro(this.opts);
      this.filters.set(key, f);
    }
    return f;
  }
  smooth(list, tag, tSec) {
    if (!list) return list;
    const out = list.slice();
    for (const i of TRACKED) {
      const p = list[i];
      if (!p) continue;
      out[i] = {
        x: this._f(`${tag}${i}x`).filter(p.x, tSec),
        y: this._f(`${tag}${i}y`).filter(p.y, tSec),
        z: this._f(`${tag}${i}z`).filter(p.z, tSec),
        visibility: p.visibility,
      };
    }
    return out;
  }
}
