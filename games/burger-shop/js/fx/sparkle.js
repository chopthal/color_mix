/**
 * 반짝 별·부스러기 파티클 (풀 1개 = 1 드로우콜). CPU에서 위치를 적분하고 셰이더는 별/동그라미 모양만 그린다.
 * emit(pos, { n, color, kind: 'star'|'dot', speed, up, size, life, gravity })
 */
import * as THREE from '../../vendor/three.module.min.js';

const VERT = `
attribute vec4 aCol;
attribute vec2 aSK;
uniform float uScale;
varying vec4 vCol;
varying float vKind;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSK.x * uScale / -mv.z;
  vCol = aCol;
  vKind = aSK.y;
}`;

const FRAG = `
varying vec4 vCol;
varying float vKind;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a;
  if (vKind > 0.5) {
    float ang = atan(c.y, c.x);
    float r = length(c);
    float star = 0.22 + 0.2 * pow(abs(cos(ang * 2.5)), 3.0);
    a = smoothstep(star, star - 0.06, r);
    a = max(a, smoothstep(0.16, 0.0, r));
  } else {
    a = smoothstep(0.5, 0.36, length(c));
  }
  if (a * vCol.a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb, a * vCol.a);
  #include <colorspace_fragment>
}`;

export class Sparkles {
  constructor(max = 160) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.sk = new Float32Array(max * 2);
    this.p = [];
    for (let i = 0; i < max; i++) this.p.push({ life: 0, age: 0, v: new THREE.Vector3(), x: new THREE.Vector3(), c: new THREE.Color(), size: 0, kind: 0, g: 0, drag: 0 });
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSK = new THREE.BufferAttribute(this.sk, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aCol', this.aCol);
    g.setAttribute('aSK', this.aSK);
    this.uniforms = { uScale: { value: 400 } };
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false })
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    this.cursor = 0;
    this.alive = 0;
  }

  setViewport(heightPx, projection) {
    this.uniforms.uScale.value = (projection.elements[5] * heightPx) / 2;
  }

  emit(at, { n = 12, color = 0xffe08a, colors = null, kind = 'star', speed = 0.5, up = 0.4, size = 0.035, life = 0.8, gravity = -0.6, drag = 2.2 } = {}) {
    for (let i = 0; i < n; i++) {
      const q = this.p[this.cursor];
      this.cursor = (this.cursor + 1) % this.max;
      q.x.copy(at);
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 0.9 + 0.1;
      q.v.set(Math.cos(a) * e * speed, up * (0.6 + Math.random() * 0.8), Math.sin(a) * e * speed);
      q.c.setHex(colors ? colors[i % colors.length] : color);
      q.size = size * (0.7 + Math.random() * 0.6);
      q.kind = kind === 'star' ? 1 : 0;
      q.life = life * (0.7 + Math.random() * 0.5);
      q.age = 0;
      q.g = gravity;
      q.drag = drag;
    }
  }

  update(dt) {
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      const q = this.p[i];
      if (q.age < q.life) {
        q.age += dt;
        q.v.y += q.g * dt;
        q.v.multiplyScalar(Math.exp(-q.drag * dt));
        q.x.addScaledVector(q.v, dt);
        alive++;
      }
      const t = q.life > 0 ? Math.min(1, q.age / q.life) : 1;
      const a = t >= 1 ? 0 : Math.min(1, t * 8) * (1 - t * t);
      this.pos[i * 3] = q.x.x;
      this.pos[i * 3 + 1] = q.x.y;
      this.pos[i * 3 + 2] = q.x.z;
      this.col[i * 4] = q.c.r;
      this.col[i * 4 + 1] = q.c.g;
      this.col[i * 4 + 2] = q.c.b;
      this.col[i * 4 + 3] = a;
      this.sk[i * 2] = q.size * (q.kind ? 0.6 + 0.6 * Math.sin(Math.min(1, t) * Math.PI) : 1);
      this.sk[i * 2 + 1] = q.kind;
    }
    this.alive = alive;
    this.points.visible = alive > 0;
    if (alive > 0 || this._wasAlive) {
      this.aPos.needsUpdate = true;
      this.aCol.needsUpdate = true;
      this.aSK.needsUpdate = true;
    }
    this._wasAlive = alive > 0;
  }
}
