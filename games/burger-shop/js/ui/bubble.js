/**
 * 손님 말풍선 (3D 빌보드). 그림이 주, 글자는 보조.
 *  - setOrder(layers): 버거 단면 층 아이콘(아래→위)
 *  - say(icon, text): 큰 그림 + 아래 작은 글자(확정 대사)
 * show()/hide()는 톡 튀어나오는 스케일 연출.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { canvas, register, drawLayer } from '../textures.js';

const CW = 512;
const CH = 470;
const INK = '#3d2b1f';
const FONT = '"Jua", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const FONT_PX = 50;

export class OrderBubble {
  constructor({ width = 0.4 } = {}) {
    const [c, g] = canvas(CW, CH);
    this.canvas = c;
    this.g = g;
    this.tex = register(c, { mips: false });
    const h = width * (CH / CW);
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthWrite: false,
      depthTest: false,
    });
    const geo = new THREE.PlaneGeometry(width, h);
    geo.translate(width * 0.42, h / 2, 0); // 피벗 = 꼬리 끝(왼쪽 아래) → 손님 입에서 톡 튀어나옴
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.renderOrder = 30;
    this.base = new THREE.Vector3();
    this.layers = [];
    this.pop = 0;
    this.target = 0;
    this.mesh.visible = false;
    this.last = null;
    this.boost = 1;
    this.eff = 1; // 실제 배율: 대사 글자가 minPx보다 작게 보이면 자동으로 키움
    this.screenH = 0;
    this.screenW = 0;
    this.minPx = 17;
    this.width = width;
  }

  /** 화면 높이(px) — 대사 글자 최소 크기 자동 확대용 */
  setScreen(w, h) {
    this.screenW = w;
    this.screenH = h;
  }

  /** 폰에서 말풍선 확대(글자 ≥ 16px) */
  setBoost(b) {
    this.boost = b;
  }

  /** 화면에서 대사 글자 높이(px) — 검증용 */
  textPx(camera, screenH) {
    const h = this.width * (CH / CW) * this.eff;
    const d = this.mesh.position.distanceTo(camera.position);
    const px = (h / (2 * d * Math.tan((camera.fov * Math.PI) / 360))) * screenH;
    return +((px * FONT_PX) / CH).toFixed(1);
  }

  frame() {
    const g = this.g;
    g.clearRect(0, 0, CW, CH);
    const x0 = 28;
    const y0 = 18;
    const x1 = CW - 22;
    const y1 = CH - 92;
    const r = 86;
    g.save();
    g.beginPath();
    g.moveTo(x0 + r, y0);
    g.lineTo(x1 - r, y0);
    g.quadraticCurveTo(x1, y0, x1, y0 + r);
    g.lineTo(x1, y1 - r);
    g.quadraticCurveTo(x1, y1, x1 - r, y1);
    g.lineTo(x0 + 170, y1);
    g.quadraticCurveTo(x0 + 70, y1 + 40, x0 + 12, CH - 22);
    g.quadraticCurveTo(x0 + 70, y1 - 6, x0 + 92, y1 - 4);
    g.quadraticCurveTo(x0, y1, x0, y1 - r);
    g.lineTo(x0, y0 + r);
    g.quadraticCurveTo(x0, y0, x0 + r, y0);
    g.closePath();
    g.shadowColor = 'rgba(70,45,25,0.28)';
    g.shadowBlur = 18;
    g.shadowOffsetY = 8;
    g.fillStyle = '#fffaf1';
    g.fill();
    g.shadowColor = 'transparent';
    g.lineWidth = 10;
    g.strokeStyle = INK;
    g.lineJoin = 'round';
    g.stroke();
    g.restore();
    return { x0, y0, x1, y1 };
  }

  /** 주문 그림: 버거 단면(층, 아래→위). set = 세트(버거 + 감자튀김 + 주스) */
  setOrder(layers, set = false) {
    this.last = ['order', layers, set];
    this.layers = layers.slice();
    const g = this.g;
    const { x0, y0, x1, y1 } = this.frame();
    const iw = set ? 200 : 290;
    const cx = set ? x0 + 34 + iw / 2 : (x0 + x1) / 2 + 4;
    const gap = set ? 8 : 12;
    const H = (k) => ({ bunTop: iw * 0.36 * 1.32, rbunTop: iw * 0.36 * 1.32, bunBottom: iw * 0.17, rbunBottom: iw * 0.17, patty: iw * 0.16, cheese: iw * 0.07, lettuce: iw * 0.08, tomato: iw * 0.08 })[k] || 0;
    const hs = layers.map(H);
    const total = hs.reduce((a, b) => a + b, 0) + gap * (layers.length - 1);
    let y = (y0 + y1) / 2 + total / 2 + 6;
    layers.forEach((k, i) => {
      drawLayer(g, k, cx, y, iw, set ? 7 : 8);
      y -= hs[i] + gap;
    });
    if (set) {
      fries(g, x1 - 150, (y0 + y1) / 2 - 52, 100);
      cup(g, x1 - 70, (y0 + y1) / 2 + 74, 80);
    }
    this.tex.needsUpdate = true;
  }

  /** icon: star | special | like:<재료> | sauce | yum | camera | hello */
  say(icon, text) {
    this.last = ['say', icon, text];
    const g = this.g;
    const { x0, y0, x1, y1 } = this.frame();
    const cx = (x0 + x1) / 2;
    // 글자(보조)는 크게: 폰에서도 16px 이상. 그림은 남는 높이에 맞춤
    let ls = [];
    const size = FONT_PX;
    if (text) {
      g.font = `${size}px ${FONT}`;
      ls = wrap(g, text, x1 - x0 - 44).slice(0, 3);
    }
    const textH = ls.length ? ls.length * size * 1.1 + 14 : 0;
    const picH = Math.min(300, y1 - y0 - 30 - textH);
    const cy = y0 + 18 + picH / 2;
    drawIcon(g, icon, cx, cy, picH);
    if (text) {
      g.save();
      g.fillStyle = '#7a4a2e';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `${size}px ${FONT}`;
      const ty = y1 - 18 - (ls.length - 1) * size * 1.1 - size * 0.5;
      ls.forEach((l, i) => g.fillText(l, cx, ty + i * size * 1.1));
      g.restore();
    }
    this.tex.needsUpdate = true;
    // 웹폰트가 늦게 오면 다시 그림
    if (text && document.fonts && !document.fonts.check(`${FONT_PX}px Jua`, text)) {
      document.fonts.load(`${FONT_PX}px Jua`, text).then(() => {
        if (this.last && this.last[0] === 'say' && this.last[2] === text) this.say(icon, text);
      }).catch(() => {});
    }
  }

  place(x, y, z) {
    this.base.set(x, y, z);
    this.mesh.position.copy(this.base);
  }

  show() {
    this.target = 1;
  }

  hide() {
    this.target = 0;
  }

  /** 카메라를 향하게 + 톡 튀어나옴 + 살짝 둥실 */
  update(t, dt, camera) {
    const k = this.target > this.pop ? 14 : 18;
    this.pop += (this.target - this.pop) * (1 - Math.exp(-dt * k));
    // 대사(글자)가 있으면 지금 카메라 거리에서 글자가 minPx 이상 되도록 배율을 올림(최대 2.4배)
    let want = this.boost;
    if (this.screenH && this.last && this.last[0] === 'say' && this.last[2]) {
      const d = this.base.distanceTo(camera.position);
      const per = ((this.width * (CH / CW)) / (2 * d * Math.tan((camera.fov * Math.PI) / 360))) * this.screenH * (FONT_PX / CH);
      want = Math.min(2.4, Math.max(this.boost, this.minPx / Math.max(1e-3, per)));
    }
    this.eff = this.pop < 0.05 ? want : this.eff + (want - this.eff) * (1 - Math.exp(-dt * 8));
    const s = (this.target > 0.5 ? easeOutBackish(this.pop) : this.pop) * this.eff;
    this.mesh.visible = this.pop > 0.02;
    this.mesh.scale.setScalar(Math.max(0.001, s));
    this.mesh.quaternion.copy(camera.quaternion);
    this.mesh.position.set(this.base.x, this.base.y + 0.008 * Math.sin(t * 1.7), this.base.z);
    if (this.mesh.visible && this.screenH) this.keepOnScreen(camera, s);
  }

  /** 커진 말풍선 오른쪽 위 모서리가 화면 밖이면 카메라 위·오른쪽 축을 따라 안으로 민다(그림·글자 잘림 방지) */
  keepOnScreen(camera, s) {
    const w = this.width;
    const h = w * (CH / CW);
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    _c.copy(this.mesh.position).addScaledVector(_right, 0.92 * w * s).addScaledVector(_up, h * s);
    const depth = Math.max(0.05, -_cv.copy(_c).applyMatrix4(camera.matrixWorldInverse).z);
    _c.project(camera);
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const limY = 1 - 24 / this.screenH;
    const limX = 1 - 24 / this.screenW;
    if (_c.y > limY) this.mesh.position.addScaledVector(_up, -(_c.y - limY) * depth * tanV);
    if (_c.x > limX) this.mesh.position.addScaledVector(_right, -(_c.x - limX) * depth * tanV * camera.aspect);
  }
}

const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _c = new THREE.Vector3();
const _cv = new THREE.Vector3();

function easeOutBackish(p) {
  return p + Math.sin(p * Math.PI) * 0.12;
}

function wrap(g, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (g.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function star(g, x, y, r, fill) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.48 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.stroke();
}

function heart(g, x, y, s, fill = '#f37b7b') {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.beginPath();
  g.moveTo(0, 30);
  g.bezierCurveTo(-60, -10, -40, -60, 0, -28);
  g.bezierCurveTo(40, -60, 60, -10, 0, 30);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 9;
  g.strokeStyle = INK;
  g.stroke();
  g.restore();
}

/** 감자튀김 (빨간 봉투 + 노란 막대) */
function fries(g, cx, cy, s) {
  g.save();
  g.lineJoin = 'round';
  const sticks = [-0.3, -0.15, 0, 0.15, 0.3, -0.22, 0.08, 0.24];
  sticks.forEach((dx, i) => {
    g.save();
    g.translate(cx + dx * s, cy - s * 0.15);
    g.rotate(dx * 0.5);
    g.beginPath();
    g.roundRect(-s * 0.06, -s * (0.5 + (i % 3) * 0.08), s * 0.12, s * 0.6, 4);
    g.fillStyle = '#f6c24a';
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.stroke();
    g.restore();
  });
  g.beginPath();
  g.moveTo(cx - s * 0.45, cy - s * 0.1);
  g.lineTo(cx + s * 0.45, cy - s * 0.1);
  g.lineTo(cx + s * 0.36, cy + s * 0.5);
  g.lineTo(cx - s * 0.36, cy + s * 0.5);
  g.closePath();
  g.fillStyle = '#ec6f5c';
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = INK;
  g.stroke();
  g.beginPath();
  g.arc(cx, cy + s * 0.2, s * 0.12, 0, Math.PI * 2);
  g.fillStyle = '#fff3dc';
  g.fill();
  g.restore();
}

/** 주스 컵 (뚜껑 + 빨대) */
function cup(g, cx, cy, s) {
  g.save();
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(cx + s * 0.05, cy - s * 0.55);
  g.lineTo(cx + s * 0.22, cy - s * 0.95);
  g.lineWidth = 12;
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.stroke();
  g.lineWidth = 6;
  g.strokeStyle = '#9fd2c0';
  g.stroke();
  g.beginPath();
  g.moveTo(cx - s * 0.36, cy - s * 0.5);
  g.lineTo(cx + s * 0.36, cy - s * 0.5);
  g.lineTo(cx + s * 0.28, cy + s * 0.5);
  g.lineTo(cx - s * 0.28, cy + s * 0.5);
  g.closePath();
  g.fillStyle = '#f7a948';
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = INK;
  g.stroke();
  g.beginPath();
  g.roundRect(cx - s * 0.42, cy - s * 0.62, s * 0.84, s * 0.14, 6);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 6;
  g.stroke();
  g.beginPath();
  g.ellipse(cx, cy + s * 0.02, s * 0.12, s * 0.14, 0, 0, Math.PI * 2);
  g.fillStyle = '#ffd08a';
  g.fill();
  g.restore();
}

function burger(g, cx, yb, w, layers = ['bunBottom', 'patty', 'cheese', 'bunTop']) {
  const hs = { bunTop: w * 0.36 * 1.32, bunBottom: w * 0.17, patty: w * 0.16, cheese: w * 0.07 };
  let y = yb;
  for (const k of layers) {
    drawLayer(g, k, cx, y, w, 7);
    y -= hs[k] + 6;
  }
}

function drawIcon(g, icon, cx, cy, H) {
  g.save();
  const [kind, arg] = String(icon).split(':');
  if (kind === 'star') {
    star(g, cx, cy, H * 0.38, '#ffd35c');
    star(g, cx - H * 0.5, cy - H * 0.22, H * 0.13, '#fff0a8');
    star(g, cx + H * 0.52, cy + H * 0.16, H * 0.11, '#fff0a8');
  } else if (kind === 'special') {
    burger(g, cx, cy + H * 0.36, H * 0.78);
    star(g, cx - H * 0.55, cy - H * 0.25, H * 0.11, '#ffd35c');
    star(g, cx + H * 0.55, cy - H * 0.3, H * 0.13, '#ffd35c');
    star(g, cx + H * 0.6, cy + H * 0.2, H * 0.09, '#fff0a8');
  } else if (kind === 'like') {
    const k = arg || 'cheese';
    if (k === 'patty2') {
      drawLayer(g, 'patty', cx - H * 0.12, cy - H * 0.02, H * 0.72, 8);
      drawLayer(g, 'patty', cx - H * 0.12, cy + H * 0.2, H * 0.72, 8);
    } else if (k === 'tall') {
      burger(g, cx - H * 0.12, cy + H * 0.46, H * 0.5, ['bunBottom', 'patty', 'patty', 'patty', 'patty', 'bunTop']);
    } else if (k === 'cheese') drawLayer(g, 'cheese', cx - H * 0.12, cy + H * 0.02, H * 0.75, 8);
    else if (k === 'patty') drawLayer(g, 'patty', cx - H * 0.12, cy + H * 0.1, H * 0.75, 8);
    else drawLayer(g, k, cx - H * 0.12, cy + H * 0.05, H * 0.75, 8);
    heart(g, cx + H * 0.42, cy - H * 0.18, H * 0.62);
  } else if (kind === 'sauce') {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = cx - H * 0.55 + t * H * 1.1;
      const y = cy + Math.sin(t * Math.PI * 3) * H * 0.18;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.lineWidth = 34;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = 22;
    g.strokeStyle = '#e0503f';
    g.stroke();
    star(g, cx + H * 0.5, cy - H * 0.32, H * 0.1, '#ffd35c');
  } else if (kind === 'yum') {
    heart(g, cx - H * 0.36, cy - H * 0.06, H * 0.55);
    heart(g, cx + H * 0.3, cy + H * 0.02, H * 0.75, '#f59a8f');
  } else if (kind === 'camera') {
    g.beginPath();
    g.roundRect(cx - H * 0.5, cy - H * 0.28, H, H * 0.62, 26);
    g.fillStyle = '#86c4b0';
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = INK;
    g.stroke();
    g.beginPath();
    g.arc(cx, cy + H * 0.03, H * 0.2, 0, Math.PI * 2);
    g.fillStyle = '#fff6e6';
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(cx, cy + H * 0.03, H * 0.1, 0, Math.PI * 2);
    g.fillStyle = '#5b4a7a';
    g.fill();
    star(g, cx + H * 0.42, cy - H * 0.36, H * 0.1, '#ffd35c');
  } else if (kind === 'hello') {
    // 사진 벽에서 본 얼굴: 폴라로이드 + 하트
    g.save();
    g.translate(cx - H * 0.12, cy);
    g.rotate(-0.12);
    g.fillStyle = '#ffffff';
    g.fillRect(-H * 0.36, -H * 0.36, H * 0.72, H * 0.8);
    g.lineWidth = 8;
    g.strokeStyle = INK;
    g.strokeRect(-H * 0.36, -H * 0.36, H * 0.72, H * 0.8);
    g.fillStyle = '#bfe3f5';
    g.fillRect(-H * 0.28, -H * 0.28, H * 0.56, H * 0.5);
    g.beginPath();
    g.arc(0, -H * 0.02, H * 0.14, 0, Math.PI * 2);
    g.fillStyle = '#e0aa6a';
    g.fill();
    g.restore();
    heart(g, cx + H * 0.4, cy - H * 0.22, H * 0.5, '#f59a8f');
  } else if (kind === 'tall') {
    burger(g, cx, cy + H * 0.5, H * 0.55, ['bunBottom', 'patty', 'patty', 'patty', 'patty', 'bunTop']);
    star(g, cx - H * 0.55, cy - H * 0.25, H * 0.11, '#ffd35c');
    star(g, cx + H * 0.55, cy - H * 0.32, H * 0.13, '#ffd35c');
  }
  g.restore();
}
