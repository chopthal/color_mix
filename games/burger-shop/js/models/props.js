/**
 * 움직이는 소품: 쟁반(건네기) · 가게 셔터(가게 열기/닫기) · 사진 벽(코르크판, 재방문 훅).
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL, LAYOUT } from '../config.js';
import { Batch, roundedBox } from '../geo.js';
import { shutterTexture, galleryCanvas } from '../textures.js';

export const TRAY = { w: 0.42, d: 0.3, h: 0.022 };

/** 쟁반: 둥근 플라스틱 + 테두리 + 체크 종이 */
export function buildTray(M) {
  const group = new THREE.Group();
  const b = new Batch();
  const { w, d, h } = TRAY;
  b.add(roundedBox(w, h, d, 0.02, 3), { pos: [0, h / 2, 0], color: PAL.awningA });
  for (const sz of [-1, 1]) b.add(roundedBox(w, 0.028, 0.02, 0.01, 2), { pos: [0, h + 0.01, sz * (d / 2 - 0.01)], color: 0xf09c86 });
  for (const sx of [-1, 1]) b.add(roundedBox(0.02, 0.028, d, 0.01, 2), { pos: [sx * (w / 2 - 0.01), h + 0.01, 0], color: 0xf09c86 });
  const paper = new THREE.PlaneGeometry(w * 0.7, d * 0.7);
  paper.rotateX(-Math.PI / 2);
  b.add(paper, { pos: [0, h + 0.001, 0], rot: [0, 0.1, 0], color: PAL.cream });
  const me = b.mesh(M.gloss, { cast: false });
  group.add(me);
  const top = new THREE.Group();
  top.position.y = h + 0.002;
  group.add(top);
  return { group, top, hitLocal: new THREE.Box3(new THREE.Vector3(-w / 2 - 0.03, 0, -d / 2 - 0.03), new THREE.Vector3(w / 2 + 0.03, 0.3, d / 2 + 0.04)) };
}

/** 셔터: 창 바깥쪽에서 위아래로 움직이는 줄무늬 판. open(0~1) */
export function buildShutter() {
  const W = LAYOUT.window;
  const L = LAYOUT;
  const w = W.x1 - W.x0 + 0.12;
  const h = W.y1 - W.y0 + 0.06;
  const mat = new THREE.MeshStandardMaterial({ map: shutterTexture(), roughness: 0.55, metalness: 0.05 });
  const geo = new THREE.PlaneGeometry(w, h, 1, 14);
  // 골판 주름
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.006 * Math.cos((p.getY(i) / h) * 14 * Math.PI * 2));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  const z = L.wallZ - L.wallT - 0.09;
  const closedY = W.y0 + 0.02 + h / 2;
  mesh.position.set(0, closedY, z);
  const api = {
    mesh,
    set(open) {
      mesh.position.y = closedY + open * (h + 0.08);
      mesh.visible = open < 0.999;
    },
  };
  api.set(0);
  return api;
}

/** 사진 벽: 창 왼쪽 코르크판(1 드로우콜, 사진은 캔버스 아틀라스에 그림) */
export function buildGallery(M) {
  const G = LAYOUT.gallery;
  const L = LAYOUT;
  const group = new THREE.Group();
  const frame = new Batch();
  frame.add(roundedBox(G.w + 0.07, G.h + 0.07, 0.03, 0.02, 3), { pos: [0, 0, 0], color: 0xc58f55 });
  group.add(frame.mesh(M.wood, { cast: false }));
  const gc = galleryCanvas();
  const mat = new THREE.MeshStandardMaterial({ map: gc.tex, roughness: 0.85 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(G.w, G.h), mat);
  plane.position.z = 0.0165;
  group.add(plane);
  group.position.set(G.x, G.y, L.wallZ + 0.02);
  return {
    group,
    canvas: gc,
    /** 슬롯 k의 월드 좌표 */
    slotWorld(k, out = new THREE.Vector3()) {
      const [u, v] = gc.slotUV(k);
      return out.set((u - 0.5) * G.w, (0.5 - v) * G.h, 0.02).applyMatrix4(group.matrixWorld);
    },
  };
}
