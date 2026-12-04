/**
 * 합성 관절 좌표 생성기 — 동작 정의(moves.js 자세) → MediaPipe Pose Landmarker 형식 33점.
 * 판정 코드(games/taekwondo-dance/js/pose.js·judge.js)와 일부러 따로 둔다: 각도 → 좌표(정방향)만 여기서 계산한다.
 *
 * 몸 모델(4세 아이 근사, 미터) · 노이즈 크기는 추정값이다 (실측 기록 없음 — 사람이 iPad에서 관절 좌표를 받으면 보정).
 * 좌표 규약(MediaPipe와 같게): x 오른쪽(화면), y 아래, z 작을수록 카메라 쪽. world 는 엉덩이 가운데 원점.
 */

/** mulberry32 — seed 고정 난수 */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.gauss = () => {
    const u = Math.max(1e-9, next());
    const v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return next;
}

/** 4세 아이 근사 치수(미터) */
export const CHILD = {
  shoulderHalf: 0.13,
  hipHalf: 0.085,
  torso: 0.34,
  neckToNose: 0.17,
  upperArm: 0.18,
  forearm: 0.16,
  thigh: 0.25,
  shin: 0.24,
};

const D2R = Math.PI / 180;
const v = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** y축(세로) 회전 — 아이가 카메라를 살짝 비스듬히 보는 것 */
function yaw(p, deg) {
  const c = Math.cos(deg * D2R);
  const s = Math.sin(deg * D2R);
  return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]];
}

/** 몸통 숙임: 엉덩이 가운데를 축으로 위 방향(-y)을 앞(-z)으로 기울인다 */
function tilt(p, deg) {
  const c = Math.cos(deg * D2R);
  const s = Math.sin(deg * D2R);
  return [p[0], p[1] * c - p[2] * s, p[2] * c + p[1] * s];
}

/** 상체 관절 번호 (얼굴·어깨·팔·손) — 숙이면 같이 기운다 */
const UPPER = new Set([...Array(23).keys()]);

/**
 * 자세 → world 33점(미터). opts: { scale, yawDeg }
 * pose.bow(숙임)·pose.turn(몸 돌기, + = 배가 몸의 왼쪽으로)도 반영한다.
 * 몸 좌표계(카메라를 마주 봄): 몸의 왼쪽 = +x(화면 오른쪽), 위 = -y, 앞(배) = -z(카메라 쪽).
 */
export function poseToWorld(pose, { scale = 1, yawDeg = 0 } = {}) {
  const S = Object.fromEntries(Object.entries(CHILD).map(([k, val]) => [k, val * scale]));
  const lateral = v(1, 0, 0);
  const up = v(0, -1, 0);
  const fwd = v(0, 0, -1);
  const down = mul(up, -1);

  const limbDir = (p, side) => {
    const out = side === 'L' ? lateral : mul(lateral, -1);
    const r = p.raise * D2R;
    const f = p.fwd * D2R;
    return norm(add(mul(down, Math.cos(r)), mul(add(mul(out, Math.cos(f)), mul(fwd, Math.sin(f))), Math.sin(r))));
  };
  /** 아래 마디: 위 마디 방향에서 bend만큼, 팔은 앞(배) 쪽으로 다리는 뒤쪽으로 굽힌다 */
  const bendDir = (d, bendDeg, towardFront) => {
    const pref = towardFront ? fwd : mul(fwd, -1);
    let perp = sub(pref, mul(d, dot(pref, d)));
    if (Math.hypot(...perp) < 1e-3) perp = sub(up, mul(d, dot(up, d)));
    perp = norm(perp);
    const b = bendDeg * D2R;
    return norm(add(mul(d, Math.cos(b)), mul(perp, Math.sin(b))));
  };

  const hipL = mul(lateral, S.hipHalf);
  const hipR = mul(lateral, -S.hipHalf);
  const midS = mul(up, S.torso);
  const shL = add(midS, mul(lateral, S.shoulderHalf));
  const shR = add(midS, mul(lateral, -S.shoulderHalf));
  const nose = add(add(midS, mul(up, S.neckToNose)), mul(fwd, 0.05 * scale));

  const chain = (root, p, side, a, b, front) => {
    const d1 = limbDir(p, side);
    const mid = add(root, mul(d1, a));
    const end = add(mid, mul(bendDir(d1, p.bend, front), b));
    return [mid, end];
  };
  const [elL, wrL] = chain(shL, pose.armL, 'L', S.upperArm, S.forearm, true);
  const [elR, wrR] = chain(shR, pose.armR, 'R', S.upperArm, S.forearm, true);
  const [knL, anL] = chain(hipL, pose.legL, 'L', S.thigh, S.shin, false);
  const [knR, anR] = chain(hipR, pose.legR, 'R', S.thigh, S.shin, false);

  const pts = new Array(33);
  const bow = pose.bow || 0;
  // yaw(p, d)는 배 방향을 몸의 오른쪽으로 d만큼 돌린다 → turn은 -turn 으로
  const turn = -(pose.turn || 0);
  const put = (i, p) => {
    pts[i] = yaw(yaw(UPPER.has(i) ? tilt(p, bow) : p, turn), yawDeg);
  };
  // 얼굴(0~10)은 코 근처, 손(17~22)은 손목, 발(29~32)은 발목 근처 — 판정에는 쓰지 않는다
  for (let i = 0; i <= 10; i++) put(i, add(nose, v(((i % 3) - 1) * 0.03 * scale, -((i % 2) * 0.02) * scale, 0)));
  put(0, nose);
  put(11, shL); put(12, shR);
  put(13, elL); put(14, elR);
  put(15, wrL); put(16, wrR);
  for (const i of [17, 19, 21]) put(i, wrL);
  for (const i of [18, 20, 22]) put(i, wrR);
  put(23, hipL); put(24, hipR);
  put(25, knL); put(26, knR);
  put(27, anL); put(28, anR);
  put(29, anL); put(30, anR);
  put(31, add(anL, mul(fwd, 0.1 * scale))); put(32, add(anR, mul(fwd, 0.1 * scale)));
  return pts;
}

/**
 * world → 화면 정규화 좌표. 카메라가 distance(미터) 앞, 4:3 화면, 세로 화각 ≈ 50°.
 * 아이 키 ≈ 1m, 2m 거리면 화면 세로의 ≈ 55%.
 */
export function project(world, { distance = 2.0, aspect = 4 / 3, hipY = 0.56 } = {}) {
  const f = 1 / (2 * Math.tan(25 * D2R));
  return world.map((p) => {
    const depth = distance + p[2];
    return [0.5 + (p[0] * f) / depth / aspect, hipY + (p[1] * f) / depth, p[2] / distance];
  });
}

const round = (x) => Math.round(x * 1e4) / 1e4;

/**
 * 한 프레임(MediaPipe 결과 모양)을 만든다.
 * opts: { rand, noiseM(world 표준편차 m), noiseZ, distance, scale, yawDeg, hideLegs }
 */
export function frameFor(pose, opts = {}) {
  const { rand, noiseM = 0.012, noiseZ = 0.03, distance = 2.0, scale = 1, yawDeg = 0 } = opts;
  const g = rand ? rand.gauss : () => 0;
  const world = poseToWorld(pose, { scale, yawDeg }).map((p) => [p[0] + g() * noiseM, p[1] + g() * noiseM, p[2] + g() * noiseZ]);
  const image = project(world, { distance });
  const vis = (i, p) => {
    const off = p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1;
    if (off) return 0.08;
    return 0.9 + (rand ? rand() * 0.09 : 0.05);
  };
  const lm = image.map((p, i) => ({ x: round(p[0]), y: round(p[1]), z: round(p[2]), visibility: round(vis(i, p)) }));
  const wl = world.map((p, i) => ({ x: round(p[0]), y: round(p[1]), z: round(p[2]), visibility: lm[i].visibility }));
  return { landmarks: lm, worldLandmarks: wl };
}
