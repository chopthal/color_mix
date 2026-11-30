/**
 * 매직 그릴: 둥근 법랑 몸통 + 석쇠 + 은은한 주황 불빛(불꽃 없음) + 앞쪽 동그란 램프·손잡이 + 뒤집개.
 * 패티는 게임(game.js)이 올린다. 뒤집개는 독립 오브젝트(통통 힌트·뒤집기 동작).
 */
import * as THREE from '../../vendor/three.module.min.js';
import { PAL } from '../config.js';
import { Batch, roundedBox, mixHex, smooth, capsule } from '../geo.js';

export const GRILL = {
  w: 0.6,
  d: 0.46,
  bodyH: 0.15,
  feet: 0.022,
};

export function buildGrill(M) {
  const group = new THREE.Group();
  const paint = new Batch();
  const gloss = new Batch();
  const metal = new Batch();
  const glow = new Batch();
  const { w, d, bodyH, feet } = GRILL;
  const top = feet + bodyH;

  // 몸통 (법랑)
  gloss.add(roundedBox(w, bodyH, d, 0.055, 4), {
    pos: [0, feet + bodyH / 2, 0],
    color: PAL.grill,
    colorFn: (c, p) => c.multiplyScalar(0.82 + 0.18 * smooth(feet, top, p.y)),
  });
  // 앞면 띠
  gloss.add(roundedBox(w * 0.84, 0.05, 0.02, 0.01, 2), { pos: [0, feet + 0.055, d / 2 - 0.002], color: PAL.cream });
  // 발
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      paint.add(new THREE.CylinderGeometry(0.022, 0.026, feet, 12), {
        pos: [sx * (w / 2 - 0.07), feet / 2, sz * (d / 2 - 0.07)],
        color: PAL.charcoal,
      });
    }
  }
  // 윗판 홈 (짙은 회색)
  metal.add(roundedBox(w - 0.07, 0.016, d - 0.07, 0.012, 2), {
    pos: [0, top - 0.004, 0],
    color: PAL.charcoal,
  });
  // 은은한 주황 불빛 판 (가운데 밝고 가장자리 어두움)
  const gp = new THREE.PlaneGeometry(w - 0.1, d - 0.1, 12, 8);
  gp.rotateX(-Math.PI / 2);
  glow.add(gp, {
    pos: [0, top + 0.0055, 0],
    colorFn: (c, p) => {
      const ex = Math.abs(p.x) / ((w - 0.1) / 2);
      const ez = Math.abs(p.z) / ((d - 0.1) / 2);
      const e = Math.max(ex, ez);
      mixHex(c, 0xffa755, 0x7a3e2a, smooth(0.62, 1.0, e));
      c.multiplyScalar(1.15);
    },
  });
  // 석쇠 막대
  const bars = 9;
  for (let i = 0; i < bars; i++) {
    const z = -((d - 0.11) / 2) + ((d - 0.11) * i) / (bars - 1);
    metal.add(capsule(0.0065, w - 0.12, 3, 8), {
      pos: [0, top + 0.016, z],
      rot: [0, 0, Math.PI / 2],
      color: PAL.steel,
    });
  }
  for (const sx of [-1, 1]) {
    metal.add(capsule(0.008, d - 0.1, 3, 8), {
      pos: [sx * (w / 2 - 0.055), top + 0.013, 0],
      rot: [Math.PI / 2, 0, 0],
      color: PAL.steel,
    });
  }
  // 앞 손잡이 2개 + 동그란 램프
  for (const sx of [-1, 1]) {
    gloss.add(new THREE.CylinderGeometry(0.026, 0.028, 0.022, 20), {
      pos: [sx * 0.19, feet + 0.085, d / 2 + 0.004],
      rot: [Math.PI / 2, 0, 0],
      color: PAL.cream,
    });
    gloss.add(roundedBox(0.008, 0.03, 0.01, 0.003, 1), {
      pos: [sx * 0.19, feet + 0.094, d / 2 + 0.017],
      color: PAL.grillDeep,
    });
  }
  gloss.add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 24), {
    pos: [0, feet + 0.092, d / 2 - 0.001],
    rot: [Math.PI / 2, 0, 0],
    color: PAL.cream,
  });
  glow.add(new THREE.SphereGeometry(0.021, 16, 10), {
    pos: [0, feet + 0.092, d / 2 + 0.002],
    scale: [1, 1, 0.55],
    colorFn: (c, p, n) => {
      mixHex(c, 0xffe7a8, 0xffa95a, smooth(0.2, 0.9, 1 - n.z));
      c.multiplyScalar(1.1);
    },
  });

  const meshes = [paint.mesh(M.paint), gloss.mesh(M.gloss), metal.mesh(M.metal), glow.mesh(M.glow, { cast: false, receive: false })];
  for (const me of meshes) group.add(me);

  // 뒤집개 (오른쪽 옆에 기대 둠) — 독립 오브젝트: 통통 힌트·뒤집기 동작
  const spat = new Batch();
  spat.add(roundedBox(0.09, 0.006, 0.11, 0.003, 2), { pos: [0, 0.006, -0.05], rot: [0.08, 0, 0], color: PAL.steel });
  spat.add(capsule(0.005, 0.05, 2, 6), { pos: [0, 0.012, 0.022], rot: [Math.PI / 2 - 0.25, 0, 0], color: PAL.steel });
  spat.add(capsule(0.016, 0.11, 4, 12), { pos: [0, 0.03, 0.1], rot: [Math.PI / 2 - 0.25, 0, 0], color: PAL.woodDark });
  const spatula = new THREE.Group();
  const spMesh = spat.mesh(M.gloss, { cast: false });
  spatula.add(spMesh);
  spatula.position.set(w / 2 + 0.06, 0, 0.04);
  spatula.rotation.y = -0.12;
  spatula.userData.home = { pos: spatula.position.clone(), rotY: spatula.rotation.y };
  group.add(spatula);

  // 불빛 (그림자 없음)
  const light = new THREE.PointLight(0xffa15a, 0.55, 0.9, 2);
  light.position.set(0, top + 0.06, 0);
  group.add(light);

  return {
    group,
    light,
    spatula,
    /** 패티가 놓이는 석쇠 윗면(그릴 로컬) */
    pattySpot: new THREE.Vector3(0.0, top + 0.023, 0.01),
    steamOrigin: new THREE.Vector3(0.0, top + 0.07, 0.01),
  };
}
