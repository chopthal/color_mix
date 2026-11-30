/**
 * DOM UI: 주문 카드(층 그림 + 체크) · 손가락 힌트 · 터치 물결 · 플래시 · 폴라로이드 · 가게 열기 화면.
 * 글자 없이 그림으로 읽히게 — 카드 칸은 버거처럼 아래에서 위로 쌓인다.
 */
import { drawLayer } from '../textures.js';

const $ = (id) => document.getElementById(id);

const SLOT_H = { bunTop: 0.5, bunBottom: 0.27, rbunTop: 0.5, rbunBottom: 0.27, patty: 0.27, cheese: 0.2, lettuce: 0.2, tomato: 0.2 };

export class OrderCard {
  constructor() {
    this.el = $('orderCard');
    this.list = this.el.querySelector('.oc-slots');
    this.slots = [];
    this.order = [];
    this.next = -1;
  }

  set(order) {
    this.order = order.slice();
    this.list.innerHTML = '';
    this.slots = order.map((k) => {
      const s = document.createElement('div');
      s.className = 'oc-slot';
      s.dataset.kind = k;
      s.style.flexGrow = String(SLOT_H[k] || 0.2);
      const c = document.createElement('canvas');
      const W = 220;
      const H = Math.round(W * (SLOT_H[k] || 0.2) * 1.15) + 24;
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      const kk = k === 'rbunTop' ? 'bunTop' : k === 'rbunBottom' ? 'bunBottom' : k;
      const lh = { bunTop: W * 0.62 * 0.36 * 1.32, bunBottom: W * 0.62 * 0.17, patty: W * 0.62 * 0.16, cheese: W * 0.62 * 0.07 }[kk] || W * 0.62 * 0.08;
      drawLayer(g, k, W / 2, H / 2 + lh / 2 - (k === 'cheese' ? 6 : 0), W * 0.62, 6);
      s.appendChild(c);
      const ck = document.createElement('div');
      ck.className = 'oc-check';
      ck.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#7cc35a" stroke="#3d2b1f" stroke-width="3"/><path d="M11 21l6 6 12-13" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      s.appendChild(ck);
      this.list.appendChild(s);
      return s;
    });
  }

  /** stack = 쌓인 재료 이름(아래→위) */
  update(stack) {
    let next = -1;
    this.slots.forEach((s, i) => {
      const done = stack[i] === this.order[i];
      s.classList.toggle('is-done', done);
    });
    if (stack.length < this.order.length) next = stack.length;
    else next = -1;
    if (next !== this.next) this.slots.forEach((s) => s.classList.remove('is-nudge'));
    this.next = next;
    this.slots.forEach((s, i) => s.classList.toggle('is-next', i === next));
  }

  nudge(on) {
    this.slots.forEach((s, i) => s.classList.toggle('is-nudge', on && i === this.next));
  }

  show(on) {
    this.el.classList.toggle('is-on', on);
  }

  /** 카드가 가리는 화면 비율(카메라 맞춤용) */
  insets(w, h) {
    const tall = w / h < 0.9;
    const r = cardBox(w, h);
    if (tall) return { l: 0, r: 0, t: (r.y + r.h + 8) / h, b: 0.02 };
    return { l: (r.x + r.w + 6) / w, r: 0.02, t: 0.06, b: 0.02 };
  }

  layout(w, h) {
    const r = cardBox(w, h);
    Object.assign(this.el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  }
}

/**
 * 카드 위치·크기(px): 가로 화면 = 왼쪽 세로 카드, 세로 화면 = 위쪽(홈 버튼 아래).
 * 폰(세로·가로)은 작게 — 카메라가 카드 아래/옆에 손님 얼굴까지 맞춰 넣으므로 얼굴을 가리지 않는다.
 */
function cardBox(w, h) {
  const tall = w / h < 0.9;
  if (tall) {
    const cw = Math.min(w < 500 ? 112 : 150, w * 0.3);
    const ch = Math.min(h * (w < 500 ? 0.2 : 0.25), cw * 1.55);
    return { x: 12, y: 12 + 64 + 10, w: cw, h: ch };
  }
  if (h < 500) {
    const ch = Math.min(h - 24 - 64 - 10, h * 0.6);
    const cw = Math.max(80, Math.min(100, ch * 0.4));
    return { x: 12, y: 12 + 64 + 10, w: cw, h: ch };
  }
  const ch = Math.min(h - 24 - 64 - 20, 420);
  const cw = Math.min(Math.max(90, ch * 0.46), 160);
  return { x: 12, y: 12 + 64 + 16 + Math.max(0, (h - 24 - 64 - 16 - ch) / 2 - 20), w: cw, h: ch };
}

export class Hand {
  constructor() {
    this.el = $('hand');
    this.mode = '';
  }

  /** mode: tap | swipeUp | drag ; x,y = 화면 px */
  show(mode, x, y) {
    this.el.style.transform = `translate(${x}px, ${y}px)`;
    if (this.mode !== mode) {
      this.el.className = 'hand is-on hand--' + mode;
      this.mode = mode;
    }
  }

  hide() {
    if (!this.mode) return;
    this.el.className = 'hand';
    this.mode = '';
  }
}

export function ripple(x, y) {
  const r = document.createElement('div');
  r.className = 'ripple';
  r.style.left = x + 'px';
  r.style.top = y + 'px';
  document.body.appendChild(r);
  setTimeout(() => r.remove(), 520);
}

export function flash() {
  const f = $('flash');
  f.classList.remove('is-on');
  void f.offsetWidth;
  f.classList.add('is-on');
}

/** 폴라로이드: 화면 가운데에 크게 → (tx, ty)로 날아가 작아짐. Promise */
export function polaroid(dataURL, tx, ty, speed = 1) {
  return new Promise((resolve) => {
    const p = $('polaroid');
    p.querySelector('img').src = dataURL;
    p.style.transition = 'none';
    p.style.transform = 'translate(-50%, -50%) scale(0.2) rotate(-14deg)';
    p.style.left = '50%';
    p.style.top = '46%';
    p.style.opacity = '0';
    p.classList.add('is-on');
    void p.offsetWidth;
    const d1 = 0.45 / speed;
    p.style.transition = `transform ${d1}s cubic-bezier(.2,1.5,.4,1), opacity ${d1 * 0.5}s`;
    p.style.transform = 'translate(-50%, -50%) scale(1) rotate(-4deg)';
    p.style.opacity = '1';
    setTimeout(() => {
      const d2 = 0.75 / speed;
      p.style.transition = `left ${d2}s cubic-bezier(.5,0,.3,1), top ${d2}s cubic-bezier(.5,0,.3,1), transform ${d2}s cubic-bezier(.5,0,.3,1), opacity ${d2 * 0.3}s ${d2 * 0.75}s`;
      p.style.left = tx + 'px';
      p.style.top = ty + 'px';
      p.style.transform = 'translate(-50%, -50%) scale(0.22) rotate(6deg)';
      p.style.opacity = '0';
      setTimeout(() => {
        p.classList.remove('is-on');
        resolve();
      }, d2 * 1000 + 30);
    }, (d1 + 1.1 / speed) * 1000);
  });
}

/**
 * 소프트 엔딩 카드: "오늘 장사 끝!" + 큰 아이콘 버튼 2개(글을 못 읽어도 구분).
 *  또 할래 = 가게 셔터가 올라가는 그림 + 버거 · 쉬자 = 물 한 잔(컵)
 * 화면 아래쪽에 작게 → 창밖에서 손 흔드는 손님들·사진 벽이 그대로 보인다.
 */
const ICON_AGAIN = '<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M10 30h52v32H10z" fill="#fff6e6" stroke="#3d2b1f" stroke-width="4" stroke-linejoin="round"/><path d="M8 30l6-17h44l6 17" fill="#ec8a73" stroke="#3d2b1f" stroke-width="4" stroke-linejoin="round"/><path d="M19 13l-3 17M30 13l-1 17M42 13l1 17M53 13l3 17" stroke="#fff3e0" stroke-width="4"/><path d="M17 38h38v9H17z" fill="#9fd2c0" stroke="#3d2b1f" stroke-width="3"/><path d="M36 21l5 6h-10z" fill="#3d2b1f"/><g transform="translate(24 47)"><path d="M2 10c0-6 5-9 10-9s10 3 10 9z" fill="#e8a24c" stroke="#3d2b1f" stroke-width="2.6"/><rect x="1" y="10" width="22" height="4" rx="2" fill="#8f5434" stroke="#3d2b1f" stroke-width="2.2"/><rect x="2" y="14" width="20" height="4" rx="2" fill="#f0b866" stroke="#3d2b1f" stroke-width="2.2"/></g></svg>';
const ICON_REST = '<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M20 18h32l-4 44H24z" fill="#eaf6ff" stroke="#3d2b1f" stroke-width="4" stroke-linejoin="round"/><path d="M22.6 34h26.8l-2.6 26H25.2z" fill="#8ec9f0"/><path d="M27 40c3 2 6 2 9 0s6-2 9 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/><path d="M20 18h32l-4 44H24z" fill="none" stroke="#3d2b1f" stroke-width="4" stroke-linejoin="round"/><circle cx="56" cy="14" r="6" fill="#ffd35c" stroke="#3d2b1f" stroke-width="3"/><path d="M12 22c-3-3-3-7 0-10" fill="none" stroke="#8ec9f0" stroke-width="3" stroke-linecap="round"/></svg>';

export class Ending {
  constructor() {
    const el = document.createElement('div');
    el.className = 'ending';
    el.id = 'ending';
    el.setAttribute('role', 'dialog');
    el.innerHTML =
      `<div class="end-card"><div class="end-cup">${ICON_REST}</div><p class="end-title"></p><div class="end-actions">` +
      `<button type="button" class="end-btn end-again" aria-label="또 할래">${ICON_AGAIN}<span>또 할래</span></button>` +
      `<button type="button" class="end-btn end-rest" aria-label="쉬자">${ICON_REST}<span>쉬자</span></button>` +
      '</div></div>';
    document.body.appendChild(el);
    this.el = el;
    this.panel = el.querySelector('.end-card');
    this.title = el.querySelector('.end-title');
    this.onAgain = null;
    this.onRest = null;
    el.querySelector('.end-again').addEventListener('click', () => this.onAgain && this.onAgain());
    el.querySelector('.end-rest').addEventListener('click', () => this.onRest && this.onRest());
  }

  show(on, text) {
    if (text) this.title.textContent = text;
    this.el.classList.remove('is-rest');
    this.el.classList.toggle('is-on', on);
  }

  /** 쉬자: 버튼 대신 물 한 잔 그림 + 확정 대사 */
  showRest(text) {
    this.title.textContent = text;
    this.el.classList.add('is-on', 'is-rest');
  }

  isOn() {
    return this.el.classList.contains('is-on');
  }
}

export class StartScreen {
  constructor(onOpen) {
    this.el = $('start');
    this.btn = $('openBtn');
    this.btn.addEventListener('click', () => onOpen());
  }

  show(on) {
    this.el.classList.toggle('is-on', on);
  }
}
