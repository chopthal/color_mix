/**
 * 창밖: 줄무늬 차양 · 선반 위 꽃 화분 · 밝은 거리(보도·길·건너편 파스텔 집·나무) · 하늘(그라데이션)·구름.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL, LAYOUT } from '../config.js';
import { Batch, roundedBox, lathe, mixHex, smooth, rng } from '../geo.js';

export function buildStreet(M) {
  const group = new THREE.Group();
  const out = new Batch();
  const gloss = new Batch();
  const L = LAYOUT;
  const W = L.window;
  const gy = L.outsideY;
  const front = L.wallZ - L.wallT; // 바깥 벽면 z
  const r = rng(21);

  /* ---------- 차양 (기울어진 줄무늬 + 물결 끝) ---------- */
  const aw0 = W.x0 - 0.2;
  const aw1 = W.x1 + 0.2;
  const stripes = 12;
  const sw = (aw1 - aw0) / stripes;
  const awTop = 2.2;
  const awFrontY = 1.93;
  const awDepth = 0.5;
  const slope = Math.atan2(awTop - awFrontY, awDepth);
  for (let i = 0; i < stripes; i++) {
    const x = aw0 + sw * (i + 0.5);
    const col = i % 2 ? PAL.awningB : PAL.awningA;
    out.add(new THREE.BoxGeometry(sw + 0.002, 0.018, Math.hypot(awDepth, awTop - awFrontY)), {
      pos: [x, (awTop + awFrontY) / 2, front - 0.06 - awDepth / 2],
      rot: [-slope, 0, 0],
      color: col,
    });
    // 물결 끝 (반원)
    const sc = new THREE.CylinderGeometry(sw / 2, sw / 2, 0.018, 20, 1, false, 0, Math.PI);
    out.add(sc, {
      pos: [x, awFrontY - 0.002, front - 0.06 - awDepth],
      rot: [Math.PI / 2, 0, 0],
      color: col,
    });
  }
  // 앞 드리움 띠
  for (let i = 0; i < stripes; i++) {
    const x = aw0 + sw * (i + 0.5);
    out.add(new THREE.BoxGeometry(sw + 0.002, 0.09, 0.012), {
      pos: [x, awFrontY - 0.045, front - 0.06 - awDepth],
      color: i % 2 ? PAL.awningB : PAL.awningA,
    });
    out.add(new THREE.CylinderGeometry(sw / 2, sw / 2, 0.012, 20, 1, false, Math.PI / 2, Math.PI), {
      pos: [x, awFrontY - 0.09, front - 0.06 - awDepth],
      rot: [Math.PI / 2, 0, 0],
      color: i % 2 ? PAL.awningB : PAL.awningA,
    });
  }

  /* ---------- 선반 위 꽃 화분 ---------- */
  for (const sx of [-1, 1]) {
    const px = sx * (W.x1 - 0.06);
    const pz = front - 0.2;
    const py = L.ledgeTop;
    gloss.add(
      lathe(
        [
          [0, 0],
          [0.05, 0],
          [0.062, 0.015],
          [0.07, 0.085],
          [0.078, 0.095],
          [0.074, 0.105],
          [0, 0.1],
        ],
        20
      ),
      { pos: [px, py, pz], color: sx < 0 ? 0xf2b8a8 : 0xb9dcd0 }
    );
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      out.add(new THREE.SphereGeometry(1, 12, 8), {
        pos: [px + Math.cos(a) * 0.035, py + 0.13 + (i % 2) * 0.02, pz + Math.sin(a) * 0.03],
        scale: [0.04, 0.035, 0.04],
        color: PAL.leafB,
      });
    }
    const fl = sx < 0 ? [0xfff3d6, 0xf7c7d0] : [0xf9e39a, 0xfff3d6];
    for (let i = 0; i < 3; i++) {
      const fx = px + (i - 1) * 0.04;
      const fy = py + 0.18 + (i % 2) * 0.03;
      const fz = pz + 0.01;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        out.add(new THREE.SphereGeometry(1, 10, 6), {
          pos: [fx + Math.cos(a) * 0.016, fy + Math.sin(a) * 0.016, fz + 0.01],
          scale: [0.013, 0.013, 0.008],
          color: fl[i % 2],
        });
      }
      out.add(new THREE.SphereGeometry(1, 10, 6), { pos: [fx, fy, fz + 0.016], scale: 0.009, color: 0xf2b14a });
    }
  }

  /* ---------- 거리 ---------- */
  // 보도
  out.add(new THREE.BoxGeometry(40, 0.1, 4.0), { pos: [0, gy - 0.05, front - 2.0], color: PAL.sidewalk });
  // 보도 블록 줄
  for (let i = -12; i <= 12; i++) {
    out.add(new THREE.BoxGeometry(0.012, 0.002, 4.0), { pos: [i * 0.8, gy + 0.001, front - 2.0], color: 0xe2d1b5 });
  }
  for (let j = 1; j < 5; j++) {
    out.add(new THREE.BoxGeometry(40, 0.002, 0.012), { pos: [0, gy + 0.001, front - j * 0.8], color: 0xe2d1b5 });
  }
  // 연석
  out.add(roundedBox(40, 0.12, 0.2, 0.03, 2), { pos: [0, gy - 0.02, front - 4.1], color: PAL.curb });
  // 길
  out.add(new THREE.BoxGeometry(60, 0.1, 4.2), { pos: [0, gy - 0.16, front - 6.3], color: PAL.road });
  for (let i = -8; i <= 8; i++) {
    out.add(roundedBox(1.0, 0.01, 0.12, 0.004, 1), { pos: [i * 2.2, gy - 0.105, front - 6.3], color: 0xfff6e2 });
  }
  // 건너편 보도 + 잔디
  out.add(roundedBox(60, 0.12, 0.2, 0.03, 2), { pos: [0, gy - 0.02, front - 8.5], color: PAL.curb });
  out.add(new THREE.BoxGeometry(60, 0.1, 2.0), { pos: [0, gy - 0.05, front - 9.6], color: PAL.sidewalk });
  out.add(new THREE.BoxGeometry(80, 0.1, 40), { pos: [0, gy - 0.07, front - 30], color: PAL.grass });

  // 건너편 집들 (둥근 지붕·창)
  for (let i = -6; i <= 6; i++) {
    const hx = i * 3.0 + (r() - 0.5) * 0.6;
    const hw = 2.2 + r() * 0.5;
    const hh = 2.4 + r() * 1.6;
    const hz = front - 12 - r() * 1.2;
    const col = PAL.houses[(i + 12) % PAL.houses.length];
    out.add(roundedBox(hw, hh, 2.0, 0.12, 2), { pos: [hx, gy + hh / 2, hz], color: col });
    // 지붕
    out.add(roundedBox(hw + 0.3, 0.3, 2.3, 0.12, 2), {
      pos: [hx, gy + hh + 0.1, hz],
      color: i % 2 ? 0xe98d78 : 0x9dc8bd,
    });
    // 창
    const rows = hh > 3.2 ? 2 : 1;
    for (let rr = 0; rr < rows; rr++) {
      for (const wx of [-0.5, 0.5]) {
        out.add(roundedBox(0.5, 0.55, 0.05, 0.08, 2), {
          pos: [hx + wx * (hw * 0.5), gy + 1.0 + rr * 1.3, hz + 1.01],
          color: 0xfff6e6,
        });
        out.add(roundedBox(0.4, 0.45, 0.05, 0.06, 2), {
          pos: [hx + wx * (hw * 0.5), gy + 1.0 + rr * 1.3, hz + 1.03],
          color: 0x9fcbe6,
          colorFn: (c, p) => mixHex(c, 0xbfe0f2, 0x8fbedd, smooth(gy + 0.8 + rr * 1.3, gy + 1.25 + rr * 1.3, p.y)),
        });
      }
    }
  }
  // 나무 (보도 옆)
  for (let i = -5; i <= 5; i++) {
    const tx = i * 2.6 + 1.1 + (r() - 0.5) * 0.4;
    const tz = front - 9.2 - r() * 0.6;
    out.add(new THREE.CylinderGeometry(0.09, 0.12, 1.4, 10), { pos: [tx, gy + 0.7, tz], color: PAL.trunk });
    for (let k = 0; k < 4; k++) {
      out.add(new THREE.SphereGeometry(1, 16, 12), {
        pos: [tx + (r() - 0.5) * 0.6, gy + 1.6 + r() * 0.6, tz + (r() - 0.5) * 0.4],
        scale: 0.45 + r() * 0.25,
        color: k % 2 ? PAL.leafA : PAL.leafB,
        colorFn: (c, p, n) => c.multiplyScalar(0.85 + 0.2 * smooth(-0.6, 0.8, n.y)),
      });
    }
  }
  // 이쪽 보도 가로수 (가게 옆, 창 가장자리에 살짝 보임)
  for (const sx of [-1, 1]) {
    const tx = sx * 2.2;
    const tz = front - 2.8;
    out.add(new THREE.CylinderGeometry(0.08, 0.11, 1.7, 10), { pos: [tx, gy + 0.85, tz], color: PAL.trunk });
    for (let k = 0; k < 4; k++) {
      out.add(new THREE.SphereGeometry(1, 16, 12), {
        pos: [tx + (r() - 0.5) * 0.5, gy + 1.9 + r() * 0.5, tz + (r() - 0.5) * 0.4],
        scale: 0.42 + r() * 0.2,
        color: k % 2 ? PAL.leafA : PAL.leafB,
      });
    }
  }
  // 먼 언덕
  for (let i = -3; i <= 3; i++) {
    out.add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), {
      pos: [i * 14 + (r() - 0.5) * 4, gy - 0.1, front - 38],
      scale: [10 + r() * 4, 4 + r() * 3, 6],
      color: i % 2 ? 0xbfe0a8 : 0xaed89a,
    });
  }
  // 구름
  for (let i = 0; i < 6; i++) {
    const cx = (i - 2.5) * 9 + (r() - 0.5) * 4;
    const cy = gy + 7 + r() * 3;
    const cz = front - 40 - r() * 6;
    for (let k = 0; k < 4; k++) {
      out.add(new THREE.SphereGeometry(1, 14, 10), {
        pos: [cx + (k - 1.5) * 1.3, cy + (k % 2) * 0.6, cz],
        scale: [1.4 + r() * 0.5, 1.0 + r() * 0.4, 1.0],
        color: 0xffffff,
      });
    }
  }

  const outMesh = out.mesh(M.outside, { cast: true, receive: true });
  const glossMesh = gloss.mesh(M.gloss);
  group.add(outMesh, glossMesh);

  /* ---------- 하늘 ---------- */
  const skyGeo = new THREE.SphereGeometry(70, 32, 16);
  const sb = new Batch();
  sb.add(skyGeo, {
    colorFn: (c, p) => {
      const t = smooth(-2, 30, p.y);
      mixHex(c, PAL.skyHorizon, PAL.skyTop, Math.pow(t, 0.7));
    },
  });
  const sky = sb.mesh(M.sky, { cast: false, receive: false });
  sky.renderOrder = -1;
  group.add(sky);

  return { group };
}
