/**
 * 무대 4곳 (기획서 §5 변주 축, 이름은 §12): 배경·바닥·빛 색·관객 동물. 음악은 music.js SONGS.
 * 관객 동물은 primitive 조합 (구 + 귀 모양), 응원봉을 든다. 품질 단계(decor)로 장식 수를 줄인다.
 */
import * as THREE from '../vendor/three.module.min.js';

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function planks(base, alt, line) {
  return (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? alt : base;
      ctx.fillRect(0, (i * h) / 8, w, h / 8 - 3);
      ctx.fillStyle = line;
      ctx.fillRect(0, ((i + 1) * h) / 8 - 3, w, 3);
    }
  };
}

function gradient(stops) {
  return (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
}

/**
 * 테마: bg(배경색·안개) · sky(반구광 위) · ground(반구광 아래) · spots [호야, 나] 색 · floor(바닥 그림) ·
 *       backdrop(뒤 그림) · animals(관객 종류) · decor(장식 만들기)
 */
export const THEMES = {
  dojang: {
    bg: 0x6a4a3a,
    sky: 0xfff1dc,
    ground: 0x7a5a44,
    spots: [0xffd9a0, 0xfff0d8],
    exposure: 1.05,
    floor: planks('#c98f5a', '#c28552', 'rgba(80,40,20,0.25)'),
    backdrop: (ctx, w, h) => {
      gradient([[0, '#f6e2c0'], [1, '#d9b88c']])(ctx, w, h);
      // 나무 벽 판
      ctx.fillStyle = 'rgba(120,70,40,0.18)';
      for (let x = 0; x < w; x += w / 12) ctx.fillRect(x, 0, 4, h);
      // 햇살 창문
      for (const cx of [w * 0.2, w * 0.5, w * 0.8]) {
        ctx.fillStyle = '#fffbe9';
        ctx.fillRect(cx - 60, h * 0.18, 120, 150);
        ctx.strokeStyle = '#8b5a36';
        ctx.lineWidth = 10;
        ctx.strokeRect(cx - 60, h * 0.18, 120, 150);
        ctx.beginPath();
        ctx.moveTo(cx, h * 0.18);
        ctx.lineTo(cx, h * 0.18 + 150);
        ctx.moveTo(cx - 60, h * 0.18 + 75);
        ctx.lineTo(cx + 60, h * 0.18 + 75);
        ctx.stroke();
      }
      // 태극 느낌 대신 둥근 해 문양 (글자 없음)
      ctx.fillStyle = 'rgba(255,190,90,0.35)';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.78, 70, 0, Math.PI * 2);
      ctx.fill();
    },
    animals: [['puppy', 0xc8915c], ['bear', 0x9a6b47], ['puppy', 0xf1e2c8], ['bear', 0xd3a06b]],
    sticks: [0xffd34d, 0xff8a5c],
    decor: (g, n) => {
      // 햇살 기둥 (창문에서 내려오는 빛)
      const mat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending });
      for (let i = 0; i < Math.max(1, Math.round(3 * n)); i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 4.2), mat);
        m.position.set(-2.2 + i * 2.2, 1.6, -1.3);
        m.rotation.z = 0.35;
        g.add(m);
      }
    },
  },
  cherry: {
    bg: 0x8a5a7a,
    sky: 0xffe6f0,
    ground: 0x6a7a52,
    spots: [0xffc4dc, 0xfff0f6],
    exposure: 1.05,
    floor: planks('#e0b48a', '#d8a97c', 'rgba(90,50,30,0.2)'),
    backdrop: (ctx, w, h) => {
      gradient([[0, '#ffd9e8'], [0.6, '#ffeef4'], [1, '#b8d99a']])(ctx, w, h);
      ctx.fillStyle = '#a6cf88';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.75);
      for (let x = 0; x <= w; x += 20) ctx.lineTo(x, h * 0.72 - Math.sin(x / 90) * 18);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fill();
      for (let i = 0; i < 14; i++) {
        const x = (i / 13) * w;
        ctx.fillStyle = i % 2 ? 'rgba(255,170,200,0.75)' : 'rgba(255,200,220,0.8)';
        ctx.beginPath();
        ctx.arc(x, h * 0.62 - (i % 3) * 14, 52 + (i % 4) * 8, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    animals: [['rabbit', 0xfaf4ee], ['squirrel', 0xc98450], ['rabbit', 0xe8d4c8], ['squirrel', 0xa86a3c]],
    sticks: [0xff8fbf, 0xffd0e4],
    petals: true,
    decor: (g, n) => {
      const trunk = new THREE.MeshStandardMaterial({ color: 0x7a4b34, roughness: 0.9 });
      const blossom = [0xffb3cf, 0xffc9dc, 0xff9cc0].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
      const spots = [[-2.9, -1.2], [2.9, -1.2], [-3.6, -0.2], [3.6, -0.2]];
      for (let i = 0; i < Math.max(2, Math.round(spots.length * n)); i++) {
        const [x, z] = spots[i];
        const t = new THREE.Group();
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 1.6, 8), trunk);
        tr.position.y = 0.8;
        t.add(tr);
        for (let k = 0; k < 4; k++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.55 - k * 0.06, 12, 9), blossom[k % 3]);
          b.position.set(Math.cos(k * 1.7) * 0.4, 1.8 + (k % 2) * 0.3, Math.sin(k * 1.7) * 0.3);
          t.add(b);
        }
        t.position.set(x, 0, z);
        g.add(t);
      }
    },
  },
  beach: {
    bg: 0x5aa6c8,
    sky: 0xe8f8ff,
    ground: 0xd9c08a,
    spots: [0xfff0c8, 0xe6fbff],
    exposure: 1.0,
    floor: planks('#e8cf9e', '#dfc392', 'rgba(120,90,50,0.2)'),
    backdrop: (ctx, w, h) => {
      gradient([[0, '#8fd3f4'], [0.55, '#d8f3ff'], [0.56, '#3fa5d0'], [1, '#2b86b5']])(ctx, w, h);
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.25, 60, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 5;
      for (let r = 0; r < 5; r++) {
        ctx.beginPath();
        const y = h * 0.62 + r * 34;
        for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x / 40 + r) * 6);
        ctx.stroke();
      }
    },
    animals: [['penguin', 0x2f3a4a], ['duck', 0xffe066], ['penguin', 0x3a4658], ['duck', 0xfff3c0]],
    sticks: [0x6fe0ff, 0xffe066],
    waves: true,
    decor: (g, n) => {
      const sand = new THREE.MeshStandardMaterial({ color: 0xf0dca8, roughness: 1 });
      const shell = new THREE.MeshStandardMaterial({ color: 0xffc0b0, roughness: 0.6 });
      for (let i = 0; i < Math.max(2, Math.round(6 * n)); i++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), shell);
        s.scale.set(1, 0.5, 1);
        s.position.set((i % 2 ? 1 : -1) * (2.5 + (i % 3) * 0.3), 0.02, 0.4 + i * 0.12);
        g.add(s);
      }
      const dune = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), sand);
      dune.scale.set(1.6, 0.25, 1);
      dune.position.set(-3.4, -0.1, -1.0);
      g.add(dune);
      const d2 = dune.clone();
      d2.position.x = 3.4;
      g.add(d2);
    },
  },
  night: {
    bg: 0x141a3a,
    sky: 0xb8c8ff,
    ground: 0x2a2440,
    spots: [0xc8d4ff, 0xfff4d8],
    exposure: 1.15,
    floor: planks('#6a5878', '#625070', 'rgba(20,10,40,0.3)'),
    backdrop: (ctx, w, h) => {
      gradient([[0, '#0f1638'], [0.7, '#2b2f6a'], [1, '#4a3f7a']])(ctx, w, h);
      for (let i = 0; i < 160; i++) {
        const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        const y = (Math.sin(i * 78.233) * 12543.123) % 1;
        ctx.fillStyle = `rgba(255,255,230,${0.4 + (i % 5) * 0.12})`;
        ctx.beginPath();
        ctx.arc(Math.abs(x) * w, Math.abs(y) * h * 0.75, 1 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff6c8';
      ctx.beginPath();
      ctx.arc(w * 0.2, h * 0.22, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f1638';
      ctx.beginPath();
      ctx.arc(w * 0.2 + 22, h * 0.22 - 10, 48, 0, Math.PI * 2);
      ctx.fill();
    },
    animals: [['owl', 0x9a7a5a], ['cat', 0x8a8aa0], ['owl', 0xc8a878], ['cat', 0xf0b070]],
    sticks: [0xa0c0ff, 0xfff08a],
    twinkle: true,
    decor: (g, n) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfff2a8 });
      for (let i = 0; i < Math.max(4, Math.round(14 * n)); i++) {
        const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.05 + (i % 3) * 0.02, 0), mat);
        s.position.set(-3.4 + (i / 13) * 6.8, 2.3 + Math.sin(i * 2.1) * 0.5, -1.5);
        s.userData.twinkle = i;
        g.add(s);
      }
    },
  },
};

/* ---------- 관객 동물 ---------- */

const lam = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 });

/**
 * kind: puppy | bear | rabbit | squirrel | penguin | duck | owl | cat
 * 반환 Group (userData: { body, head, stick, tip, tipMat }) — 앉은 키 ≈ 0.55
 */
export function buildAnimal(kind, color, stickColor) {
  const g = new THREE.Group();
  const furMat = lam(color);
  const light = lam(new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.55).getHex());
  const ink = lam(0x2b211c);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 9), furMat);
  body.scale.set(1, 1.05, 0.9);
  body.position.y = 0.17;
  body.castShadow = true;
  g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), kind === 'penguin' ? lam(0xffffff) : light);
  belly.scale.set(1, 1.1, 0.5);
  belly.position.set(0, 0.16, 0.11);
  g.add(belly);
  const head = new THREE.Group();
  head.position.y = 0.4;
  g.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), furMat);
  skull.castShadow = true;
  head.add(skull);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), ink);
    eye.position.set(sx * 0.05, 0.02, 0.125);
    head.add(eye);
    let ear = null;
    if (kind === 'bear') {
      ear = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), furMat);
      ear.position.set(sx * 0.1, 0.11, 0);
    } else if (kind === 'puppy') {
      ear = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), light);
      ear.scale.set(0.6, 1.3, 0.5);
      ear.position.set(sx * 0.13, 0.0, 0);
    } else if (kind === 'rabbit') {
      ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.14, 4, 8), furMat);
      ear.position.set(sx * 0.05, 0.2, 0);
      ear.rotation.z = -sx * 0.15;
    } else if (kind === 'squirrel' || kind === 'cat') {
      ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 6), furMat);
      ear.position.set(sx * 0.08, 0.13, 0);
      ear.rotation.z = -sx * 0.2;
    } else if (kind === 'owl') {
      ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 5), furMat);
      ear.position.set(sx * 0.09, 0.13, 0);
      const ring = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), light);
      ring.scale.z = 0.4;
      ring.position.set(sx * 0.05, 0.02, 0.11);
      head.add(ring);
    }
    if (ear) head.add(ear);
  }
  if (kind === 'penguin' || kind === 'duck' || kind === 'owl') {
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 6), lam(0xffa53a));
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.03, 0.15);
    head.add(beak);
  } else {
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), ink);
    nose.position.set(0, -0.03, 0.14);
    head.add(nose);
  }
  if (kind === 'squirrel') {
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), furMat);
    tail.scale.set(0.7, 1.5, 0.7);
    tail.position.set(0, 0.28, -0.16);
    g.add(tail);
  }
  // 응원봉: 손잡이 + 빛나는 끝
  const stick = new THREE.Group();
  stick.position.set(0.14, 0.22, 0.06);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), lam(0xf4f4f4));
  handle.position.y = 0.09;
  stick.add(handle);
  const tipMat = new THREE.MeshStandardMaterial({ color: stickColor, emissive: stickColor, emissiveIntensity: 0.9, roughness: 0.4 });
  const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.07, 4, 8), tipMat);
  tip.position.y = 0.22;
  stick.add(tip);
  stick.rotation.z = -0.3;
  g.add(stick);
  g.userData = { body, head, stick, tip, tipMat, baseColor: new THREE.Color(stickColor) };
  return g;
}
