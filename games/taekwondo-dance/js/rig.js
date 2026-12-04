/**
 * 치비 캐릭터 (호야 / 나) — 같은 관절 계층, 스키닝 없이 부위 그룹을 돌린다 (기획서 §7-A).
 *   root(발바닥) → pelvis → torso(숙임) → head, armL/armR(위팔 → 팔꿈치 → 아래팔·주먹)
 *                         → legL/legR(허벅지 → 무릎 → 종아리·발)
 * 캐릭터는 +z(카메라 쪽)를 본다. 몸의 왼쪽 = +x.
 * 모양은 임시(primitive 조합). 아트 완성은 본편.
 */
import * as THREE from '../vendor/three.module.min.js';
import { LIMBS } from './moves.js';

const D2R = Math.PI / 180;
const DOWN = new THREE.Vector3(0, -1, 0);

export const BODY = {
  hipY: 0.56,
  shoulderY: 0.36,
  shoulderX: 0.2,
  hipX: 0.1,
  upperArm: 0.19,
  forearm: 0.17,
  thigh: 0.25,
  shin: 0.23,
  headY: 0.56,
  headR: 0.3,
};

const PAL = {
  hoya: 0xf0973a,
  hoyaDeep: 0xd97a22,
  stripe: 0x3b2a22,
  cream: 0xfff4e2,
  ink: 0x2b211c,
  nose: 0xe77f8a,
  skin: 0xf7d2b4,
  cheek: 0xf4a6a0,
  hair: 0x3a2a24,
  dobok: 0xf7f5f0,
  belt: 0xffffff,
  beltEdge: 0x56606e,
  collar: 0x2c2f3a,
};

function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, ...opts });
}

function capsule(r, len, mat) {
  const g = new THREE.CapsuleGeometry(r, len, 6, 14);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

function sphere(r, mat, seg = 20) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), mat);
  m.castShadow = true;
  return m;
}

/** 팔·다리 한 쪽: 위 마디 그룹(관절 = 원점, 아래로 뻗음) + 아래 마디 그룹 */
function limb(upperLen, lowerLen, rUpper, rLower, matUpper, matLower, endMesh) {
  const upper = new THREE.Group();
  const u = capsule(rUpper, upperLen - rUpper, matUpper);
  u.position.y = -upperLen / 2;
  upper.add(u);
  const lower = new THREE.Group();
  lower.position.y = -upperLen;
  const l = capsule(rLower, lowerLen - rLower, matLower);
  l.position.y = -lowerLen / 2;
  lower.add(l);
  if (endMesh) {
    endMesh.position.y = -lowerLen;
    lower.add(endMesh);
  }
  upper.add(lower);
  return { upper, lower };
}

function addStripe(parent, r, y, mat, tilt = 0) {
  const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 24, Math.PI * 0.9), mat);
  t.rotation.set(Math.PI / 2, 0, Math.PI * 0.55 + tilt);
  t.position.y = y;
  parent.add(t);
}

/**
 * kind: 'hoya' | 'me' | 'ghost'
 * 반환: { root, pelvis, torso, head, joints: { armL: {upper, lower}, ... }, materials }
 */
export function buildChibi(kind) {
  const ghost = kind === 'ghost';
  const isHoya = kind === 'hoya';
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false });
  const M = ghost
    ? { body: ghostMat, limb: ghostMat, head: ghostMat, hand: ghostMat }
    : isHoya
      ? { body: std(PAL.hoya), limb: std(PAL.hoya), head: std(PAL.hoya), hand: std(PAL.hoya) }
      : { body: std(PAL.dobok, { roughness: 0.8 }), limb: std(PAL.dobok, { roughness: 0.8 }), head: std(PAL.skin), hand: std(PAL.skin) };
  const mats = new Set(Object.values(M));
  const extra = (c, o) => {
    if (ghost) return ghostMat;
    const m = std(c, o);
    mats.add(m);
    return m;
  };

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = BODY.hipY;
  root.add(pelvis);

  const hips = sphere(0.19, M.body);
  hips.scale.set(1.15, 0.6, 0.9);
  pelvis.add(hips);

  const torso = new THREE.Group();
  pelvis.add(torso);
  const chest = capsule(0.2, 0.2, M.body);
  chest.position.y = 0.2;
  chest.scale.set(1.05, 1, 0.85);
  torso.add(chest);

  const head = new THREE.Group();
  head.position.y = BODY.headY;
  torso.add(head);
  const skull = sphere(BODY.headR, M.head, 28);
  head.add(skull);

  if (!ghost) {
    const ink = extra(PAL.ink, { roughness: 0.3 });
    for (const sx of [-1, 1]) {
      const eye = sphere(0.034, ink, 12);
      eye.position.set(sx * 0.1, 0.03, BODY.headR * 0.93);
      eye.scale.set(1, 1.25, 0.6);
      head.add(eye);
      const glint = sphere(0.011, extra(0xffffff), 8);
      glint.position.set(sx * 0.1 + 0.01, 0.05, BODY.headR * 0.97 + 0.01);
      head.add(glint);
    }
    if (isHoya) {
      const stripe = extra(PAL.stripe);
      const cream = extra(PAL.cream);
      const muzzle = sphere(0.12, cream, 18);
      muzzle.scale.set(1.25, 0.8, 0.7);
      muzzle.position.set(0, -0.08, BODY.headR * 0.86);
      head.add(muzzle);
      const nose = sphere(0.035, extra(PAL.nose), 12);
      nose.scale.set(1.3, 0.8, 0.8);
      nose.position.set(0, -0.04, BODY.headR + 0.02);
      head.add(nose);
      for (const sx of [-1, 1]) {
        const ear = sphere(0.085, M.head, 14);
        ear.scale.set(1, 1, 0.55);
        ear.position.set(sx * 0.2, 0.22, 0);
        head.add(ear);
        const inner = sphere(0.05, cream, 12);
        inner.scale.set(1, 1, 0.4);
        inner.position.set(sx * 0.2, 0.22, 0.04);
        head.add(inner);
        // 이마·볼 줄무늬
        const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.11, 0.02), stripe);
        s1.position.set(sx * 0.07, 0.2, BODY.headR * 0.86);
        s1.rotation.set(-0.5, 0, sx * 0.25);
        head.add(s1);
        const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.02), stripe);
        s2.position.set(sx * 0.255, -0.02, 0.15);
        s2.rotation.set(0, sx * 0.9, sx * 0.2);
        head.add(s2);
      }
      const s0 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.02), stripe);
      s0.position.set(0, 0.23, BODY.headR * 0.82);
      s0.rotation.x = -0.6;
      head.add(s0);
      // 흰 배
      const belly = sphere(0.15, cream, 18);
      belly.scale.set(1, 1.2, 0.5);
      belly.position.set(0, 0.17, 0.12);
      torso.add(belly);
      // 몸통 줄무늬
      for (const y of [0.12, 0.24, 0.34]) addStripe(torso, 0.205, y, stripe, y);
      // 꼬리
      const tail = new THREE.Group();
      tail.position.set(0, 0.02, -0.16);
      pelvis.add(tail);
      for (let i = 0; i < 5; i++) {
        const seg = sphere(0.045 - i * 0.003, i % 2 ? stripe : M.body, 10);
        seg.position.set(0, i * 0.06, -i * 0.05 - Math.sin(i * 0.6) * 0.02);
        tail.add(seg);
      }
    } else {
      const hair = sphere(BODY.headR * 1.04, extra(PAL.hair, { roughness: 0.85 }), 28);
      hair.scale.set(1, 0.72, 1);
      hair.position.set(0, 0.1, -0.03);
      head.add(hair);
      const fringe = sphere(0.14, hair.material, 14);
      fringe.scale.set(1.7, 0.6, 0.6);
      fringe.position.set(0, 0.2, 0.2);
      head.add(fringe);
      for (const sx of [-1, 1]) {
        const cheek = sphere(0.04, extra(PAL.cheek, { roughness: 0.9 }), 10);
        cheek.scale.set(1.2, 0.7, 0.4);
        cheek.position.set(sx * 0.17, -0.06, BODY.headR * 0.85);
        head.add(cheek);
      }
      const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12, Math.PI), ink);
      mouth.rotation.z = Math.PI;
      mouth.position.set(0, -0.08, BODY.headR * 0.97);
      head.add(mouth);
      // 도복 깃 (V자)
      const collar = extra(PAL.collar, { roughness: 0.7 });
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.02), collar);
        c.position.set(sx * 0.055, 0.29, 0.175);
        c.rotation.set(-0.2, 0, sx * 0.45);
        torso.add(c);
      }
    }
    {
      // 띠 (호야도 같은 띠를 맨다): 허리 둘레 + 매듭 + 늘어진 끝 (흰띠 — 테두리 선으로 도복과 구분)
      const beltMat = extra(PAL.belt, { roughness: 0.5 });
      const edge = extra(PAL.beltEdge, { roughness: 0.7 });
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.212, 0.05, 28, 1, true), beltMat);
      belt.position.y = 0.04;
      belt.scale.z = 0.88;
      torso.add(belt);
      for (const y of [0.013, 0.067]) {
        const e = new THREE.Mesh(new THREE.TorusGeometry(0.213, 0.005, 4, 28), edge);
        e.rotation.x = Math.PI / 2;
        e.scale.y = 0.88;
        e.position.y = y;
        torso.add(e);
      }
      const knot = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.04), beltMat);
      knot.position.set(0, 0.04, 0.19);
      torso.add(knot);
      for (const sx of [-1, 1]) {
        const end = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.015), beltMat);
        end.position.set(sx * 0.03, -0.03, 0.2);
        end.rotation.z = sx * 0.25;
        torso.add(end);
      }
    }
  }

  const joints = {};
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    const fist = sphere(0.075, M.hand, 14);
    const arm = limb(BODY.upperArm, BODY.forearm, 0.075, 0.068, M.limb, M.limb, fist);
    arm.upper.position.set(sx * BODY.shoulderX, BODY.shoulderY, 0);
    torso.add(arm.upper);
    joints['arm' + side] = arm;
    if (!ghost && !isHoya) {
      // 소매 끝에서 손목(살색)이 보이게: 아래팔 끝은 손
      const wrist = sphere(0.055, M.hand, 10);
      wrist.position.y = -BODY.forearm + 0.03;
      arm.lower.add(wrist);
    }
    if (isHoya) {
      const stripe = [...mats].find((m) => m.color && m.color.getHex() === PAL.stripe);
      addStripe(arm.upper, 0.078, -0.1, stripe);
      addStripe(arm.lower, 0.071, -0.08, stripe);
    }

    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), M.hand);
    foot.scale.set(0.95, 0.55, 1.4);
    foot.castShadow = true;
    const leg = limb(BODY.thigh, BODY.shin, 0.092, 0.08, M.limb, M.limb, foot);
    foot.position.set(0, -BODY.shin - 0.02, 0.04);
    leg.upper.position.set(sx * BODY.hipX, 0, 0);
    pelvis.add(leg.upper);
    joints['leg' + side] = leg;
    if (isHoya) {
      const stripe = [...mats].find((m) => m.color && m.color.getHex() === PAL.stripe);
      addStripe(leg.upper, 0.095, -0.12, stripe);
      addStripe(leg.lower, 0.083, -0.1, stripe);
    }
  }

  root.traverse((o) => {
    if (o.isMesh && ghost) {
      o.castShadow = false;
      o.renderOrder = 5;
    }
  });

  return { root, pelvis, torso, head, joints, materials: [...mats] };
}

const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** 자세(moves.js 형식, 이 캐릭터의 해부학적 좌우) → 관절 회전 */
export function applyPose(rig, pose) {
  rig.torso.rotation.x = (pose.bow || 0) * D2R;
  for (const name of LIMBS) {
    const p = pose[name];
    const j = rig.joints[name];
    const out = name.endsWith('L') ? 1 : -1;
    const r = Math.min(175, Math.max(0, p.raise)) * D2R;
    const f = p.fwd * D2R;
    _d.set(out * Math.cos(f) * Math.sin(r), -Math.cos(r), Math.sin(f) * Math.sin(r)).normalize();
    _q.setFromUnitVectors(DOWN, _d);
    j.upper.quaternion.copy(_q);
    const isArm = name.startsWith('arm');
    j.lower.rotation.set((isArm ? -1 : 1) * p.bend * D2R, 0, 0);
  }
}

/** 캐릭터 전체 투명도 (화면 밖으로 나가면 살짝 투명) */
export function setOpacity(rig, a) {
  for (const m of rig.materials) {
    const t = a < 0.999;
    if (m.transparent !== t) {
      m.transparent = t;
      m.needsUpdate = true;
    }
    m.opacity = a;
    m.depthWrite = !t;
  }
}
