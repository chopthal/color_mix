/**
 * 음식 코드 모델링: 깨빵(위·아래, 깨 = InstancedMesh) · 패티(굽기 셰이더) · 녹는 치즈(정점 변형) · 양상추 · 토마토.
 * 모든 재료 메시는 바닥 중심이 원점(y=0) → 쌓기 높이 계산이 단순. 버티컬 슬라이스에서 재료가 날아와 얹히는 단위.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL } from '../config.js';
import { lathe, fixLatheSeam, paint, mixHex, noise3, rng, smooth, clamp } from '../geo.js';
import { pattyMaterial } from '../materials.js';

export const DIM = {
  bunR: 0.138,
  bunTopBase: 0.022,
  bunTopDome: 0.078,
  bunBotH: 0.05,
  pattyR: 0.132,
  pattyH: 0.036,
  cheese: 0.27,
  cheeseT: 0.009,
  tomatoR: 0.066,
  tomatoH: 0.016,
  lettuceR: 0.152,
};

/** 각 층의 쌓기 두께 (다음 재료가 얹힐 높이) */
export const STACK_H = {
  bunBottom: DIM.bunBotH,
  patty: DIM.pattyH + 0.002,
  cheese: 0.006,
  tomato: DIM.tomatoH,
  lettuce: 0.012,
  bunTop: DIM.bunTopBase + DIM.bunTopDome,
  rbunBottom: DIM.bunBotH,
  rbunTop: DIM.bunTopBase + DIM.bunTopDome,
};

/** 윗빵(일반·무지개) — 이게 얹히면 버거 완성 */
export const isTop = (k) => k === 'bunTop' || k === 'rbunTop';
export const isBun = (k) => k === 'bunTop' || k === 'bunBottom' || k === 'rbunTop' || k === 'rbunBottom';

/** 무지개 빵 띠 색 (파스텔, 과포화 금지) */
const RAINBOW = [0xef8f8f, 0xf6b26b, 0xf5d76e, 0x9fd38a, 0x8ec3ea, 0xb79ce3];
const _rc = new THREE.Color();
function rainbowAt(out, x) {
  const t = clamp((x / DIM.bunR) * 0.5 + 0.5, 0, 0.999) * RAINBOW.length;
  const i = Math.floor(t);
  const f = t - i;
  out.setHex(RAINBOW[i]);
  if (f > 0.85 && i < RAINBOW.length - 1) out.lerp(_rc.setHex(RAINBOW[i + 1]), (f - 0.85) / 0.15 * 0.5);
  return out;
}
function rainbowGeo(key, base) {
  if (cache[key]) return cache[key];
  const g = base.clone();
  paint(g, (c, x, y, z, nx, ny) => {
    rainbowAt(c, x * 0.8 + z * 0.35);
    if (ny < -0.6 && y < 0.008) c.lerp(_c2.setHex(0xfff1df), 0.6);
    c.multiplyScalar(0.92 + 0.12 * noise3(x * 40, y * 40, z * 40));
  });
  cache[key] = g;
  return g;
}

const cache = {};
const _c2 = new THREE.Color();

/** 윗빵 돔 높이 함수 (rr = r/R) */
export function bunTopY(rr) {
  rr = clamp(rr, 0, 1);
  return DIM.bunTopBase + DIM.bunTopDome * Math.pow(1 - Math.pow(rr, 2.3), 0.55);
}

function topBunGeo() {
  if (cache.bunTop) return cache.bunTop;
  const R = DIM.bunR;
  const b = DIM.bunTopBase;
  const pts = [
    [0, 0.005],
    [R * 0.55, 0.001],
    [R * 0.86, 0.0],
    [R * 0.95, 0.003],
    [R * 0.99, 0.009],
    [R * 1.0, b * 0.65],
  ];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const rr = 0.995 * (1 - i / N);
    pts.push([R * rr, bunTopY(rr)]);
  }
  const segs = 56;
  const g = lathe(pts, segs);
  fixLatheSeam(g, pts.length, segs);
  // 손으로 빚은 듯 살짝 울퉁불퉁
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-5) continue;
    const a = Math.atan2(z, x);
    const k = 1 + 0.025 * (noise3(Math.cos(a) * 1.6 + 3, Math.sin(a) * 1.6, y * 9) - 0.5) * 2;
    p.setX(i, x * k);
    p.setZ(i, z * k);
    if (y > b) p.setY(i, y + 0.004 * (noise3(x * 22, z * 22, 1) - 0.5));
  }
  g.computeVertexNormals();
  fixLatheSeam(g, pts.length, segs);
  paint(g, (c, x, y, z, nx, ny) => {
    const r = Math.hypot(x, z) / R;
    if (ny < -0.6 && y < 0.008) {
      mixHex(c, PAL.bunUnder, PAL.bunBand, smooth(0.8, 1.0, r));
      return;
    }
    const t = clamp((y - b * 0.5) / DIM.bunTopDome, 0, 1);
    mixHex(c, PAL.bunBand, PAL.bunSide, smooth(0.0, 0.35, t));
    _c2.setHex(PAL.bunTop);
    c.lerp(_c2, smooth(0.3, 1.0, t) * 0.85);
    const n = noise3(x * 40, y * 40, z * 40);
    c.multiplyScalar(0.93 + 0.12 * n);
  });
  cache.bunTop = g;
  return g;
}

function bottomBunGeo() {
  if (cache.bunBottom) return cache.bunBottom;
  const R = DIM.bunR * 0.985;
  const H = DIM.bunBotH;
  const pts = [
    [0, 0],
    [R * 0.88, 0],
    [R * 0.97, 0.005],
    [R, 0.018],
    [R * 0.995, 0.032],
    [R * 0.975, 0.042],
    [R * 0.95, H - 0.002],
    [R * 0.935, H],
    [R * 0.9, H + 0.0005],
    [R * 0.5, H + 0.001],
    [0, H + 0.001],
  ];
  const segs = 56;
  const g = lathe(pts, segs);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const y = p.getY(i);
    const r = Math.hypot(x, z);
    if (r < 1e-5) continue;
    const a = Math.atan2(z, x);
    const k = 1 + 0.02 * (noise3(Math.cos(a) * 1.6 + 9, Math.sin(a) * 1.6, y * 9) - 0.5) * 2;
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  fixLatheSeam(g, pts.length, segs);
  paint(g, (c, x, y, z, nx, ny) => {
    const r = Math.hypot(x, z) / R;
    if (ny > 0.7 && y > H - 0.003) {
      mixHex(c, PAL.bunCrumb, PAL.bunBand, smooth(0.82, 0.97, r));
      c.multiplyScalar(0.96 + 0.08 * noise3(x * 70, 1, z * 70));
      return;
    }
    mixHex(c, PAL.bunSide, PAL.bunBand, smooth(0.015, 0.045, y));
    if (ny < -0.6) mixHex(c, PAL.bunSide, PAL.bunUnder, 0.3);
    c.multiplyScalar(0.94 + 0.1 * noise3(x * 40, y * 40, z * 40));
  });
  cache.bunBottom = g;
  return g;
}

function pattyGeo(seed = 1) {
  const key = 'patty' + seed;
  if (cache[key]) return cache[key];
  const R = DIM.pattyR;
  const H = DIM.pattyH;
  const pts = [
    [0, 0],
    [R * 0.7, 0],
    [R * 0.9, 0.001],
    [R * 0.97, 0.006],
    [R, 0.015],
    [R * 0.995, 0.023],
    [R * 0.97, 0.031],
    [R * 0.9, H - 0.001],
    [R * 0.6, H + 0.001],
    [R * 0.3, H + 0.002],
    [0, H + 0.002],
  ];
  const segs = 48;
  const g = lathe(pts, segs);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 1e-5) {
      const a = Math.atan2(z, x);
      const k = 1 + 0.06 * (noise3(Math.cos(a) * 2.4 + seed * 5, Math.sin(a) * 2.4, y * 40) - 0.5) * 2;
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    if (y > H * 0.6) p.setY(i, y + 0.006 * (noise3(x * 30 + seed, z * 30, 2) - 0.5));
    if (y < 0.002) p.setY(i, y - 0.002 * noise3(x * 30, z * 30, seed));
  }
  g.computeVertexNormals();
  fixLatheSeam(g, pts.length, segs);
  cache[key] = g;
  return g;
}

function tomatoGeo() {
  if (cache.tomato) return cache.tomato;
  const R = DIM.tomatoR;
  const H = DIM.tomatoH;
  const rings = [0, 0.15, 0.3, 0.45, 0.58, 0.7, 0.8, 0.88, 0.93];
  const pts = [[0, 0], [R * 0.9, 0], [R * 0.98, H * 0.2], [R, H * 0.5], [R * 0.98, H * 0.82], [R * 0.95, H]];
  for (let i = rings.length - 1; i >= 0; i--) pts.push([R * rings[i] * 0.99, H + (i === 0 ? 0.0006 : 0)]);
  const segs = 60;
  const g = lathe(pts, segs);
  paint(g, (c, x, y, z, nx, ny) => {
    const r = Math.hypot(x, z) / R;
    if (ny < 0.5 || r > 0.9) {
      c.setHex(PAL.tomatoSkin);
      return;
    }
    const a = Math.atan2(z, x);
    const lobe = Math.cos(a * 5 + 0.4);
    mixHex(c, PAL.tomatoFlesh, PAL.tomatoSkin, smooth(0.78, 0.9, r));
    // 씨방 (젤리 + 씨)
    const inLobe = smooth(0.25, 0.6, lobe) * smooth(0.18, 0.3, r) * (1 - smooth(0.62, 0.74, r));
    _c2.setHex(PAL.tomatoJelly);
    c.lerp(_c2, inLobe * 0.85);
    if (r < 0.16) mixHex(c, PAL.tomatoFlesh, PAL.tomatoJelly, 0.35);
  });
  cache.tomato = g;
  return g;
}

/** 프릴 양상추 잎 (폴라 그리드, 양면) */
function lettuceGeo(seed = 1) {
  const key = 'lettuce' + seed;
  if (cache[key]) return cache[key];
  const R = DIM.lettuceR;
  const RINGS = 8;
  const SEG = 72;
  const pos = [];
  const idx = [];
  const uv = [];
  const r0 = rng(seed);
  const ph = r0() * 6.28;
  pos.push(0, 0.004, 0);
  uv.push(0.5, 0.5);
  for (let i = 1; i <= RINGS; i++) {
    const t = i / RINGS;
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const edge = 1 + 0.08 * Math.sin(a * 5 + ph) + 0.06 * (noise3(ca * 2 + seed, sa * 2, 0) - 0.5) * 2;
      const r = R * t * edge;
      let y = 0.004 + 0.004 * t;
      y += 0.011 * Math.pow(t, 2.2) * Math.sin(a * 11 + ph + 2 * noise3(ca * 3, sa * 3, seed));
      y += 0.006 * Math.pow(t, 4) * Math.sin(a * 27 + ph * 2);
      y -= 0.006 * Math.pow(t, 3) * (0.5 + 0.5 * Math.sin(a * 3 + ph));
      pos.push(r * ca, y, r * sa);
      uv.push(0.5 + 0.5 * t * ca, 0.5 + 0.5 * t * sa);
    }
  }
  for (let j = 0; j < SEG; j++) idx.push(0, 1 + ((j + 1) % SEG), 1 + j);
  for (let i = 1; i < RINGS; i++) {
    const a0 = 1 + (i - 1) * SEG;
    const b0 = 1 + i * SEG;
    for (let j = 0; j < SEG; j++) {
      const j1 = (j + 1) % SEG;
      idx.push(a0 + j, a0 + j1, b0 + j);
      idx.push(a0 + j1, b0 + j1, b0 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 위를 보게 (감기 방향 → 위 법선)
  const n = g.attributes.normal;
  if (n.getY(0) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  paint(g, (c, x, y, z) => {
    const t = Math.hypot(x, z) / R;
    mixHex(c, PAL.lettuceIn, PAL.lettuceOut, smooth(0.2, 1.0, t));
    // 잎맥
    const a = Math.atan2(z, x);
    const vein = Math.pow(Math.abs(Math.cos(a * 4 + ph)), 40) * smooth(0.15, 0.6, t);
    _c2.setHex(0xe9f3b4);
    c.lerp(_c2, vein * 0.6);
  });
  cache[key] = g;
  return g;
}

function cheeseBaseGeo() {
  const S = DIM.cheese;
  const g = new THREE.BoxGeometry(S, DIM.cheeseT, S, 26, 1, 26);
  g.translate(0, DIM.cheeseT / 2, 0);
  g.userData.base = g.attributes.position.array.slice();
  return g;
}

/**
 * 치즈 녹기(정점 변형): amount 0 = 납작한 정사각, 1 = 패티 가장자리를 따라 흘러내림.
 * support = 받치는 면 반경. 가장자리 밖 부분을 경첩처럼 아래로 굽히고, 몇 군데는 방울처럼 더 늘어뜨린다.
 */
export function meltCheese(g, amount, support = DIM.pattyR * 0.98, seed = 1) {
  const base = g.userData.base;
  const p = g.attributes.position;
  const T = DIM.cheeseT;
  for (let i = 0; i < p.count; i++) {
    const x = base[i * 3];
    const y = base[i * 3 + 1];
    const z = base[i * 3 + 2];
    const rho = Math.hypot(x, z) || 1e-6;
    const over = Math.max(0, rho - support);
    const a = Math.atan2(z, x);
    // 살짝 둥근 돔(패티 윗면 따라)
    let yy = y - amount * 0.004 * Math.pow(rho / support, 2);
    let rr = rho;
    if (over > 0) {
      const phi = amount * Math.min(over * 34, 1.45);
      const t = y - T / 2;
      rr = support + over * Math.cos(phi) + t * Math.sin(phi);
      yy = T / 2 + t * Math.cos(phi) - over * Math.sin(phi) - amount * 0.004;
      // 방울 늘어짐
      const drip = Math.pow(Math.max(0, Math.sin(a * 3 + seed * 1.7)), 6) + 0.6 * Math.pow(Math.max(0, Math.sin(a * 5 + seed)), 10);
      yy -= amount * 0.026 * drip * smooth(0.0, 0.03, over);
      rr -= amount * 0.004 * drip * smooth(0.0, 0.03, over);
    }
    p.setXYZ(i, (x / rho) * rr, yy, (z / rho) * rr);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}

/* ---------- 깨 (인스턴스) ---------- */

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _nv = new THREE.Vector3();
const _pv = new THREE.Vector3();
const _sv = new THREE.Vector3();

/** 깨 자리(윗빵 로컬 행렬 목록) — 인스턴스·배치 공용 */
export function sesameMatrices(count = 34, seed = 3) {
  const r = rng(seed);
  const R = DIM.bunR;
  const placed = [];
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < 2000) {
    const rr = Math.sqrt(r()) * 0.84;
    const a = r() * Math.PI * 2;
    const x = Math.cos(a) * rr * R;
    const z = Math.sin(a) * rr * R;
    if (placed.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 0.0185 ** 2)) continue;
    placed.push([x, z]);
    const y = bunTopY(rr);
    const dy = (bunTopY(rr + 0.01) - bunTopY(Math.max(0, rr - 0.01))) / (0.02 * R);
    _nv.set(-dy * Math.cos(a), 1, -dy * Math.sin(a)).normalize();
    _q.setFromUnitVectors(_up, _nv);
    _q2.setFromAxisAngle(_up, r() * Math.PI * 2);
    _q.multiply(_q2);
    _pv.set(x, y + 0.0005, z);
    _sv.set(0.0062, 0.0026, 0.0034);
    out.push(new THREE.Matrix4().compose(_pv, _q, _sv));
  }
  return out;
}

export function seedGeo() {
  if (!cache.seedGeo) cache.seedGeo = new THREE.SphereGeometry(1, 8, 6);
  return cache.seedGeo;
}

export function topBunGeometry(rainbow = false) {
  return rainbow ? rainbowGeo('rbunTop', topBunGeo()) : topBunGeo();
}

export function pattyGeometry(seed = 1) {
  return pattyGeo(seed);
}

export function bottomBunGeometry() {
  return bottomBunGeo();
}

export function lettuceGeometry(seed = 1) {
  return lettuceGeo(seed);
}

export function tomatoGeometry() {
  return tomatoGeo();
}

function sesameMesh(mat, count = 34, seed = 3) {
  const ms = sesameMatrices(count, seed);
  const im = new THREE.InstancedMesh(seedGeo(), mat, ms.length);
  ms.forEach((m, i) => im.setMatrixAt(i, m));
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

/** 재료 반경 (치즈가 녹아 흘러내릴 받침 반경 등) */
export const RADIUS = {
  bunBottom: DIM.bunR * 0.97,
  bunTop: DIM.bunR,
  patty: DIM.pattyR,
  cheese: DIM.pattyR,
  lettuce: DIM.lettuceR * 0.9,
  tomato: DIM.tomatoR * 1.7,
  rbunBottom: DIM.bunR * 0.97,
  rbunTop: DIM.bunR,
};

/* ---------- 재료 메시 팩토리 ---------- */

/** kind별 재료 오브젝트 생성. opts: { cook, melt, seed } */
export function makeIngredient(M, kind, opts = {}) {
  const seed = opts.seed ?? 1;
  let obj;
  if (kind === 'bunTop' || kind === 'rbunTop') {
    obj = new THREE.Group();
    const bun = new THREE.Mesh(kind === 'rbunTop' ? rainbowGeo('rbunTop', topBunGeo()) : topBunGeo(), M.bun);
    bun.castShadow = bun.receiveShadow = true;
    obj.add(bun);
    const ses = sesameMesh(M.sesame, opts.seeds ?? 34, seed + 3);
    ses.userData.own = true;
    obj.add(ses);
  } else if (kind === 'bunBottom') {
    obj = new THREE.Mesh(bottomBunGeo(), M.bun);
  } else if (kind === 'rbunBottom') {
    obj = new THREE.Mesh(rainbowGeo('rbunBottom', bottomBunGeo()), M.bun);
  } else if (kind === 'patty') {
    const mat = pattyMaterial({
      cookTop: opts.cookTop ?? opts.cook ?? 1,
      cookBot: opts.cookBot ?? opts.cook ?? 1,
      sizzle: opts.sizzle ?? 0,
      H: DIM.pattyH,
      R: DIM.pattyR,
    });
    obj = new THREE.Mesh(pattyGeo(seed), mat);
    obj.userData.cook = mat.userData.u;
    obj.userData.ownMat = true;
  } else if (kind === 'cheese') {
    const g = cheeseBaseGeo();
    meltCheese(g, opts.melt ?? 1, opts.support, seed);
    obj = new THREE.Mesh(g, M.cheese);
    obj.userData.ownGeo = true;
    obj.userData.melt = (t) => meltCheese(g, t, opts.support, seed);
  } else if (kind === 'lettuce') {
    obj = new THREE.Mesh(lettuceGeo(seed), M.lettuce);
  } else if (kind === 'tomato') {
    obj = new THREE.Group();
    const t1 = new THREE.Mesh(tomatoGeo(), M.tomato);
    const t2 = new THREE.Mesh(tomatoGeo(), M.tomato);
    t1.position.set(-0.052, 0, 0.012);
    t2.position.set(0.054, 0.002, -0.01);
    t1.rotation.set(0.02, 0.4, -0.04);
    t2.rotation.set(-0.03, 1.3, 0.05);
    obj.add(t1, t2);
  } else {
    throw new Error('unknown ingredient ' + kind);
  }
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  obj.userData.kind = kind;
  return obj;
}

/**
 * 재료·버거 해제: 재료마다 따로 만든 것(치즈 정점 변형 지오메트리, 패티 굽기 재질, 깨 인스턴스, 소스 선)만 dispose.
 * 공유 캐시 지오메트리(빵·패티·잎·토마토)와 공용 재질은 그대로 둔다.
 */
export function disposeFood(root) {
  if (!root) return;
  root.removeFromParent();
  root.traverse((o) => {
    if (o.userData.ownGeo && o.geometry) o.geometry.dispose();
    if (o.userData.ownMat && o.material) o.material.dispose();
    if (o.isInstancedMesh && o.userData.own) o.dispose();
  });
}

/**
 * 버거 쌓기: layers = 아래→위 재료 이름. 각 층 살짝 비틀어 손으로 쌓은 느낌.
 * 반환 group.userData.layers = [{ kind, obj, y }] (게임플레이에서 위에 얹기·되돌리기용)
 */
export function buildBurger(M, layers, seed = 1) {
  const g = new THREE.Group();
  const r = rng(seed * 31 + 7);
  let y = 0;
  const list = [];
  layers.forEach((kind, i) => {
    const o = makeIngredient(M, kind, { seed: seed + i, cook: 1, melt: 1 });
    o.position.set((r() - 0.5) * 0.008, y, (r() - 0.5) * 0.008);
    o.rotation.y = r() * Math.PI * 2;
    if (kind !== 'bunBottom') {
      o.rotation.x = (r() - 0.5) * 0.04;
      o.rotation.z = (r() - 0.5) * 0.04;
    }
    g.add(o);
    list.push({ kind, obj: o, y });
    y += STACK_H[kind];
  });
  g.userData.layers = list;
  g.userData.height = y;
  return g;
}
