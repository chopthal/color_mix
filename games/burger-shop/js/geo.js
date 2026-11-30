/**
 * 코드 모델링 도구: 둥근 상자 · 선반(Lathe) · 정점색 병합(Batch) · 값 노이즈.
 * 정적 소품은 Batch로 재질별 1 드로우콜에 모은다.
 */
import * as THREE from '../vendor/three.module.min.js';

export function rng(seed) {
  let t = seed >>> 0;
  return function next() {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** 0~1 값 노이즈 */
export function noise3(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w
  );
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * 둥근 모서리 상자 (RoundedBox 직접 구현). k = 모서리 호 분할 수.
 * 중심 원점, 크기 w×h×d, 반경 r.
 */
export function roundedBox(w, h, d, r, k = 3) {
  const n = 2 * k + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const half = [w / 2, h / 2, d / 2];
  r = Math.max(1e-4, Math.min(r, half[0] - 1e-4, half[1] - 1e-4, half[2] - 1e-4));
  const v = [0, 0, 0];
  const q = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    for (let a = 0; a < 3; a++) {
      const c = pos.getComponent(i, a);
      const j = Math.round((c + 0.5) * n);
      const inner = half[a] - r;
      let x;
      if (j <= k) x = -inner - r * (1 - j / k);
      else if (j >= n - k) x = inner + r * (1 - (n - j) / k);
      else x = -inner + ((j - k) * 2 * inner) / (n - 2 * k);
      v[a] = x;
      q[a] = clamp(x, -inner, inner);
    }
    const dx = v[0] - q[0];
    const dy = v[1] - q[1];
    const dz = v[2] - q[2];
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-9) {
      pos.setXYZ(i, q[0] + (dx / len) * r, q[1] + (dy / len) * r, q[2] + (dz / len) * r);
      nor.setXYZ(i, dx / len, dy / len, dz / len);
    } else {
      pos.setXYZ(i, v[0], v[1], v[2]);
    }
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  return g;
}

/** Lathe 래퍼: profile = [[r, y], ...] (바닥 중심 → 바깥 → 위 중심, 반시계로 돌면 바깥 법선) */
export function lathe(profile, segs = 32) {
  const g = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)),
    segs
  );
  return g;
}

/** Lathe 이음매(0°와 360°)의 법선을 평균해 줄무늬 제거 */
export function fixLatheSeam(g, points, segs) {
  const n = g.attributes.normal;
  for (let j = 0; j < points; j++) {
    const a = j;
    const b = segs * points + j;
    const x = (n.getX(a) + n.getX(b)) / 2;
    const y = (n.getY(a) + n.getY(b)) / 2;
    const z = (n.getZ(a) + n.getZ(b)) / 2;
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
}

/** 지오메트리에 정점색을 칠한다: fn(outColor, x, y, z, nx, ny, nz) */
export function paint(g, fn) {
  const p = g.attributes.position;
  const nr = g.attributes.normal;
  const arr = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    c.setRGB(1, 1, 1);
    fn(c, p.getX(i), p.getY(i), p.getZ(i), nr ? nr.getX(i) : 0, nr ? nr.getY(i) : 1, nr ? nr.getZ(i) : 0);
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** 두 색(hex) 사이 보간 결과를 out에 (선형 공간에서) */
const _ca = new THREE.Color();
const _cb = new THREE.Color();
export function mixHex(out, a, b, t) {
  _ca.setHex(a);
  _cb.setHex(b);
  return out.copy(_ca).lerp(_cb, clamp(t, 0, 1));
}

const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();
const _base = new THREE.Color();
const _c2 = new THREE.Color();

/** TRS → 행렬. rot = [x,y,z] 라디안, scale = 숫자 또는 [x,y,z] */
export function trs(pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, order = 'XYZ') {
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return new THREE.Matrix4().compose(
    _p.set(pos[0], pos[1], pos[2]),
    _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], order)),
    _s.set(s[0], s[1], s[2])
  );
}

/**
 * 정점색 병합 빌더.
 * add(geo, { pos, rot, scale, order, matrix, color, colorFn, ao, uvFn })
 *  - color: hex. 지오메트리 color 속성이 있으면 곱한다.
 *  - colorFn(out, wp, wn): 월드 좌표 기반 칠하기(out은 기본색이 들어 있음)
 *  - ao: { y, range = 0.05, min = 0.6 } → 바닥(y)에 가까울수록 어둡게(접촉 그림자 느낌)
 *  - uvFn(wp, wn) → [u, v]: 월드 기준 UV (타일·나뭇결)
 */
export class Batch {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uv = [];
    this.idx = [];
    this.count = 0;
  }

  add(geo, o = {}) {
    const m = o.matrix ? _m.copy(o.matrix) : _m.copy(trs(o.pos, o.rot, o.scale ?? 1, o.order));
    if (o.parent) m.premultiply(o.parent);
    _nm.getNormalMatrix(m);
    const P = geo.attributes.position;
    const N = geo.attributes.normal;
    const C = geo.attributes.color;
    const UV = geo.attributes.uv;
    const base = this.count;
    if (o.color !== undefined) _base.setHex(o.color);
    else _base.setRGB(1, 1, 1);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(m);
      if (N) _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      else _n.set(0, 1, 0);
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
      _c.copy(_base);
      if (C) _c.multiply(_c2.setRGB(C.getX(i), C.getY(i), C.getZ(i)));
      if (o.colorFn) o.colorFn(_c, _v, _n);
      if (o.ao) {
        const range = o.ao.range ?? 0.05;
        const min = o.ao.min ?? 0.6;
        const t = smooth(0, range, _v.y - o.ao.y);
        _c.multiplyScalar(min + (1 - min) * t);
      }
      this.col.push(_c.r, _c.g, _c.b);
      if (o.uvFn) {
        const uv = o.uvFn(_v, _n);
        this.uv.push(uv[0], uv[1]);
      } else if (UV) this.uv.push(UV.getX(i), UV.getY(i));
      else this.uv.push(0, 0);
    }
    if (geo.index) {
      const I = geo.index;
      for (let i = 0; i < I.count; i++) this.idx.push(base + I.getX(i));
    } else {
      for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    }
    // 행렬식이 음수면(거울 스케일) 감기 방향 뒤집기
    if (m.determinant() < 0) {
      const start = this.idx.length - (geo.index ? geo.index.count : P.count);
      for (let i = start; i < this.idx.length; i += 3) {
        const t = this.idx[i + 1];
        this.idx[i + 1] = this.idx[i + 2];
        this.idx[i + 2] = t;
      }
    }
    this.count += P.count;
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  /** 메시로 만들기 (그림자 옵션 포함) */
  mesh(material, { cast = true, receive = true } = {}) {
    const me = new THREE.Mesh(this.build(), material);
    me.castShadow = cast;
    me.receiveShadow = receive;
    return me;
  }
}

/** 둥근 사각형 Shape (중심 cx, cy) */
export function roundRectShape(x0, y0, x1, y1, r, shape = new THREE.Shape()) {
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x1 - r, y0);
  shape.quadraticCurveTo(x1, y0, x1, y0 + r);
  shape.lineTo(x1, y1 - r);
  shape.quadraticCurveTo(x1, y1, x1 - r, y1);
  shape.lineTo(x0 + r, y1);
  shape.quadraticCurveTo(x0, y1, x0, y1 - r);
  shape.lineTo(x0, y0 + r);
  shape.quadraticCurveTo(x0, y0, x0 + r, y0);
  return shape;
}

export function roundRectPath(x0, y0, x1, y1, r) {
  return roundRectShape(x0, y0, x1, y1, r, new THREE.Path());
}

/** 캡슐 (r, 길이) 기본 Y축 */
export function capsule(r, len, cap = 6, radial = 12) {
  return new THREE.CapsuleGeometry(r, len, cap, radial);
}

export function sphere(r = 1, w = 20, h = 14) {
  return new THREE.SphereGeometry(r, w, h);
}
