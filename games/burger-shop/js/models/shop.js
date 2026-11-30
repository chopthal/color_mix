/**
 * 가게 실내: 타일 벽(둥근 주문 창) · 나무 카운터 · 창틀·선반 · 메뉴판(그림만) · 펜던트 조명 · 양옆 소품.
 * 정적이므로 재질별 Batch 1개씩 (드로우콜 최소).
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL, LAYOUT } from '../config.js';
import { Batch, roundedBox, roundRectShape, roundRectPath, lathe, mixHex, smooth, rng } from '../geo.js';

const TILE = 0.6; // 타일 텍스처 한 장 = 0.6m
const WOOD_U = 1.2;
const WOOD_V = 0.3;

export function buildShop(M) {
  const group = new THREE.Group();
  const B = {
    tile: new Batch(),
    paint: new Batch(),
    gloss: new Batch(),
    metal: new Batch(),
    wood: new Batch(),
    glow: new Batch(),
  };
  const L = LAYOUT;
  const W = L.window;
  const { halfW, back, h: roomH } = L.room;
  const wz = L.wallZ;
  const Y = L.counterY;

  const uvFront = (p) => [p.x / TILE, p.y / TILE];
  const uvSide = (p) => [p.z / TILE, p.y / TILE];
  const woodUV = (p, n) => (Math.abs(n.y) > 0.5 ? [p.x / WOOD_U, p.z / WOOD_V] : [p.x / WOOD_U, (p.y + p.z) / WOOD_V]);

  /* ---------- 앞벽 (둥근 창 구멍) ---------- */
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-halfW, 0);
  wallShape.lineTo(halfW, 0);
  wallShape.lineTo(halfW, roomH);
  wallShape.lineTo(-halfW, roomH);
  wallShape.lineTo(-halfW, 0);
  wallShape.holes.push(roundRectPath(W.x0, W.y0, W.x1, W.y1, W.r));
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: L.wallT, bevelEnabled: false, curveSegments: 10 });
  B.tile.add(wallGeo, {
    pos: [0, 0, wz - L.wallT],
    color: PAL.tile,
    uvFn: uvFront,
    colorFn: (c, p, n) => {
      if (n.z < 0.5) mixHex(c, PAL.paint, PAL.tile, 0.4);
    },
  });

  // 위쪽 칠한 벽 (타일 위 띠 위)
  const upperY = L.upperY;
  B.paint.add(new THREE.BoxGeometry(halfW * 2, roomH - upperY, 0.01), {
    pos: [0, upperY + (roomH - upperY) / 2, wz + 0.005],
    color: PAL.paint,
  });
  // 민트 띠
  B.gloss.add(roundedBox(halfW * 2, 0.05, 0.03, 0.012, 2), { pos: [0, upperY, wz + 0.012], color: PAL.trim });

  /* ---------- 창틀 (둥근 테두리) ---------- */
  const fo = 0.075;
  const fi = 0.018;
  const frameShape = roundRectShape(W.x0 - fo, W.y0 - fo, W.x1 + fo, W.y1 + fo, W.r + fo);
  frameShape.holes.push(roundRectPath(W.x0 + fi, W.y0 + fi, W.x1 - fi, W.y1 - fi, Math.max(0.02, W.r - fi)));
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 12,
  });
  B.gloss.add(frameGeo, { pos: [0, 0, wz + 0.004], color: PAL.trim });
  // 창 안쪽 두께면(리빌) 덮개: 얇은 띠 루프
  const revShape = roundRectShape(W.x0 + fi * 0.5, W.y0 + fi * 0.5, W.x1 - fi * 0.5, W.y1 - fi * 0.5, W.r);
  revShape.holes.push(roundRectPath(W.x0 + fi, W.y0 + fi, W.x1 - fi, W.y1 - fi, Math.max(0.02, W.r - fi)));
  B.gloss.add(new THREE.ExtrudeGeometry(revShape, { depth: L.wallT + 0.03, bevelEnabled: false, curveSegments: 12 }), {
    pos: [0, 0, wz - L.wallT - 0.02],
    color: PAL.cream,
  });
  // 바깥쪽 창틀 (거리 쪽)
  B.gloss.add(frameGeo, { pos: [0, 0, wz - L.wallT - 0.034], color: PAL.trimDeep });

  /* ---------- 주문 선반 (바깥으로 튀어나온 나무 선반) ---------- */
  const ledgeT = 0.045;
  B.wood.add(roundedBox(W.x1 - W.x0 + 0.26, ledgeT, 0.34, 0.018, 3), {
    pos: [0, L.ledgeTop - ledgeT / 2, wz - L.wallT - 0.13],
    uvFn: woodUV,
    color: 0xffffff,
  });
  // 안쪽 창턱
  B.wood.add(roundedBox(W.x1 - W.x0 + 0.06, 0.03, 0.1, 0.012, 2), {
    pos: [0, W.y0 + 0.012, wz + 0.02],
    uvFn: woodUV,
    color: 0xffffff,
  });
  // 선반 받침
  for (const sx of [-1, 1]) {
    B.paint.add(roundedBox(0.04, 0.16, 0.2, 0.012, 2), {
      pos: [sx * (W.x1 - 0.1), L.ledgeTop - ledgeT - 0.08, wz - L.wallT - 0.1],
      color: PAL.trimDeep,
    });
  }

  /* ---------- 카운터 (나무 상판 + 민트 수납장) ---------- */
  const ctZ0 = wz;
  const ctZ1 = 0.22;
  const ctD = ctZ1 - ctZ0;
  B.wood.add(roundedBox(halfW * 2 - 0.02, 0.06, ctD, 0.024, 3), {
    pos: [0, Y - 0.03, (ctZ0 + ctZ1) / 2],
    uvFn: woodUV,
    color: 0xffffff,
    colorFn: (c, p) => {
      // 벽 쪽 모서리 살짝 어둡게 (AO)
      c.multiplyScalar(0.78 + 0.22 * smooth(wz, wz + 0.18, p.z));
    },
  });
  B.paint.add(roundedBox(halfW * 2 - 0.1, Y - 0.06, ctD - 0.08, 0.03, 2), {
    pos: [0, (Y - 0.06) / 2, (ctZ0 + ctZ1) / 2 - 0.04],
    color: PAL.cabinet,
  });
  // 수납장 문 (세로 화면에서 보이는 카운터 앞면)
  const cabFront = ctZ1 - 0.08;
  for (let i = 0; i < 6; i++) {
    const dx = -1.875 + i * 0.75;
    B.paint.add(roundedBox(0.68, 0.6, 0.025, 0.03, 3), {
      pos: [dx, 0.44, cabFront + 0.006],
      color: 0xb3ddcd,
      colorFn: (c, p) => c.multiplyScalar(0.86 + 0.14 * smooth(0.14, 0.74, p.y)),
    });
    B.gloss.add(new THREE.SphereGeometry(0.022, 14, 10), {
      pos: [dx + (i % 2 ? -0.27 : 0.27), 0.66, cabFront + 0.025],
      scale: [1, 1, 0.7],
      color: PAL.cream,
    });
  }
  B.paint.add(roundedBox(halfW * 2 - 0.1, 0.07, 0.03, 0.01, 2), { pos: [0, 0.035, cabFront + 0.01], color: PAL.trimDeep });
  // 벽 아래 걸레받이 느낌 띠 (카운터 바로 위 백스플래시 줄눈)
  B.gloss.add(roundedBox(halfW * 2, 0.022, 0.02, 0.008, 2), { pos: [0, Y + 0.011, wz + 0.01], color: PAL.trim });

  /* ---------- 메뉴판 (그림만) ---------- */
  const mw = 1.5;
  const mh = mw * (288 / 1024);
  const my = upperY + 0.06 + mh / 2;
  B.wood.add(roundedBox(mw + 0.07, mh + 0.07, 0.035, 0.02, 3), {
    pos: [0, my, wz + 0.02],
    uvFn: (p) => [p.x / WOOD_U, p.y / WOOD_V],
    color: 0xd9b48a,
  });
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), M.menu);
  menu.position.set(0, my, wz + 0.039);
  menu.receiveShadow = true;
  group.add(menu);

  /* ---------- 옆벽·천장·바닥 ---------- */
  for (const sx of [-1, 1]) {
    const g = new THREE.PlaneGeometry(back - wz, roomH);
    g.rotateY(-sx * Math.PI / 2);
    B.tile.add(g, {
      pos: [sx * halfW, roomH / 2, (back + wz) / 2],
      color: PAL.tile,
      uvFn: uvSide,
      colorFn: (c, p) => c.multiplyScalar(0.92 + 0.08 * smooth(0.5, 2.0, p.y)),
    });
    // 옆벽 위 칠
    const g2 = new THREE.PlaneGeometry(back - wz, roomH - upperY);
    g2.rotateY(-sx * Math.PI / 2);
    B.paint.add(g2, { pos: [sx * (halfW - 0.005), upperY + (roomH - upperY) / 2, (back + wz) / 2], color: PAL.paint });
    B.gloss.add(roundedBox(0.03, 0.05, back - wz, 0.012, 2), { pos: [sx * (halfW - 0.012), upperY, (back + wz) / 2], color: PAL.trim });
  }
  const ceil = new THREE.PlaneGeometry(halfW * 2, back - wz);
  ceil.rotateX(Math.PI / 2);
  B.paint.add(ceil, { pos: [0, roomH, (back + wz) / 2], color: PAL.paint, colorFn: (c) => c.multiplyScalar(1.3) });
  const floor = new THREE.PlaneGeometry(halfW * 2, back - wz);
  floor.rotateX(-Math.PI / 2);
  B.paint.add(floor, { pos: [0, 0, (back + wz) / 2], color: 0xd9b48f });
  const backWall = new THREE.PlaneGeometry(halfW * 2, roomH);
  backWall.rotateY(Math.PI);
  B.paint.add(backWall, { pos: [0, roomH / 2, back], color: PAL.paint });

  /* ---------- 펜던트 조명 ---------- */
  const lamps = [];
  for (const sx of [-1, 1]) {
    const lx = sx * 0.62;
    const lz = -0.05;
    const ly = 2.24;
    B.metal.add(new THREE.CylinderGeometry(0.004, 0.004, roomH - ly - 0.1, 6), {
      pos: [lx, ly + 0.1 + (roomH - ly - 0.1) / 2, lz],
      color: PAL.charcoal,
    });
    const shade = lathe(
      [
        [0.16, 0],
        [0.158, 0.01],
        [0.13, 0.05],
        [0.08, 0.09],
        [0.03, 0.11],
        [0.02, 0.12],
        [0, 0.12],
      ],
      32
    );
    B.gloss.add(shade, { pos: [lx, ly, lz], color: PAL.trim });
    // 안쪽(아래에서 보이는 면) - 크림
    const inner = lathe(
      [
        [0, 0.115],
        [0.05, 0.1],
        [0.12, 0.05],
        [0.152, 0.008],
      ],
      32
    );
    B.paint.add(inner, { pos: [lx, ly, lz], color: PAL.cream });
    B.glow.add(new THREE.SphereGeometry(0.05, 16, 12), {
      pos: [lx, ly + 0.03, lz],
      colorFn: (c) => c.setRGB(1.6, 1.25, 0.8),
    });
    lamps.push(new THREE.Vector3(lx, ly - 0.02, lz));
  }

  /* ---------- 양옆 소품 (넓은 화면에서 보임) ---------- */
  // 왼쪽: 화분 (창 왼쪽 벽은 사진 벽)
  plant(B, -1.98, Y, -0.95);
  // 오른쪽: 세트 메뉴 기계(튀김기·주스 기계·컵 탑)는 main.js가 놓는다
  plant(B, 2.05, Y, -1.02);

  const meshes = {
    tile: B.tile.mesh(M.tile),
    paint: B.paint.mesh(M.paint),
    gloss: B.gloss.mesh(M.gloss),
    metal: B.metal.mesh(M.metal),
    wood: B.wood.mesh(M.wood),
    glow: B.glow.mesh(M.glow, { cast: false, receive: false }),
  };
  for (const k in meshes) group.add(meshes[k]);
  return { group, lamps, menu };
}

/** 둥근 화분 + 동글 잎 */
function plant(B, x, y, z) {
  B.gloss.add(
    lathe(
      [
        [0, 0],
        [0.07, 0],
        [0.085, 0.02],
        [0.095, 0.12],
        [0.105, 0.13],
        [0.1, 0.145],
        [0.085, 0.14],
        [0, 0.14],
      ],
      24
    ),
    { pos: [x, y, z], color: 0xe9a283 }
  );
  const r = rng(Math.round(x * 100));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r();
    const rr = i === 0 ? 0 : 0.05 + r() * 0.03;
    B.paint.add(new THREE.SphereGeometry(1, 14, 10), {
      pos: [x + Math.cos(a) * rr, y + 0.19 + r() * 0.08 + (i === 0 ? 0.06 : 0), z + Math.sin(a) * rr],
      scale: [0.06, 0.07, 0.06],
      color: i % 2 ? PAL.leafA : PAL.leafB,
    });
  }
}
