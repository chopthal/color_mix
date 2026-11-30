/**
 * 절차적 캔버스 텍스처 (외부 이미지 0). 크기는 텍스처 예산(≤ 8MB)을 위해 작게 유지.
 * 모든 텍스처는 TEXTURES 목록에 등록 → 디버그에서 메모리 합계 계산.
 */
import * as THREE from '../vendor/three.module.min.js';
import { rng } from './geo.js';

export const TEXTURES = [];

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function register(c, { repeat = false, srgb = true, aniso = 1, mips = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = mips;
  if (!mips) t.minFilter = THREE.LinearFilter;
  TEXTURES.push(t);
  return t;
}

/** 대략적인 GPU 메모리(바이트): RGBA8 × (밉맵 1.33) */
export function textureBytes() {
  let b = 0;
  for (const t of TEXTURES) {
    const img = t.image;
    b += img.width * img.height * 4 * (t.generateMipmaps ? 1.333 : 1);
  }
  return Math.round(b);
}

/** 크림색 지하철 타일 (가로 4 × 세로 8, 엇갈림). 실제 0.6m × 0.6m 한 장. 맵 + 범프 겸용 */
export function tileTexture(aniso) {
  const W = 512;
  const [c, g] = canvas(W, W);
  const r = rng(7);
  g.fillStyle = '#cfc2ab';
  g.fillRect(0, 0, W, W);
  const tw = W / 4;
  const th = W / 8;
  const gap = 5;
  for (let row = 0; row < 8; row++) {
    const off = row % 2 ? tw / 2 : 0;
    for (let col = -1; col < 5; col++) {
      const x = col * tw + off + gap / 2;
      const y = row * th + gap / 2;
      const w = tw - gap;
      const h = th - gap;
      const v = 0.96 + r() * 0.05;
      const base = [255 * v, 251 * v, 244 * v].map((n) => Math.min(255, n | 0));
      const grad = g.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, `rgb(${base[0]},${base[1]},${base[2]})`);
      grad.addColorStop(0.82, `rgb(${base[0] - 6},${base[1] - 8},${base[2] - 10})`);
      grad.addColorStop(1, `rgb(${base[0] - 26},${base[1] - 30},${base[2] - 34})`);
      g.fillStyle = grad;
      const rr = 7;
      g.beginPath();
      g.roundRect(x, y, w, h, rr);
      g.fill();
      // 위쪽 하이라이트 (유약 느낌)
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath();
      g.roundRect(x + 6, y + 4, w * (0.35 + r() * 0.3), 4, 2);
      g.fill();
    }
  }
  return register(c, { repeat: true, aniso });
}

/** 꿀색 나뭇결 (u = 결 방향). 실제 1.2m × 0.3m 한 장 */
export function woodTexture(aniso) {
  const W = 512;
  const H = 128;
  const [c, g] = canvas(W, H);
  const r = rng(11);
  g.fillStyle = '#f2c48e';
  g.fillRect(0, 0, W, H);
  // 판자 이음 (세로 방향 4장)
  for (let p = 0; p < 4; p++) {
    const y0 = (p * H) / 4;
    const tone = 0.94 + r() * 0.1;
    g.fillStyle = `rgba(${(236 * tone) | 0},${(186 * tone) | 0},${(132 * tone) | 0},1)`;
    g.fillRect(0, y0, W, H / 4);
    for (let k = 0; k < 9; k++) {
      const yy = y0 + 2 + r() * (H / 4 - 4);
      g.strokeStyle = `rgba(160,98,50,${0.16 + r() * 0.22})`;
      g.lineWidth = 0.8 + r() * 1.6;
      g.beginPath();
      for (let x = 0; x <= W; x += 16) {
        const y = yy + Math.sin(x * 0.012 + k + p * 3) * 2.2 + Math.sin(x * 0.041 + k * 2) * 0.8;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(150,95,50,0.35)';
    g.fillRect(0, y0, W, 1.5);
  }
  return register(c, { repeat: true, aniso });
}

/** 접촉 그림자 블롭 (가운데 진함 → 가장자리 투명) */
export function blobTexture() {
  const S = 64;
  const [c, g] = canvas(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return register(c, { srgb: false });
}

/* ---------- 그림 아이콘 (말풍선·메뉴판 공용, 글자 없음) ---------- */

const INK = '#3d2b1f';

function stroke(g, w) {
  g.lineWidth = w;
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

/** 층 아이콘: kind = bunTop | bunBottom | patty | cheese | lettuce | tomato. (cx, y=아래 기준) 반환 = 높이 */
const RAINBOW_CSS = ['#ef8f8f', '#f6b26b', '#f5d76e', '#9fd38a', '#8ec3ea', '#b79ce3'];
function rainbowFill(g, x0, w) {
  const grad = g.createLinearGradient(x0, 0, x0 + w, 0);
  RAINBOW_CSS.forEach((c, i) => {
    grad.addColorStop(i / RAINBOW_CSS.length, c);
    grad.addColorStop((i + 1) / RAINBOW_CSS.length - 0.001, c);
  });
  return grad;
}

export function drawLayer(g, kind, cx, yBottom, w, lw = 8) {
  const x0 = cx - w / 2;
  g.save();
  const rainbow = kind === 'rbunTop' || kind === 'rbunBottom';
  if (kind === 'rbunTop') kind = 'bunTop';
  if (kind === 'rbunBottom') kind = 'bunBottom';
  if (kind === 'bunTop') {
    const h = w * 0.36;
    g.beginPath();
    g.moveTo(x0, yBottom);
    g.bezierCurveTo(x0 - w * 0.02, yBottom - h * 1.05, x0 + w * 0.25, yBottom - h * 1.32, cx, yBottom - h * 1.32);
    g.bezierCurveTo(x0 + w * 0.75, yBottom - h * 1.32, x0 + w * 1.02, yBottom - h * 1.05, x0 + w, yBottom);
    g.closePath();
    const grad = g.createLinearGradient(0, yBottom - h * 1.3, 0, yBottom);
    grad.addColorStop(0, '#dd8b3e');
    grad.addColorStop(1, '#f0b866');
    g.fillStyle = rainbow ? rainbowFill(g, x0, w) : grad;
    g.fill();
    stroke(g, lw);
    // 하이라이트
    g.beginPath();
    g.ellipse(cx - w * 0.2, yBottom - h * 0.95, w * 0.13, h * 0.13, -0.3, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,240,210,0.7)';
    g.fill();
    // 깨
    g.fillStyle = '#fff6e2';
    const seeds = [
      [-0.22, 0.55], [0.0, 0.85], [0.2, 0.6], [-0.05, 0.45], [0.32, 0.35], [-0.34, 0.28], [0.12, 1.05], [-0.15, 0.95],
    ];
    for (const [sx, sy] of seeds) {
      g.beginPath();
      g.ellipse(cx + sx * w, yBottom - h * sy, w * 0.03, w * 0.017, sx * 1.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    return h * 1.32;
  }
  if (kind === 'bunBottom') {
    const h = w * 0.17;
    g.beginPath();
    g.roundRect(x0, yBottom - h, w, h, [h * 0.25, h * 0.25, h * 0.55, h * 0.55]);
    const grad = g.createLinearGradient(0, yBottom - h, 0, yBottom);
    grad.addColorStop(0, '#f7dca6');
    grad.addColorStop(0.3, '#eab267');
    grad.addColorStop(1, '#df9c4e');
    g.fillStyle = rainbow ? rainbowFill(g, x0, w) : grad;
    g.fill();
    stroke(g, lw);
    g.restore();
    return h;
  }
  if (kind === 'patty') {
    const h = w * 0.16;
    g.beginPath();
    g.roundRect(x0 + w * 0.01, yBottom - h, w * 0.98, h, h * 0.48);
    g.fillStyle = '#8f5434';
    g.fill();
    stroke(g, lw);
    g.fillStyle = '#b06f45';
    g.beginPath();
    g.roundRect(x0 + w * 0.12, yBottom - h * 0.78, w * 0.4, h * 0.22, h * 0.11);
    g.fill();
    g.fillStyle = '#6f3e25';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.arc(x0 + w * (0.18 + i * 0.13), yBottom - h * (0.32 + (i % 2) * 0.18), w * 0.014, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    return h;
  }
  if (kind === 'cheese') {
    const h = w * 0.07;
    const d = w * 0.09;
    g.beginPath();
    g.moveTo(x0 - w * 0.03, yBottom - h);
    g.lineTo(x0 + w * 1.03, yBottom - h);
    g.lineTo(x0 + w * 1.03, yBottom);
    // 흘러내림
    const drips = [0.86, 0.62, 0.34, 0.1];
    let px = x0 + w * 1.03;
    for (const f of drips) {
      const dx = x0 + w * f;
      g.lineTo(dx + w * 0.06, yBottom);
      g.quadraticCurveTo(dx + w * 0.055, yBottom + d, dx, yBottom + d);
      g.quadraticCurveTo(dx - w * 0.055, yBottom + d, dx - w * 0.06, yBottom);
      px = dx;
    }
    g.lineTo(x0 - w * 0.03, yBottom);
    g.closePath();
    g.fillStyle = '#ffc84c';
    g.fill();
    stroke(g, lw);
    g.restore();
    return h;
  }
  if (kind === 'lettuce') {
    const h = w * 0.08;
    g.beginPath();
    g.moveTo(x0 - w * 0.04, yBottom);
    for (let i = 0; i <= 12; i++) {
      const x = x0 - w * 0.04 + (w * 1.08 * i) / 12;
      g.quadraticCurveTo(x - w * 0.045, yBottom - h * (i % 2 ? 1.6 : 0.6), x, yBottom - h);
    }
    g.lineTo(x0 + w * 1.04, yBottom);
    g.closePath();
    g.fillStyle = '#8fcf66';
    g.fill();
    stroke(g, lw);
    g.restore();
    return h;
  }
  if (kind === 'tomato') {
    const h = w * 0.08;
    g.beginPath();
    g.roundRect(x0 + w * 0.06, yBottom - h, w * 0.4, h, h / 2);
    g.roundRect(x0 + w * 0.54, yBottom - h, w * 0.4, h, h / 2);
    g.fillStyle = '#ee6a55';
    g.fill();
    stroke(g, lw);
    g.restore();
    return h;
  }
  g.restore();
  return 0;
}

/** 버거 아이콘 (아래→위 층 배열). 층 사이 간격 gap */
export function drawBurgerIcon(g, layers, cx, yBottom, w, gap, lw) {
  let y = yBottom;
  for (const k of layers) {
    const h = drawLayer(g, k, cx, y, w, lw);
    y -= h + gap;
  }
  return yBottom - y;
}

/** 메뉴판: 칠판 + 그림 3개(버거·감자튀김·음료) + 분필 별 */
export function menuTexture() {
  const W = 1024;
  const H = 288;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#4a6458';
  g.fillRect(0, 0, W, H);
  // 분필 얼룩
  const r = rng(5);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(255,255,255,${0.015 + r() * 0.03})`;
    g.beginPath();
    g.ellipse(r() * W, r() * H, 30 + r() * 90, 10 + r() * 30, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // 칸 (둥근 카드)
  const cards = [W * 0.2, W * 0.5, W * 0.8];
  for (const cx of cards) {
    g.beginPath();
    g.roundRect(cx - 120, 28, 240, H - 56, 34);
    g.fillStyle = 'rgba(255,250,240,0.1)';
    g.fill();
    g.setLineDash([14, 12]);
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,248,232,0.65)';
    g.stroke();
    g.setLineDash([]);
  }
  // 버거
  drawBurgerIcon(g, ['bunBottom', 'patty', 'cheese', 'lettuce', 'bunTop'], cards[0], H - 64, 170, 3, 6);
  // 감자튀김
  {
    const cx = cards[1];
    const yb = H - 58;
    g.save();
    const fries = [-46, -26, -8, 10, 28, 44, -36, 18, 0];
    fries.forEach((dx, i) => {
      g.save();
      g.translate(cx + dx, yb - 96);
      g.rotate(dx * 0.006 + (i % 2 ? 0.08 : -0.06));
      g.beginPath();
      g.roundRect(-10, -70 - (i % 3) * 12, 20, 110, 6);
      g.fillStyle = '#ffd36e';
      g.fill();
      stroke(g, 5);
      g.restore();
    });
    g.beginPath();
    g.moveTo(cx - 70, yb - 104);
    g.lineTo(cx + 70, yb - 104);
    g.lineTo(cx + 54, yb);
    g.quadraticCurveTo(cx, yb + 12, cx - 54, yb);
    g.closePath();
    g.fillStyle = '#ec8a73';
    g.fill();
    stroke(g, 6);
    g.beginPath();
    g.arc(cx, yb - 56, 20, 0, Math.PI * 2);
    g.fillStyle = '#fff3e0';
    g.fill();
    stroke(g, 4);
    g.restore();
  }
  // 음료
  {
    const cx = cards[2];
    const yb = H - 58;
    g.save();
    g.beginPath();
    g.moveTo(cx + 6, yb - 150);
    g.lineTo(cx + 30, yb - 210);
    g.lineTo(cx + 46, yb - 210);
    g.lineWidth = 10;
    g.strokeStyle = '#86c4b0';
    g.lineCap = 'round';
    g.stroke();
    g.beginPath();
    g.moveTo(cx - 58, yb - 150);
    g.lineTo(cx + 58, yb - 150);
    g.lineTo(cx + 44, yb);
    g.quadraticCurveTo(cx, yb + 10, cx - 44, yb);
    g.closePath();
    g.fillStyle = '#f3bcb6';
    g.fill();
    stroke(g, 6);
    g.beginPath();
    g.roundRect(cx - 66, yb - 166, 132, 22, 11);
    g.fillStyle = '#fff3e0';
    g.fill();
    stroke(g, 5);
    g.beginPath();
    g.moveTo(cx - 50, yb - 104);
    g.quadraticCurveTo(cx, yb - 84, cx + 50, yb - 104);
    g.lineWidth = 5;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.restore();
  }
  // 분필 별
  g.fillStyle = 'rgba(255,240,190,0.85)';
  for (const [x, y, s] of [[W * 0.35, 54, 14], [W * 0.65, 230, 11], [W * 0.94, 70, 12], [W * 0.06, 220, 10]]) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 ? s * 0.45 : s;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  }
  return register(c, { aniso: 4 });
}


/* ---------- 재료통 라벨 (아틀라스: 한 칸 200×100, 마지막 열 = 흰 칸) ---------- */

export const LABEL = { cellW: 200, cellH: 100, W: 1024, H: 256, perRow: 5 };
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

/** 통 순서대로 라벨 아이콘을 그린 아틀라스. uv(kindIndex) → [u0, v0, u1, v1], white = 흰 텍셀 uv */
export function labelAtlas(kinds, colors) {
  const { cellW, cellH, W, H } = LABEL;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  kinds.forEach((k, i) => {
    const row = Math.floor(i / LABEL.perRow);
    const x = (i % LABEL.perRow) * cellW;
    const col = hex(colors[k]);
    g.save();
    g.translate(0, row * cellH);
    g.save();
    g.beginPath();
    g.roundRect(x + 6, 6, cellW - 12, cellH - 12, 26);
    g.fillStyle = '#fffaf0';
    g.fill();
    g.lineWidth = 12;
    g.strokeStyle = col;
    g.stroke();
    g.restore();
    const cx = x + cellW / 2;
    const yb = cellH / 2 + 22;
    if (k === 'bun' || k === 'rainbow') {
      drawLayer(g, k === 'bun' ? 'bunBottom' : 'rbunBottom', cx, yb + 4, 92, 5);
      drawLayer(g, k === 'bun' ? 'bunTop' : 'rbunTop', cx, yb - 18, 92, 5);
    } else if (k === 'patty') {
      drawRawPatty(g, cx, yb - 6, 112);
    } else if (k === 'cheese') {
      drawCheeseSlice(g, cx, cellH / 2, 30);
    } else if (k === 'lettuce') {
      drawLeaf(g, cx, cellH / 2, 50, 26);
    } else if (k === 'tomato') {
      g.save();
      for (const dx of [-26, 26]) {
        g.beginPath();
        g.arc(cx + dx, yb - 22, 24, 0, Math.PI * 2);
        g.fillStyle = '#ee6a55';
        g.fill();
        stroke(g, 5);
        g.beginPath();
        g.arc(cx + dx, yb - 22, 12, 0, Math.PI * 2);
        g.fillStyle = '#f6a27a';
        g.fill();
      }
      g.restore();
    }
    g.restore();
  });
  const tex = register(c, { aniso: 4 });
  const uv = (i) => {
    const row = Math.floor(i / LABEL.perRow);
    const col = i % LABEL.perRow;
    return [(col * cellW) / W, 1 - ((row + 1) * cellH) / H, ((col + 1) * cellW) / W, 1 - (row * cellH) / H];
  };
  const white = [(W - 6) / W, 0.5];
  return { tex, uv, white };
}

/** 치즈 한 장 (기울어진 정사각 + 구멍) */
function drawCheeseSlice(g, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.18);
  g.beginPath();
  g.roundRect(-r * 1.25, -r, r * 2.5, r * 2, 8);
  g.fillStyle = '#ffc84c';
  g.fill();
  stroke(g, 5);
  g.fillStyle = '#f1a92a';
  for (const [x, y, rr] of [[-14, -8, 7], [16, 6, 6], [-2, 12, 4.5], [22, -12, 4]]) {
    g.beginPath();
    g.arc(x, y, rr, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** 양상추 잎 (물결 테두리 + 잎맥) */
function drawLeaf(g, cx, cy, rx, ry) {
  g.save();
  g.beginPath();
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wob = 1 + 0.1 * Math.sin(a * 9);
    const x = cx + Math.cos(a) * rx * wob;
    const y = cy + Math.sin(a) * ry * wob;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.closePath();
  g.fillStyle = '#8fcf66';
  g.fill();
  stroke(g, 5);
  g.beginPath();
  g.moveTo(cx - rx * 0.75, cy);
  g.lineTo(cx + rx * 0.75, cy);
  for (const t of [-0.4, 0, 0.4]) {
    g.moveTo(cx + rx * t, cy);
    g.lineTo(cx + rx * (t + 0.2), cy - ry * 0.55);
    g.moveTo(cx + rx * t, cy);
    g.lineTo(cx + rx * (t + 0.2), cy + ry * 0.55);
  }
  g.lineWidth = 3.5;
  g.strokeStyle = '#d8eeb0';
  g.stroke();
  g.restore();
}

function drawRawPatty(g, cx, yBottom, w) {
  const h = w * 0.22;
  g.save();
  g.beginPath();
  g.ellipse(cx, yBottom - h / 2, w / 2, h / 2 + 6, 0, 0, Math.PI * 2);
  g.fillStyle = '#e9858a';
  g.fill();
  stroke(g, 5);
  g.fillStyle = 'rgba(255,220,220,0.75)';
  for (const [dx, dy] of [[-24, -4], [6, -9], [26, 2], [-6, 6]]) {
    g.beginPath();
    g.ellipse(cx + dx, yBottom - h / 2 + dy, 7, 3.5, 0.3, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** 부드러운 링(재료통 반짝 힌트) */
export function ringTexture() {
  const S = 128;
  const [c, g] = canvas(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, S * 0.22, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return register(c, { srgb: false });
}

/** 가게 셔터: 민트 줄무늬 + 가운데 동그란 버거 그림 (글자 없음) */
export function shutterTexture() {
  const W = 512;
  const H = 256;
  const [c, g] = canvas(W, H);
  const n = 14;
  for (let i = 0; i < n; i++) {
    const y = (i * H) / n;
    const grad = g.createLinearGradient(0, y, 0, y + H / n);
    grad.addColorStop(0, '#c7e7da');
    grad.addColorStop(0.55, '#a5d6c4');
    grad.addColorStop(1, '#7fb9a5');
    g.fillStyle = grad;
    g.fillRect(0, y, W, H / n + 1);
  }
  g.beginPath();
  g.arc(W / 2, H / 2, 82, 0, Math.PI * 2);
  g.fillStyle = '#fff6e6';
  g.fill();
  stroke(g, 8);
  drawBurgerIcon(g, ['bunBottom', 'patty', 'cheese', 'lettuce', 'bunTop'], W / 2, H / 2 + 52, 104, 2, 5);
  // 손잡이
  g.beginPath();
  g.roundRect(W / 2 - 46, H - 26, 92, 16, 8);
  g.fillStyle = '#f6efe2';
  g.fill();
  stroke(g, 5);
  return register(c, { aniso: 4 });
}

/** 코르크판 사진 벽: 사진 dataURL 목록 → 폴라로이드 배치 (빈 칸 표시 없음 — 채우기 압박 금지) */
export function galleryCanvas(W = 640, H = 480) {
  const [c, g] = canvas(W, H);
  const tex = register(c, { aniso: 4 });
  const slots = [];
  const cols = 4;
  const rows = 3;
  const r = rng(77);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      slots.push({
        x: ((i + 0.5) * W) / cols + (r() - 0.5) * 14,
        y: ((j + 0.5) * H) / rows + (r() - 0.5) * 12,
        rot: (r() - 0.5) * 0.22,
        pin: ['#ec8a73', '#86c4b0', '#f6c94a', '#9fb7ea'][(i + j) % 4],
      });
    }
  }
  function drawBase() {
    g.fillStyle = '#d9a86c';
    g.fillRect(0, 0, W, H);
    const rr = rng(5);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rr() < 0.5 ? 'rgba(150,95,45,0.25)' : 'rgba(255,230,190,0.25)';
      g.beginPath();
      g.arc(rr() * W, rr() * H, 1 + rr() * 2.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  /** imgs: HTMLImageElement 목록 (최근 것이 마지막) */
  function draw(imgs) {
    drawBase();
    imgs.forEach((img, k) => {
      const s = slots[k % slots.length];
      const pw = W / cols - 14;
      const ph = pw * 0.75;
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.rot);
      g.shadowColor = 'rgba(60,35,15,0.35)';
      g.shadowBlur = 10;
      g.shadowOffsetY = 5;
      g.fillStyle = '#fffdf8';
      g.fillRect(-pw / 2 - 7, -ph / 2 - 7, pw + 14, ph + 26);
      g.shadowColor = 'transparent';
      try {
        g.drawImage(img, -pw / 2, -ph / 2, pw, ph);
      } catch (e) {
        g.fillStyle = '#f3e3cc';
        g.fillRect(-pw / 2, -ph / 2, pw, ph);
      }
      g.beginPath();
      g.arc(0, -ph / 2 - 2, 8, 0, Math.PI * 2);
      g.fillStyle = s.pin;
      g.fill();
      g.restore();
    });
    tex.needsUpdate = true;
  }
  /** 슬롯 k의 텍스처 좌표(0~1, 위가 0) */
  function slotUV(k) {
    const s = slots[k % slots.length];
    return [s.x / W, s.y / H];
  }
  drawBase();
  return { tex, draw, slotUV, count: slots.length };
}

export { canvas, register };
