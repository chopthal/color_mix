/**
 * 소스 선: 손가락이 지나간 자리를 따라 실제 튜브 메시가 그려진다(패티 위 자유 그림).
 * 점은 버거 층 로컬 좌표. 선 하나 = 메시 하나 (손을 뗐다 다시 짜면 새 선).
 * 저fps·빠른 손놀림에도 끊기지 않게: 입력 점 사이를 STEP 간격으로 보간해 채운다.
 * 윗빵이 덮이면 makeDrips()로 빵 가장자리에 소스가 흘러나온 방울을 붙여 옆에서도 소스가 읽히게 한다.
 */
import * as THREE from '../../vendor/three.module.min.js';
import { Batch } from '../geo.js';

const STEP = 0.006;
const MAX_PTS = 600;

export class SauceLine {
  constructor(material, radius = 0.0165) {
    this.pts = [];
    this.radius = radius;
    this.material = material;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.userData.ownGeo = true;
    this.dirty = false;
    this.mesh.visible = false;
  }

  /** 점 추가(가까우면 무시, 멀면 사이를 보간). 반환 = 추가 여부 */
  add(p) {
    const last = this.pts[this.pts.length - 1];
    if (last) {
      const d = last.distanceTo(p);
      if (d < STEP * 0.8) return false;
      const n = Math.min(40, Math.floor(d / STEP));
      for (let i = 1; i < n; i++) this.pts.push(last.clone().lerp(p, i / n));
    }
    this.pts.push(p.clone());
    if (this.pts.length > MAX_PTS) this.pts.splice(0, this.pts.length - MAX_PTS);
    this.dirty = true;
    return true;
  }

  get length() {
    let L = 0;
    for (let i = 1; i < this.pts.length; i++) L += this.pts[i].distanceTo(this.pts[i - 1]);
    return L;
  }

  rebuild() {
    if (!this.dirty) return;
    this.dirty = false;
    const n = this.pts.length;
    if (n < 2) {
      if (n === 1) {
        const g = new THREE.SphereGeometry(this.radius * 1.5, 14, 8);
        g.scale(1, 0.55, 1);
        g.translate(this.pts[0].x, this.pts[0].y, this.pts[0].z);
        this.mesh.geometry.dispose();
        this.mesh.geometry = g;
        this.mesh.visible = true;
      }
      return;
    }
    // 보간된 점이 촘촘하므로 곡선 분할은 점 수 비례(상한)
    const curve = new THREE.CatmullRomCurve3(this.pts, false, 'centripetal');
    const seg = Math.min(500, Math.max(8, Math.round(n * 1.2)));
    const tube = new THREE.TubeGeometry(curve, seg, this.radius, 8, false);
    const base = this.pts[0].y;
    const b = new Batch();
    b.add(tube);
    // 양 끝 둥근 방울
    for (const q of [this.pts[0], this.pts[n - 1]]) b.add(new THREE.SphereGeometry(this.radius, 10, 6), { pos: [q.x, q.y, q.z] });
    tube.dispose();
    const g = b.build();
    // 납작하게(소스가 퍼진 느낌)
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, base + (p.getY(i) - base) * 0.55);
    g.computeVertexNormals();
    g.deleteAttribute('color');
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.mesh.visible = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

/**
 * 윗빵 가장자리 소스 방울: lines의 점 중 가장자리 쪽 각도 몇 군데를 골라 빵 테두리에 흘러내린 방울을 만든다.
 * 반환 = 방울 메시(층 로컬 좌표, 소스 재질) 또는 null
 */
export function makeDrips(lines, R, y, material) {
  const pts = [];
  for (const l of lines) for (const q of l.pts) pts.push(q);
  if (pts.length < 2) return null;
  const picks = [];
  // 각도 구간(12칸)마다 가장 바깥 점 → 바깥 점이 많은 구간부터 최대 5개
  const bins = new Array(12).fill(null);
  for (const q of pts) {
    const a = Math.atan2(q.z, q.x);
    const r = Math.hypot(q.x, q.z);
    const k = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12) % 12;
    if (!bins[k] || r > bins[k].r) bins[k] = { a, r };
  }
  const list = bins.filter(Boolean).sort((A, B) => B.r - A.r);
  for (const e of list) {
    if (picks.length >= 5) break;
    if (picks.some((p) => Math.abs(Math.atan2(Math.sin(p.a - e.a), Math.cos(p.a - e.a))) < 0.7)) continue;
    picks.push(e);
  }
  // 앞쪽(+z, 카메라 쪽)에 하나는 꼭 보이게
  if (!picks.some((p) => Math.sin(p.a) > 0.5)) picks.push({ a: Math.PI / 2 + 0.3, r: R });
  const b = new Batch();
  picks.forEach((e, i) => {
    const len = 0.022 + (i % 3) * 0.008;
    const x = Math.cos(e.a) * R;
    const z = Math.sin(e.a) * R;
    // 가장자리 띠(빵 아래로 살짝 삐져나옴) + 늘어진 방울
    b.add(new THREE.SphereGeometry(1, 12, 8), { pos: [x * 0.97, y, z * 0.97], rot: [0, -e.a, 0], scale: [0.016, 0.009, 0.03] });
    b.add(new THREE.CapsuleGeometry(0.0085, len, 4, 8), { pos: [x * 1.0, y - len / 2 - 0.002, z * 1.0] });
    b.add(new THREE.SphereGeometry(0.012, 10, 8), { pos: [x * 1.0, y - len - 0.004, z * 1.0], scale: [1, 1.1, 1] });
  });
  const g = b.build();
  g.deleteAttribute('color');
  const me = new THREE.Mesh(g, material);
  me.castShadow = false;
  me.userData.ownGeo = true;
  return me;
}
