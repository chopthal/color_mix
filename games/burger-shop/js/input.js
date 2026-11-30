/**
 * 탭 판정: 3D 대상의 히트 박스(보이지 않는 넉넉한 상자)를 화면에 투영한 사각형으로 고른다.
 * 투영 사각형이 MIN_PX보다 작으면 가운데 기준으로 키운다 → 어떤 화면에서도 터치 영역 ≥ 80px 보장.
 * 겹치면: 실제(키우기 전) 사각형 안에 있는 대상 우선 → 그다음 중심이 가까운 대상.
 */
import * as THREE from '../vendor/three.module.min.js';

export const MIN_PX = 88;

const _v = new THREE.Vector3();
const _b = new THREE.Box3();

export class Picker {
  constructor(camera) {
    this.camera = camera;
    this.targets = new Map();
    this.w = 1;
    this.h = 1;
  }

  setSize(w, h) {
    this.w = w;
    this.h = h;
  }

  /** id, getBox(out: Box3) → Box3, enabled() → bool */
  /** priority: 클수록 겹칠 때 뒤로 밀림(재료통 > 버거 더미) */
  add(id, getBox, enabled = () => true, priority = 0) {
    this.targets.set(id, { id, getBox, enabled, priority });
  }

  /** 화면 사각형 { x, y, w, h } (투영 그대로) */
  rect(id) {
    const t = this.targets.get(id);
    if (!t) return null;
    return this.project(t.getBox(_b));
  }

  project(box, cam = this.camera) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
      const sx = (_v.x * 0.5 + 0.5) * this.w;
      const sy = (-_v.y * 0.5 + 0.5) * this.h;
      x0 = Math.min(x0, sx);
      y0 = Math.min(y0, sy);
      x1 = Math.max(x1, sx);
      y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  padded(r) {
    const w = Math.max(MIN_PX, r.w);
    const h = Math.max(MIN_PX, r.h);
    return { x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h };
  }

  /** 활성 대상 목록 + 사각형 (디버그·E2E) */
  list() {
    const out = [];
    for (const t of this.targets.values()) {
      if (!t.enabled()) continue;
      const r = this.project(t.getBox(_b));
      out.push({ id: t.id, rect: r, hit: this.padded(r) });
    }
    return out;
  }

  /** cam: 기본 = 지금 화면 카메라. 장면 전환 중에는 이동이 끝난 카메라로 한 번 더 찾는다(main/game) */
  pick(x, y, cam = this.camera) {
    let best = null;
    let bestScore = Infinity;
    for (const t of this.targets.values()) {
      if (!t.enabled()) continue;
      const r = this.project(t.getBox(_b), cam);
      const p = this.padded(r);
      if (x < p.x || x > p.x + p.w || y < p.y || y > p.y + p.h) continue;
      const inside = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const d = Math.hypot((x - cx) / Math.max(40, r.w), (y - cy) / Math.max(40, r.h));
      const score = (inside ? 0 : 10) + d + t.priority;
      if (score < bestScore) {
        bestScore = score;
        best = t.id;
      }
    }
    return best;
  }
}
