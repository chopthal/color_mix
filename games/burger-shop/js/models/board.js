/**
 * 조립대: 둥근 나무 도마 + 체크무늬 종이. 시작은 빈 도마.
 * 버거 쌓기 기준점 = stack(그룹, 도마 위) — 재료가 날아와 얹히는 자리.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { Batch, roundedBox, rng } from '../geo.js';

export const BOARD = { w: 0.46, d: 0.36, h: 0.032 };

export function buildBoard(M, { x, y, z, yaw = 0 }) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = yaw;
  const wood = new Batch();
  const paper = new Batch();
  const { w, d, h } = BOARD;
  wood.add(roundedBox(w, h, d, 0.016, 3), {
    pos: [0, h / 2, 0],
    uvFn: (p, n) => [p.x / 0.5 + 0.3, (Math.abs(n.y) > 0.5 ? p.z : p.y) / 0.14],
    color: 0xf3d6b0,
  });
  // 손잡이 구멍 느낌의 둥근 홈
  wood.add(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 20), { pos: [w / 2 - 0.045, h + 0.0005, 0], color: 0x9c6a3e });

  // 체크무늬 종이 (마름모로 깔림, 살짝 구겨짐)
  const N = 8;
  const S = 0.29;
  const cell = S / N;
  const r = rng(9);
  const quad = new THREE.PlaneGeometry(cell, cell, 1, 1);
  quad.rotateX(-Math.PI / 2);
  const parent = new THREE.Matrix4().makeRotationY(Math.PI / 4 + 0.12);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const px = -S / 2 + cell * (i + 0.5);
      const pz = -S / 2 + cell * (j + 0.5);
      const c = (i + j) % 2 ? 0xfff6e8 : 0xef8f7c;
      paper.add(quad, {
        parent,
        pos: [px, h + 0.0015 + (r() - 0.5) * 0.0012, pz],
        rot: [(r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.04],
        color: c,
      });
    }
  }
  const woodMesh = wood.mesh(M.wood);
  const paperMesh = paper.mesh(M.paint, { cast: false });
  group.add(woodMesh, paperMesh);

  const stack = new THREE.Group();
  stack.position.set(0, h + 0.003, 0);
  group.add(stack);
  return { group, stack };
}
