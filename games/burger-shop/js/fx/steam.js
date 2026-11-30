/**
 * 김 파티클: 텍스처 없이 셰이더로 둥근 솜사탕 점을 그린다. 위치는 시간 함수(정지 촬영 시 재현 가능).
 */
import * as THREE from '../../vendor/three.module.min.js';
import { rng } from '../geo.js';

const VERT = `
attribute vec4 seed;
uniform float uTime;
uniform float uScale;
uniform float uRise;
varying float vA;
void main() {
  float life = fract(uTime * (0.28 + 0.14 * seed.w) + seed.x);
  vec3 p = vec3((seed.y - 0.5) * 0.17, 0.0, (seed.z - 0.5) * 0.13);
  p.x += sin(life * 4.0 + seed.x * 6.283) * 0.03 * life + life * 0.025;
  p.y += life * uRise;
  p.z += cos(life * 3.0 + seed.y * 6.283) * 0.02 * life;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = mix(0.03, 0.12, sqrt(life));
  gl_PointSize = size * uScale / -mv.z;
  vA = smoothstep(0.0, 0.2, life) * pow(1.0 - life, 1.5);
}`;

const FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.05, d);
  a *= a;
  // 솜사탕처럼 위는 밝고 아래는 살짝 그늘 → 밝은 벽 앞에서도 형태가 읽힘
  vec3 col = uColor * mix(0.8, 1.06, 1.0 - gl_PointCoord.y);
  gl_FragColor = vec4(col, a * vA * uOpacity);
  #include <colorspace_fragment>
}`;

export class Steam {
  constructor({ count = 44, rise = 0.36, opacity = 0.8, seed = 5 } = {}) {
    const r = rng(seed);
    const pos = new Float32Array(count * 3);
    const sd = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      sd[i * 4] = i / count + r() * 0.02;
      sd[i * 4 + 1] = r();
      sd[i * 4 + 2] = r();
      sd[i * 4 + 3] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(sd, 4));
    this.uniforms = {
      uTime: { value: 0 },
      uScale: { value: 400 },
      uRise: { value: rise },
      uColor: { value: new THREE.Color(0xfff8ee) },
      uOpacity: { value: opacity },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** 화면 높이(px)와 투영 행렬로 점 크기 배율 갱신 */
  setViewport(heightPx, projection) {
    this.uniforms.uScale.value = (projection.elements[5] * heightPx) / 2;
  }

  update(t) {
    this.uniforms.uTime.value = t;
  }
}
