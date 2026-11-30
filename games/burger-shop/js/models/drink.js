/**
 * 세트 메뉴 2: 주스 기계 + 컵 탑.
 * 기계: 둥근 민트 몸통 · 위쪽 주스 통(창으로 주황 주스가 보임) · 큰 동그란 버튼(누르고 있으면 졸졸) · 노즐 · 컵 받침.
 * 컵: 종이컵 + 주스(fill 0~1, 위가 넘치지 않게 0.92에서 자동 정지) + 뚜껑·빨대(가득 차면 톡).
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL } from '../config.js';
import { Batch, roundedBox, smooth } from '../geo.js';

export const CUP = { r0: 0.034, r1: 0.044, h: 0.12 };

/** 안쪽 면(감기 방향·법선 뒤집기) */
function flip(g) {
  const idx = g.index;
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, a);
  }
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

export function buildDrink(M) {
  const group = new THREE.Group();
  const gloss = new Batch();
  const metal = new Batch();
  const W = 0.26;
  const D = 0.24;
  const H = 0.42;
  // 몸통 (뒤판 + 바닥 받침)
  gloss.add(roundedBox(W, H, 0.1, 0.04, 3), { pos: [0, H / 2, -D / 2 + 0.05], color: PAL.cabinet, colorFn: (c, p) => c.multiplyScalar(0.86 + 0.14 * smooth(0, H, p.y)) });
  gloss.add(roundedBox(W, 0.05, D, 0.02, 2), { pos: [0, 0.025, 0], color: PAL.trimDeep });
  // 위 머리 (노즐 달린 부분)
  gloss.add(roundedBox(W, 0.12, D * 0.85, 0.04, 3), { pos: [0, H - 0.06, -0.01], color: PAL.cabinet });
  // 주스 통 창 (주황)
  gloss.add(roundedBox(W * 0.62, 0.11, 0.012, 0.02, 2), { pos: [0, H - 0.05, D * 0.33], color: 0xf7a948 });
  gloss.add(roundedBox(W * 0.66, 0.02, 0.016, 0.008, 1), { pos: [0, H - 0.0, D * 0.33], color: PAL.cream });
  // 오렌지 그림 (동그라미 + 잎)
  gloss.add(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 20), { pos: [0, H - 0.05, D * 0.33 + 0.008], rot: [Math.PI / 2, 0, 0], color: 0xffd08a });
  // 받침 망
  metal.add(roundedBox(W * 0.7, 0.008, D * 0.6, 0.004, 1), { pos: [0, 0.054, 0.02], color: PAL.steel });
  // 노즐
  metal.add(new THREE.CylinderGeometry(0.012, 0.016, 0.04, 14), { pos: [0, H - 0.135, 0.03], color: PAL.steel });
  group.add(gloss.mesh(M.gloss), metal.mesh(M.metal, { cast: false }));

  // 큰 버튼 (오른쪽 옆면 앞쪽, 누르면 쏙 들어감)
  const btn = new THREE.Group();
  const bb = new Batch();
  bb.add(new THREE.CylinderGeometry(0.042, 0.046, 0.026, 28), { pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0], color: PAL.cream });
  bb.add(new THREE.CylinderGeometry(0.032, 0.034, 0.03, 28), { pos: [0, 0, 0.012], rot: [Math.PI / 2, 0, 0], color: 0xf7a948 });
  btn.add(bb.mesh(M.gloss, { cast: false }));
  btn.position.set(0, H * 0.6, -D / 2 + 0.105);
  group.add(btn);
  btn.userData.home = btn.position.z;

  // 주스 줄기 (노즐 → 컵)
  const streamMat = new THREE.MeshStandardMaterial({ color: 0xf7a03c, roughness: 0.2, transparent: true, opacity: 0.92 });
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 10), streamMat);
  stream.visible = false;
  group.add(stream);
  const nozzle = new THREE.Vector3(0, H - 0.155, 0.03);
  const cupSpot = new THREE.Vector3(0, 0.058, 0.03);

  const api = {
    group,
    btn,
    stream,
    nozzle,
    cupSpot,
    pressed: 0,
    hitLocal: new THREE.Box3(new THREE.Vector3(-W / 2 - 0.02, 0, -D / 2), new THREE.Vector3(W / 2 + 0.02, H + 0.02, D / 2 + 0.06)),
    btnLocal: new THREE.Box3(new THREE.Vector3(-0.08, H * 0.6 - 0.06, -D / 2 + 0.05), new THREE.Vector3(0.08, H * 0.6 + 0.07, D / 2 + 0.02)),
    hitBox(out) {
      return out.copy(api.hitLocal).applyMatrix4(group.matrixWorld);
    },
    btnBox(out) {
      return out.copy(api.btnLocal).applyMatrix4(group.matrixWorld);
    },
    setPressed(v) {
      api.pressed = v;
      btn.position.z = btn.userData.home - 0.012 * v;
      btn.scale.setScalar(1 - 0.06 * v);
    },
    /** 줄기: 노즐 → 컵 속 주스 높이 */
    setStream(on, topY = cupSpot.y) {
      stream.visible = on;
      if (!on) return;
      const len = Math.max(0.01, nozzle.y - topY);
      stream.scale.set(1, len, 1);
      stream.position.set(nozzle.x, topY + len / 2, nozzle.z);
    },
  };
  return api;
}

/** 종이컵 (주스 fill 0~1 + 뚜껑·빨대). 컵 하나 = 그룹 1개, 지오메트리는 dispose()로 해제 */
export function makeCup(M) {
  const group = new THREE.Group();
  const { r0, r1, h } = CUP;
  const b = new Batch();
  const side = new THREE.CylinderGeometry(r1, r0, h, 24, 1, true);
  b.add(side, { pos: [0, h / 2, 0], color: 0xfffaf0, colorFn: (c, p) => (p.y > h * 0.35 && p.y < h * 0.6 ? c.setHex(PAL.awningA) : c) });
  b.add(new THREE.CircleGeometry(r0, 24), { pos: [0, 0.002, 0], rot: [-Math.PI / 2, 0, 0], color: 0xfffaf0 });
  // 안쪽 (뒷면 보이게)
  b.add(flip(new THREE.CylinderGeometry(r1 * 0.97, r0 * 0.97, h * 0.98, 24, 1, true)), { pos: [0, h / 2, 0], color: 0xf1e8d8 });
  const cupMesh = b.mesh(M.paint, { cast: false });
  group.add(cupMesh);
  // 주스: 위 반경을 높이에 맞춰 바꾸는 원기둥 (fill에 따라 scale.y)
  const juiceGeo = new THREE.CylinderGeometry(r1 * 0.95, r0 * 0.95, h, 24);
  juiceGeo.translate(0, h / 2, 0);
  const juiceMat = new THREE.MeshPhysicalMaterial({ color: 0xf7a03c, roughness: 0.2, clearcoat: 0.6 });
  const juice = new THREE.Mesh(juiceGeo, juiceMat);
  juice.scale.y = 0.001;
  juice.visible = false;
  group.add(juice);
  // 뚜껑 + 빨대
  const lid = new THREE.Group();
  const lb = new Batch();
  lb.add(new THREE.CylinderGeometry(r1 * 1.06, r1 * 1.06, 0.012, 24), { pos: [0, 0, 0], color: 0xffffff });
  lb.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.11, 10), { pos: [0.01, 0.05, 0], rot: [0, 0, -0.18], color: 0x9fd2c0 });
  lid.add(lb.mesh(M.gloss, { cast: false }));
  lid.position.y = h + 0.004;
  lid.visible = false;
  group.add(lid);
  const geos = [cupMesh.geometry, juiceGeo, lid.children[0].geometry];
  return {
    group,
    juice,
    lid,
    fill: 0,
    setFill(v) {
      this.fill = v;
      juice.visible = v > 0.005;
      juice.scale.y = Math.max(0.001, v);
    },
    topY() {
      return h * this.fill;
    },
    dispose() {
      group.removeFromParent();
      for (const g of geos) g.dispose();
      juiceMat.dispose();
    },
  };
}

/** 컵 탑 (탭 → 컵 한 개가 기계로) */
export function buildCupStack(M) {
  const group = new THREE.Group();
  const b = new Batch();
  const { r0, r1, h } = CUP;
  // 겹쳐 꽂힌 컵: 위로 보이는 건 각 컵의 윗부분 → 테두리 근처에 빨간 띠 + 도톰한 입술
  const N = 4;
  const step = 0.03;
  for (let i = 0; i < N; i++) {
    b.add(new THREE.CylinderGeometry(r1, r0, h, 20, 1, true), {
      pos: [0, h / 2 + i * step, 0],
      color: 0xfffaf0,
      colorFn: (c, p) => {
        const ly = p.y - i * step;
        return ly > h * 0.74 && ly < h * 0.88 ? c.setHex(PAL.awningA) : c;
      },
    });
    b.add(new THREE.TorusGeometry(r1, 0.0035, 6, 24), { pos: [0, h + i * step, 0], rot: [Math.PI / 2, 0, 0], color: 0xffffff });
  }
  b.add(new THREE.CircleGeometry(r0, 20), { pos: [0, 0.002, 0], rot: [-Math.PI / 2, 0, 0], color: 0xfffaf0 });
  const me = b.mesh(M.paint, { cast: false });
  me.material = M.paint;
  group.add(me);
  return {
    group,
    hitLocal: new THREE.Box3(new THREE.Vector3(-0.07, 0, -0.07), new THREE.Vector3(0.07, 0.26, 0.08)),
    hitBox(out) {
      return out.copy(this.hitLocal).applyMatrix4(group.matrixWorld);
    },
    topWorld(out = new THREE.Vector3()) {
      return out.set(0, h + 0.12, 0).applyMatrix4(group.matrixWorld);
    },
  };
}
