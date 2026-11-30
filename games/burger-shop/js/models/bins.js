/**
 * 재료통(미리 썰린 재료, 칼 없음) + 소스병.
 * 통 하나 = 독립 오브젝트(Bin): 정면을 보는 큼직한 통 · 재료색 테두리 · 앞면 그림 라벨 · 카메라 쪽으로 기울여 담은 내용물.
 * 배치는 화면비에 따라 바뀐다(넓은 화면 한 줄 / 세로 화면 두 줄) → setLayout()으로 위치만 옮긴다.
 * 탭 판정은 hitBox(보이지 않는 넉넉한 상자)를 화면에 투영해 쓴다(input.js).
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL, BIN_COLOR } from '../config.js';
import { Batch, roundedBox, lathe, mixHex, smooth, rng } from '../geo.js';
import { labelAtlas, ringTexture } from '../textures.js';
import { pattyMaterial } from '../materials.js';
import {
  DIM,
  topBunGeometry,
  pattyGeometry,
  lettuceGeometry,
  tomatoGeometry,
  sesameMatrices,
  seedGeo,
  meltCheese,
} from './food.js';

export const BIN = { w: 0.27, d: 0.22, h: 0.07, wall: 0.014, rail: 0.016 };
export const BIN_KINDS = ['bun', 'patty', 'cheese', 'lettuce', 'tomato', 'rainbow'];

let ringTex = null;

class Bin {
  constructor(M, kind, atlas, idx) {
    this.kind = kind;
    this.group = new THREE.Group();
    this.wob = new THREE.Group(); // 탭 반응(쫀득) 전용
    this.group.add(this.wob);
    const { w, d, h, wall, rail } = BIN;
    const col = BIN_COLOR[kind];
    const shell = new Batch();
    const white = atlas.white;
    const uvW = () => white;
    // 받침
    shell.add(roundedBox(w + 0.02, rail, d + 0.02, 0.008, 2), { pos: [0, rail / 2, 0], color: PAL.steel, uvFn: uvW });
    const y0 = rail;
    shell.add(roundedBox(w, wall, d, 0.006, 2), { pos: [0, y0 + wall / 2, 0], color: PAL.ceramic, uvFn: uvW });
    const tint = (c, p) => mixHex(c, PAL.ceramic, col, smooth(y0 + h * 0.45, y0 + h * 0.75, p.y) * 0.9);
    // 앞벽은 낮게(내용물이 잘 보이게), 뒷벽은 높게
    const hf = h * 0.72;
    shell.add(roundedBox(w, hf, wall, 0.006, 2), { pos: [0, y0 + hf / 2, d / 2 - wall / 2], colorFn: (c, p) => mixHex(c, PAL.ceramic, col, smooth(y0 + hf * 0.4, y0 + hf * 0.7, p.y) * 0.9), uvFn: uvW });
    shell.add(roundedBox(w, h * 1.2, wall, 0.006, 2), { pos: [0, y0 + (h * 1.2) / 2, -d / 2 + wall / 2], colorFn: tint, uvFn: uvW });
    for (const sx of [-1, 1]) {
      shell.add(roundedBox(wall, h, d, 0.006, 2), { pos: [sx * (w / 2 - wall / 2), y0 + h / 2, 0], colorFn: tint, uvFn: uvW });
    }
    // 테두리(재료색 띠): 위 가장자리를 두툼하게
    shell.add(roundedBox(w + 0.006, 0.014, 0.022, 0.007, 2), { pos: [0, y0 + hf, d / 2 - wall / 2], color: col, uvFn: uvW });
    // 앞면 라벨 판 + 그림
    const lw = 0.17;
    const lh = 0.085;
    shell.add(roundedBox(lw + 0.014, lh + 0.014, 0.01, 0.006, 2), {
      pos: [0, y0 + hf * 0.5, d / 2 + 0.004],
      rot: [-0.18, 0, 0],
      color: col,
      uvFn: uvW,
    });
    const q = new THREE.PlaneGeometry(lw, lh);
    const [u0, v0, u1, v1] = atlas.uv(idx);
    const uv = q.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
    shell.add(q, { pos: [0, y0 + hf * 0.5, d / 2 + 0.0105], rot: [-0.18, 0, 0], color: 0xffffff });
    this.shell = shell.mesh(M.binShell, { cast: false, receive: true });
    this.wob.add(this.shell);
    this.floorY = y0 + wall;

    this.content = new THREE.Group();
    this.content.position.set(0, this.floorY, -0.01);
    this.wob.add(this.content);
    fillContent(M, kind, this.content);

    // 반짝 힌트 링
    if (!ringTex) ringTex = ringTexture();
    const rm = new THREE.MeshBasicMaterial({
      color: 0xfff1b8,
      alphaMap: ringTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.75, d * 1.9), rm);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    ring.visible = false;
    ring.renderOrder = 3;
    this.ring = ring;
    this.group.add(ring);

    this.hitLocal = new THREE.Box3(new THREE.Vector3(-w / 2 - 0.025, 0, -d / 2 - 0.02), new THREE.Vector3(w / 2 + 0.025, 0.16, d / 2 + 0.04));
    this.glow = 0;
    this.glowT = 0;
  }

  /** 내용물이 떠오르는 지점(월드) */
  topWorld(out = new THREE.Vector3()) {
    return out.set(0, this.floorY + 0.05, 0).applyMatrix4(this.group.matrixWorld);
  }

  hitBox(out = new THREE.Box3()) {
    return out.copy(this.hitLocal).applyMatrix4(this.group.matrixWorld);
  }

  update(t, dt) {
    // 힌트 반짝: glow 0~1
    const g = this.glow;
    this.ring.visible = g > 0.01;
    if (this.ring.visible) {
      this.glowT += dt;
      this.ring.material.opacity = g * (0.55 + 0.35 * Math.sin(this.glowT * 6));
      const s = 1 + 0.04 * Math.sin(this.glowT * 6);
      this.ring.scale.set(s, s, 1);
      // 통이 살짝 통통 (재촉 아닌 부드러운 리듬)
      const b = Math.max(0, Math.sin(this.glowT * 5.2));
      this.wob.position.y = 0.012 * g * b * b;
    } else {
      this.glowT = 0;
      this.wob.position.y *= 0.8;
    }
  }
}

/** 내용물 (카메라 쪽으로 기울여 한눈에 읽히게) */
function fillContent(M, kind, g) {
  const tilt = 0.32;
  if (kind === 'bun' || kind === 'rainbow') {
    const rb = kind === 'rainbow';
    const s = 0.7;
    const bun = new Batch();
    const seeds = new Batch();
    const parts = [
      { pos: [0.0, 0.026, -0.04], rot: [tilt + 0.25, 0.4, 0], seed: 11 },
      { pos: [0.0, 0.006, 0.035], rot: [tilt, 1.9, 0], seed: 12 },
    ];
    for (const p of parts) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(...p.pos),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rot[0], p.rot[1], p.rot[2])),
        new THREE.Vector3(s, s, s)
      );
      bun.add(topBunGeometry(rb), { matrix: m });
      for (const sm of sesameMatrices(24, p.seed)) seeds.add(seedGeo(), { matrix: m.clone().multiply(sm), color: PAL.sesame });
    }
    g.add(bun.mesh(M.bun, { cast: false }), seeds.mesh(M.sesame, { cast: false }));
  } else if (kind === 'patty') {
    const s = 0.78;
    const mat = pattyMaterial({ cookTop: 0, cookBot: 0, sizzle: 0, H: DIM.pattyH, R: DIM.pattyR });
    const im = new THREE.InstancedMesh(pattyGeometry(7), mat, 3);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 3; i++) {
      m.compose(
        new THREE.Vector3(0.004 * (i % 2), 0.004 + i * 0.026, 0.012 - i * 0.022),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt + 0.05 * i, i * 1.3, 0)),
        new THREE.Vector3(s, s, s)
      );
      im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    g.add(im);
  } else if (kind === 'cheese') {
    const b = new Batch();
    const s = 0.72;
    for (let i = 0; i < 5; i++) {
      const geo = new THREE.BoxGeometry(DIM.cheese, DIM.cheeseT, DIM.cheese, 1, 1, 1);
      geo.translate(0, DIM.cheeseT / 2, 0);
      b.add(geo, {
        pos: [0.003 * (i % 2), 0.006 + i * 0.009, 0.02 - i * 0.012],
        rot: [tilt, 0.06 * i - 0.12, 0],
        scale: s,
        color: i % 2 ? 0xfff0d8 : 0xffffff,
      });
    }
    g.add(b.mesh(M.cheese, { cast: false }));
  } else if (kind === 'lettuce') {
    const b = new Batch();
    const s = 0.72;
    const r = rng(4);
    for (let i = 0; i < 3; i++) {
      b.add(lettuceGeometry(31 + i), {
        pos: [(r() - 0.5) * 0.02, 0.008 + i * 0.016, 0.02 - i * 0.022],
        rot: [tilt + (r() - 0.5) * 0.1, r() * 6.28, 0],
        scale: s,
      });
    }
    g.add(b.mesh(M.lettuce, { cast: false }));
  } else if (kind === 'tomato') {
    const b = new Batch();
    const pts = [
      [-0.05, 0.006, 0.05],
      [0.05, 0.01, 0.034],
      [-0.048, 0.016, -0.012],
      [0.052, 0.02, -0.03],
      [0.0, 0.03, 0.012],
    ];
    pts.forEach(([x, y, z], i) => b.add(tomatoGeometry(), { pos: [x, y, z], rot: [tilt + 0.1, i * 1.1, 0], scale: 0.95 }));
    g.add(b.mesh(M.tomato, { cast: false }));
  }
}

/* ---------- 소스병 (드래그 대상) ---------- */

class Bottle {
  constructor(M, kind) {
    this.kind = kind;
    this.group = new THREE.Group();
    this.tilt = new THREE.Group(); // 짤 때 기울기(노즐 = 아래)
    this.group.add(this.tilt);
    const color = kind === 'ketchup' ? PAL.ketchup : PAL.mustard;
    const H = 0.22;
    const R = 0.046;
    const b = new Batch();
    const prof = [
      [0, 0],
      [R * 0.85, 0],
      [R, 0.012],
      [R * 1.02, H * 0.35],
      [R * 0.98, H * 0.7],
      [R * 0.9, H * 0.8],
      [R * 0.7, H * 0.86],
      [0.024, H * 0.88],
      [0, H * 0.88],
    ];
    b.add(lathe(prof, 28), { color, colorFn: (c, p) => c.multiplyScalar(0.85 + 0.15 * smooth(0, 0.1, p.y)) });
    b.add(new THREE.CylinderGeometry(0.027, 0.029, 0.03, 20), { pos: [0, H * 0.88 + 0.015, 0], color });
    b.add(new THREE.ConeGeometry(0.012, 0.05, 16), { pos: [0, H * 0.88 + 0.055, 0], color });
    b.add(new THREE.SphereGeometry(0.006, 10, 8), { pos: [0, H * 0.88 + 0.082, 0], color });
    // 앞면 크림색 동그라미 + 같은 색 물방울 (그림 라벨)
    b.add(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 24), { pos: [0, H * 0.45, R * 1.0], rot: [Math.PI / 2, 0, 0], color: PAL.cream });
    b.add(new THREE.SphereGeometry(0.012, 14, 10), { pos: [0, H * 0.43, R * 1.0 + 0.004], scale: [1, 1.25, 0.5], color });
    this.mesh = b.mesh(M.gloss, { cast: false });
    // 피벗을 병 가운데로 → 거꾸로 들어도 자연스럽게
    this.mesh.position.y = -H * 0.5;
    this.tilt.position.y = H * 0.5;
    this.tilt.add(this.mesh);
    this.height = H + 0.09;
    this.nozzleLocal = new THREE.Vector3(0, H * 0.88 + 0.085 - H * 0.5, 0);
    this.home = new THREE.Vector3();
    this.hitLocal = new THREE.Box3(new THREE.Vector3(-0.1, 0, -0.08), new THREE.Vector3(0.1, H + 0.12, 0.1));
    this.held = false;
  }

  nozzleWorld(out = new THREE.Vector3()) {
    return out.copy(this.nozzleLocal).applyMatrix4(this.tilt.matrixWorld);
  }

  hitBox(out = new THREE.Box3()) {
    return out.copy(this.hitLocal).applyMatrix4(this.group.matrixWorld);
  }
}

export function buildBins(M) {
  const atlas = labelAtlas(BIN_KINDS, BIN_COLOR);
  M.binShell = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas.tex, roughness: 0.32 });
  const group = new THREE.Group();
  const bins = {};
  BIN_KINDS.forEach((k, i) => {
    const b = new Bin(M, k, atlas, i);
    bins[k] = b;
    group.add(b.group);
  });
  const bottles = { ketchup: new Bottle(M, 'ketchup'), mustard: new Bottle(M, 'mustard') };
  for (const k in bottles) group.add(bottles[k].group);
  return { group, bins, bottles };
}

/** 화면비별 배치 적용. y = 카운터 높이, cam = 기준 카메라 위치(통이 정면을 보도록) */
export function placeBins(set, layout, bottlesLayout, y, cam) {
  for (const k in set.bins) {
    const [x, z] = layout[k];
    const b = set.bins[k];
    b.group.position.set(x, y, z);
    // 거의 정면: 카메라 방향으로 반만 돌림
    b.group.rotation.y = 0.5 * Math.atan2(cam.x - x, cam.z - z);
  }
  for (const k in set.bottles) {
    const [x, z] = bottlesLayout[k];
    const bt = set.bottles[k];
    bt.home.set(x, y, z);
    if (!bt.held) bt.group.position.copy(bt.home);
    bt.homeRotY = Math.atan2(cam.x - x, cam.z - z);
    if (!bt.held) bt.group.rotation.y = bt.homeRotY;
  }
}

export { meltCheese };
