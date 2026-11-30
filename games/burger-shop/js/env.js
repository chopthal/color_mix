/**
 * PMREM 환경광 (RoomEnvironment 방식을 직접 구현 — 외부 addon 없이).
 * 따뜻한 가게 방 + 창 쪽(-z) 밝은 햇살 판 + 천장 조명 판을 작은 큐브맵(64)에 굽고 PMREM으로 흐린다.
 * fromScene()은 r170에서 256 고정(≈6MB)이라, 64 큐브 → fromCubemap()으로 메모리를 ~0.7MB로 줄인다.
 */
import * as THREE from '../vendor/three.module.min.js';

export function buildEnvironment(renderer, size = 64) {
  const scene = new THREE.Scene();
  const geos = [];
  const mats = [];
  const box = new THREE.BoxGeometry(1, 1, 1);
  geos.push(box);

  const room = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x6b5a4c, side: THREE.BackSide }));
  mats.push(room.material);
  room.scale.set(10, 6, 10);
  room.position.y = 2;
  scene.add(room);

  // 바닥: 따뜻한 반사광
  const floor = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0xb89470 }));
  mats.push(floor.material);
  floor.scale.set(9.8, 0.1, 9.8);
  floor.position.y = -0.95;
  scene.add(floor);

  const panel = (hex, intensity, pos, scale) => {
    const m = new THREE.MeshBasicMaterial({ color: hex });
    m.color.multiplyScalar(intensity);
    mats.push(m);
    const me = new THREE.Mesh(box, m);
    me.position.set(pos[0], pos[1], pos[2]);
    me.scale.set(scale[0], scale[1], scale[2]);
    scene.add(me);
  };

  // 창(앞, -z): 밝은 하늘 + 햇살
  panel(0xcfe8ff, 3.2, [0, 1.4, -4.9], [5, 2.2, 0.1]);
  panel(0xffe2b0, 7.0, [-1.6, 1.8, -4.85], [1.6, 1.0, 0.1]);
  // 천장 조명 (따뜻한 백열)
  panel(0xffe6c4, 5.5, [-1.2, 3.9, 0], [1.4, 0.1, 1.4]);
  panel(0xffe6c4, 5.5, [1.2, 3.9, 0], [1.4, 0.1, 1.4]);
  // 옆·뒤 은은한 반사판
  panel(0xffd9b8, 1.6, [-4.9, 1.6, 0.5], [0.1, 2.0, 3.0]);
  panel(0xfff0dc, 1.4, [4.9, 1.6, 0.5], [0.1, 2.0, 3.0]);
  panel(0xffeedd, 1.2, [0, 1.6, 4.9], [3.5, 1.6, 0.1]);

  const cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(0.1, 50, cubeRT);
  cam.position.set(0, 1.2, 0);
  cam.update(renderer, scene);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromCubemap(cubeRT.texture);
  pmrem.dispose();
  cubeRT.dispose();
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  return rt;
}
