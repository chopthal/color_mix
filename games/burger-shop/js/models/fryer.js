/**
 * 세트 메뉴 1: 귀여운 매직 튀김기 (뜨거운 기름 위험 연출 없음 — 동글동글 황금 거품, 불꽃 없음).
 * 몸통(크림 법랑 + 민트 띠) · 황금빛 튀김 통(보글 거품) · 손잡이 달린 바구니(감자튀김) · 소금통 · 빨간 종이 봉투.
 * 바구니 drop(0~1) = 통 속으로 퐁당 · fries(0~1) = 하얀 감자 → 노릇노릇 · bag 안 튀김은 bagFries.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL } from '../config.js';
import { Batch, roundedBox, smooth, rng, mixHex } from '../geo.js';

export const FRYER = { w: 0.34, d: 0.3, h: 0.2 };

function friesBatch(n, seed, spread, h) {
  const b = new Batch();
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const len = 0.075 + r() * 0.04;
    const geo = new THREE.BoxGeometry(0.012, len, 0.012);
    b.add(geo, {
      pos: [(r() - 0.5) * spread[0], h + len / 2 - 0.01 + r() * 0.012, (r() - 0.5) * spread[1]],
      rot: [(r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5],
      colorFn: (c, p) => c.multiplyScalar(0.9 + 0.12 * smooth(0, 0.1, p.y)),
    });
  }
  return b;
}

export function buildFryer(M) {
  const group = new THREE.Group();
  const { w, d, h } = FRYER;
  const gloss = new Batch();
  const metal = new Batch();
  // 몸통 (크림 + 민트 띠 + 동그란 손잡이 둘)
  gloss.add(roundedBox(w, h, d, 0.05, 4), {
    pos: [0, h / 2, 0],
    color: PAL.cream,
    colorFn: (c, p) => c.multiplyScalar(0.84 + 0.16 * smooth(0, h, p.y)),
  });
  gloss.add(roundedBox(w + 0.006, 0.035, d + 0.006, 0.016, 2), { pos: [0, h * 0.42, 0], color: PAL.trim });
  for (const sx of [-1, 1]) {
    gloss.add(new THREE.TorusGeometry(0.028, 0.009, 8, 18, Math.PI), { pos: [sx * (w / 2 + 0.004), h * 0.75, 0], rot: [0, sx * Math.PI / 2, 0], color: PAL.trimDeep });
  }
  // 앞쪽 동그란 하트 램프 (그림, 글자 없음)
  gloss.add(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 24), { pos: [0, h * 0.2, d / 2 + 0.002], rot: [Math.PI / 2, 0, 0], color: PAL.awningA });
  // 통 테두리 (금속)
  metal.add(roundedBox(w - 0.05, 0.018, d - 0.05, 0.01, 2), { pos: [0, h + 0.001, 0], color: PAL.steel });
  // 황금빛 튀김 통 표면 (보글 거품은 따로)
  const oilGeo = new THREE.PlaneGeometry(w - 0.08, d - 0.08, 10, 8);
  oilGeo.rotateX(-Math.PI / 2);
  const oil = new Batch();
  oil.add(oilGeo, {
    pos: [0, h - 0.012, 0],
    colorFn: (c, p) => {
      const e = Math.max(Math.abs(p.x) / ((w - 0.08) / 2), Math.abs(p.z) / ((d - 0.08) / 2));
      mixHex(c, 0xffd27a, 0xe8a14a, smooth(0.4, 1, e));
    },
  });
  const body = [gloss.mesh(M.gloss), metal.mesh(M.metal, { cast: false }), oil.mesh(M.glow, { cast: false, receive: false })];
  for (const me of body) group.add(me);

  // 보글 거품: 작은 반구 인스턴스(1 드로우콜) — 둥글고 귀엽게
  const BUB = 14;
  const bubGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const bubMat = new THREE.MeshStandardMaterial({ color: 0xfff1c4, roughness: 0.25, transparent: true, opacity: 0.9 });
  const bubbles = new THREE.InstancedMesh(bubGeo, bubMat, BUB);
  bubbles.frustumCulled = false;
  const r = rng(31);
  const bub = [];
  for (let i = 0; i < BUB; i++) bub.push({ x: (r() - 0.5) * (w - 0.12), z: (r() - 0.5) * (d - 0.12), ph: r(), sp: 0.8 + r() * 0.8, s: 0.008 + r() * 0.01 });
  group.add(bubbles);

  // 바구니 (철망 느낌: 금속 테 + 촘촘한 띠) + 감자튀김 + 손잡이
  const basket = new THREE.Group();
  const bb = new Batch();
  const bw = 0.2;
  const bd = 0.16;
  const bh = 0.08;
  bb.add(roundedBox(bw, 0.008, bd, 0.004, 1), { pos: [0, 0.004, 0], color: PAL.steel });
  for (const sz of [-1, 1]) bb.add(roundedBox(bw, bh, 0.006, 0.003, 1), { pos: [0, bh / 2, sz * (bd / 2)], color: PAL.steel });
  for (const sx of [-1, 1]) bb.add(roundedBox(0.006, bh, bd, 0.003, 1), { pos: [sx * (bw / 2), bh / 2, 0], color: PAL.steel });
  for (let i = 1; i < 4; i++) bb.add(roundedBox(bw + 0.004, 0.006, bd + 0.004, 0.003, 1), { pos: [0, (bh * i) / 4, 0], color: 0xe6e8ea });
  // 손잡이 (민트 고무) → 앞으로
  bb.add(roundedBox(0.012, 0.012, 0.14, 0.005, 1), { pos: [0, bh, bd / 2 + 0.07], rot: [0.35, 0, 0], color: PAL.steel });
  bb.add(roundedBox(0.03, 0.03, 0.1, 0.014, 2), { pos: [0, bh + 0.04, bd / 2 + 0.15], rot: [0.35, 0, 0], color: PAL.trimDeep });
  basket.add(bb.mesh(M.metal, { cast: false }));
  const friesMat = new THREE.MeshStandardMaterial({ color: 0xfff2cf, roughness: 0.55, vertexColors: true });
  const fries = friesBatch(26, 4, [bw - 0.03, bd - 0.03], 0.004).mesh(friesMat, { cast: false });
  basket.add(fries);
  group.add(basket);
  const basketUp = new THREE.Vector3(0, h + 0.09, 0.0);
  const basketDown = new THREE.Vector3(0, h - 0.07, 0.0);
  basket.position.copy(basketUp);

  // 소금통 (오른쪽 앞) — 독립 오브젝트 (흔들기)
  const salt = new THREE.Group();
  const sb = new Batch();
  sb.add(new THREE.CylinderGeometry(0.032, 0.036, 0.09, 20), { pos: [0, 0.045, 0], color: 0xffffff });
  sb.add(new THREE.CylinderGeometry(0.034, 0.033, 0.018, 20), { pos: [0, 0.098, 0], color: PAL.steel });
  sb.add(new THREE.SphereGeometry(0.034, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [0, 0.106, 0], scale: [1, 0.6, 1], color: PAL.steel });
  sb.add(new THREE.CylinderGeometry(0.0335, 0.0335, 0.02, 20), { pos: [0, 0.045, 0], color: 0x9fc6ea });
  salt.add(sb.mesh(M.gloss, { cast: false }));
  salt.position.set(w / 2 + 0.08, 0, d / 2 - 0.02);
  salt.userData.home = salt.position.clone();
  group.add(salt);

  // 종이 봉투 (빨강 + 크림 띠) + 봉투 속 튀김 — 처음엔 숨김
  const bag = new THREE.Group();
  const pb = new Batch();
  const BW = 0.1;
  const BD = 0.065;
  const BH = 0.1;
  const prof = new THREE.BoxGeometry(BW, BH, BD, 4, 4, 2);
  const pp = prof.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const y = pp.getY(i);
    const k = 0.82 + 0.18 * smooth(-BH / 2, BH / 2, y); // 아래가 살짝 좁은 컵 모양
    pp.setX(i, pp.getX(i) * k);
    pp.setZ(i, pp.getZ(i) * k);
  }
  prof.computeVertexNormals();
  pb.add(prof, { pos: [0, BH / 2, 0], color: PAL.awningA, colorFn: (c, p) => (p.y > BH * 0.38 && p.y < BH * 0.62 ? c.setHex(PAL.cream) : c) });
  bag.add(pb.mesh(M.paint, { cast: false }));
  const bagFriesMat = new THREE.MeshStandardMaterial({ color: 0xf3b54a, roughness: 0.5, vertexColors: true });
  const bagFries = friesBatch(16, 9, [BW * 0.7, BD * 0.6], BH * 0.45).mesh(bagFriesMat, { cast: false });
  bag.add(bagFries);
  bag.visible = false;
  const bagSpot = new THREE.Vector3(-w / 2 - 0.1, 0, d / 2 - 0.02);
  bag.position.copy(bagSpot);
  group.add(bag);

  const geos = [];
  group.traverse((o) => o.isMesh && geos.push(o.geometry));

  const api = {
    group,
    basket,
    salt,
    bag,
    bagSpot,
    friesMat,
    level: 0, // 보글 세기
    drop: 0,
    raw: new THREE.Color(0xfff2cf),
    cooked: new THREE.Color(0xf0a93a),
    hitLocal: new THREE.Box3(new THREE.Vector3(-w / 2 - 0.02, 0, -d / 2 - 0.02), new THREE.Vector3(w / 2 + 0.02, h + 0.22, d / 2 + 0.2)),
    saltLocal: new THREE.Box3(new THREE.Vector3(-0.06, 0, -0.06), new THREE.Vector3(0.06, 0.16, 0.07)),
    setDrop(v) {
      api.drop = v;
      basket.position.lerpVectors(basketUp, basketDown, v);
    },
    setCook(v) {
      friesMat.color.copy(api.raw).lerp(api.cooked, v);
    },
    reset() {
      api.setDrop(0);
      api.setCook(0);
      fries.visible = true;
      bag.visible = false;
      bag.scale.setScalar(1);
      bag.position.copy(bagSpot);
      bag.rotation.set(0, 0, 0);
      group.attach(bag);
      bag.position.copy(bagSpot);
      salt.position.copy(salt.userData.home);
      salt.rotation.set(0, 0, 0);
      api.level = 0;
    },
    fries,
    hitBox(out) {
      return out.copy(api.hitLocal).applyMatrix4(group.matrixWorld);
    },
    saltBox(out) {
      return out.copy(api.saltLocal).applyMatrix4(salt.matrixWorld);
    },
    update(t) {
      const m = new THREE.Matrix4();
      const lv = api.level;
      bubbles.visible = lv > 0.02;
      if (!bubbles.visible) return;
      for (let i = 0; i < BUB; i++) {
        const b = bub[i];
        const life = (t * b.sp + b.ph) % 1;
        const s = b.s * Math.sin(life * Math.PI) * (0.4 + 0.6 * lv) * (i < BUB * lv + 2 ? 1 : 0);
        m.makeScale(Math.max(1e-4, s), Math.max(1e-4, s * 0.8), Math.max(1e-4, s));
        m.setPosition(b.x, h - 0.012, b.z);
        bubbles.setMatrixAt(i, m);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    },
  };
  return api;
}
