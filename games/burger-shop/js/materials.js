/**
 * 공용 머티리얼 + 셰이더 패치(림라이트 · 패티 굽기 색).
 * 재질 수 = 드로우콜 하한이므로, 정적 소품은 정점색 재질(paint/gloss/metal/tile/wood)에 Batch로 모은다.
 */
import * as THREE from '../vendor/three.module.min.js';
import { PAL } from './config.js';

/** 시간 등 전역 uniform */
export const U = {
  time: { value: 0 },
};

/** onBeforeCompile 체인 + 프로그램 캐시 키 합성 */
export function patch(mat, key, fn) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.userData.patchKey || '';
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    fn(sh);
  };
  mat.userData.patchKey = prevKey + '|' + key;
  mat.customProgramCacheKey = () => mat.userData.patchKey;
  return mat;
}

/**
 * 프레넬 림라이트 (역광 가장자리 빛). 위쪽을 향한 면을 조금 더 밝혀 햇살이 뒤에서 감싸는 느낌.
 */
export function withRim(mat, color = 0xfff0d2, strength = 0.35, power = 2.6) {
  const uRim = { value: new THREE.Color(color).multiplyScalar(strength) };
  const uPow = { value: power };
  mat.userData.rim = uRim;
  return patch(mat, 'rim', (sh) => {
    sh.uniforms.uRim = uRim;
    sh.uniforms.uRimPow = uPow;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;\nuniform float uRimPow;')
      .replace(
        '#include <opaque_fragment>',
        [
          'float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), uRimPow);',
          'rimF *= 0.45 + 0.55 * saturate(normal.y + 0.6);',
          'outgoingLight += uRim * rimF;',
          '#include <opaque_fragment>',
        ].join('\n')
      );
  });
}

const GLSL_NOISE = `
float bHash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float bNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bHash13(i), bHash13(i + vec3(1,0,0)), f.x), mix(bHash13(i + vec3(0,1,0)), bHash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bHash13(i + vec3(0,0,1)), bHash13(i + vec3(1,0,1)), f.x), mix(bHash13(i + vec3(0,1,1)), bHash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

/**
 * 패티: 굽기 색 셰이더. uCookTop/uCookBot (0 = 생, 1 = 익음) — 게임플레이에서 그대로 조절.
 * uSizzle (0~1) = 지글 중 기름 윤기(거칠기↓). 지오메트리는 바닥 중심 원점, 높이 H, 반경 R.
 * 가독성: 날것 = 선명한 분홍(잔무늬만, 흰 점 없음) ↔ 익음 = 진한 갈색 + 그릴에 닿은 면에 굵은 그릴 자국.
 */
export function pattyMaterial({ cookTop = 1, cookBot = 1, sizzle = 0, H, R }) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, clearcoat: 0.45, clearcoatRoughness: 0.4 });
  const u = {
    uCookTop: { value: cookTop },
    uCookBot: { value: cookBot },
    uSizzle: { value: sizzle },
  };
  m.userData.u = u;
  withRim(m, 0xffd9b0, 0.2, 2.4);
  return patch(m, 'patty', (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPL;\nvarying vec3 vPN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPL = position;\nvPN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uCookTop; uniform float uCookBot; uniform float uSizzle;
varying vec3 vPL; varying vec3 vPN;
${GLSL_NOISE}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float ly = clamp(vPL.y / ${H.toFixed(4)}, 0.0, 1.0);
float rr = length(vPL.xz) / ${R.toFixed(4)};
float n1 = bNoise(vPL * 90.0);
float n2 = bNoise(vPL * 24.0 + 7.0);
float cook = mix(uCookBot, uCookTop, smoothstep(0.35, 0.75, ly));
// 열이 옆면을 따라 천천히 번져 올라감 → 위에서 봐도 익는 게 보임
cook = max(cook, uCookBot * (1.0 - smoothstep(0.0, 0.2 + 0.6 * uCookBot, ly)));
cook = max(cook, uCookTop * smoothstep(0.8 - 0.6 * uCookTop, 1.0, ly));
// 아랫면이 익으면 윗면 가장자리도 갈색 테두리 → 위에서 봐도 '뒤집을 때'가 보임 (윗면 기준, 뒤집힌 뒤엔 반대)
cook = max(cook, uCookBot * 0.62 * smoothstep(0.5, 0.92, rr) * step(0.5, ly));
cook = max(cook, uCookTop * 0.62 * smoothstep(0.5, 0.92, rr) * step(ly, 0.5));
vec3 raw = vec3(0.74, 0.19, 0.23) * (0.9 + 0.16 * n2);
raw = mix(raw, vec3(0.86, 0.36, 0.4), smoothstep(0.6, 0.9, n1) * 0.3);
vec3 mid = vec3(0.5, 0.19, 0.09);
vec3 done = vec3(0.22, 0.085, 0.034) * (0.85 + 0.35 * n2);
vec3 pcol = cook < 0.5 ? mix(raw, mid, smoothstep(0.0, 1.0, cook * 2.0)) : mix(mid, done, (cook - 0.5) * 2.0);
pcol *= 0.92 + 0.14 * n1;
float face = abs(vPN.y);
float sideCook = vPN.y > 0.0 ? uCookTop : uCookBot;
float sline = abs(fract((vPL.x * 0.8 + vPL.z * 0.6) * 19.0) - 0.5);
float mark = (1.0 - smoothstep(0.075, 0.135, sline)) * smoothstep(0.7, 0.95, face) * smoothstep(0.45, 0.95, sideCook) * (1.0 - smoothstep(0.78, 0.95, rr));
pcol = mix(pcol, vec3(0.06, 0.025, 0.012), mark * 0.88);
diffuseColor.rgb = pcol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.66, 0.38, cook) - 0.16 * uSizzle;'
      );
  });
}

/** 털 결: 아주 고운 노이즈로 매트하게 (젤리·유리 느낌 제거) */
export function withFur(mat, scale = 1) {
  return patch(mat, 'fur' + scale, (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFP;\n${GLSL_NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float fz = bNoise(vFP * ${(190 * scale).toFixed(1)}) * 0.55 + bNoise(vFP * ${(48 * scale).toFixed(1)}) * 0.45;
diffuseColor.rgb *= 0.86 + 0.24 * fz;`
      );
  });
}

export function createMaterials(tex) {
  const M = {};

  M.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  M.gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0 });
  M.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.72 });
  M.tile = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: tex.tile,
    bumpMap: tex.tile,
    bumpScale: 1.6,
    roughness: 0.22,
  });
  M.wood = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.wood, roughness: 0.58 });
  M.menu = new THREE.MeshStandardMaterial({ map: tex.menu, roughness: 0.9 });
  M.outside = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  M.sky = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  M.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  M.blob = new THREE.MeshBasicMaterial({
    color: 0x3b2a1e,
    alphaMap: tex.blob,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // 음식
  M.bun = withRim(
    new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.52,
      sheen: 0.5,
      sheenColor: new THREE.Color(0xffe3b8),
      sheenRoughness: 0.55,
      clearcoat: 0.18,
      clearcoatRoughness: 0.45,
    }),
    0xfff0d0,
    0.3
  );
  M.sesame = new THREE.MeshStandardMaterial({ color: PAL.sesame, roughness: 0.42 });
  M.cheese = withRim(
    new THREE.MeshPhysicalMaterial({
      color: PAL.cheese,
      roughness: 0.32,
      emissive: new THREE.Color(0xf29a2e),
      emissiveIntensity: 0.12,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
    }),
    0xffe2a0,
    0.4
  );
  M.lettuce = withRim(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide }),
    0xf4ffd0,
    0.32
  );
  M.tomato = withRim(
    new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    0xffd0c0,
    0.25
  );

  // 손님
  // 털: 완전 매트 + 벨벳 같은 시인(sheen)으로 부드러운 가장자리 빛. 림은 약하게(유리구슬 느낌 방지)
  M.fur = withRim(
    withFur(
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 1,
        sheen: 0.7,
        sheenRoughness: 0.6,
        sheenColor: new THREE.Color(0xffe8cc),
      })
    ),
    0xffe4bf,
    0.16,
    3.0
  );
  M.cloth = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.9,
    sheen: 0.5,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(0xffffff),
  });
  M.eye = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  M.dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
  M.sauce = {
    ketchup: withRim(new THREE.MeshPhysicalMaterial({ color: PAL.ketchup, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15 }), 0xffd0c0, 0.25),
    mustard: withRim(new THREE.MeshPhysicalMaterial({ color: PAL.mustard, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2 }), 0xfff0c0, 0.25),
  };
  M.white = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

  return M;
}
