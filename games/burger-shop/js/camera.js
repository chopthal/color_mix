/**
 * 화면비 맞춤 카메라 + 장면 이동.
 * solveShot(): 대상 점들이 모두 화면 안(여백·UI 가림 영역 제외)에 들어오는 "포즈"를 계산한다.
 *  1) 내려보기 각(pitch)의 일부는 회전으로, 나머지는 렌즈 시프트(비대칭 절두체)로 처리 → 세로선이 덜 기울어 디오라마 느낌
 *  2) 필요한 세로 FOV가 maxVFov를 넘으면 dolly 방향으로 물러난다.
 * 포즈 = { eye, pitch, tanV, shiftX, shiftY } — 숫자라서 장면 사이를 부드럽게 보간할 수 있다.
 */
import * as THREE from '../vendor/three.module.min.js';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

export function cornersOf(objects, out = []) {
  const box = new THREE.Box3();
  for (const o of objects) {
    if (!o) continue;
    if (o.isVector3) {
      out.push(o.clone());
      continue;
    }
    if (o.isBox3) box.copy(o);
    else box.setFromObject(o, false);
    if (box.isEmpty()) continue;
    for (let i = 0; i < 8; i++) {
      out.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    }
  }
  return out;
}

/**
 * insets = 화면 비율(0~1) { l, r, t, b }: UI(주문 카드·상단 버튼)가 가리는 영역. 대상은 남은 영역 가운데에 맞춘다.
 */
function solve(eye, pts, shot, aspect, ins) {
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const p of pts) {
    const a = Math.atan2(p.y - eye.y, Math.max(0.05, eye.z - p.z));
    vMin = Math.min(vMin, a);
    vMax = Math.max(vMax, a);
  }
  const pitch = ((vMin + vMax) / 2) * shot.pitchShare;
  _q.setFromEuler(_e.set(pitch, 0, 0)).invert();
  let tyMin = Infinity;
  let tyMax = -Infinity;
  let txMin = Infinity;
  let txMax = -Infinity;
  for (const p of pts) {
    _v.copy(p).sub(eye).applyQuaternion(_q);
    const z = Math.max(0.05, -_v.z);
    const tx = _v.x / z;
    const ty = _v.y / z;
    tyMin = Math.min(tyMin, ty);
    tyMax = Math.max(tyMax, ty);
    txMin = Math.min(txMin, tx);
    txMax = Math.max(txMax, tx);
  }
  const m = 1 + shot.margin * 2;
  const halfY = ((tyMax - tyMin) / 2) * m;
  const halfX = ((txMax - txMin) / 2) * m;
  const fw = Math.max(0.2, 1 - ins.l - ins.r);
  const fh = Math.max(0.2, 1 - ins.t - ins.b);
  const tanV = Math.max(halfY / fh, halfX / fw / aspect);
  const tanH = tanV * aspect;
  const slack = tanV * fh - halfY;
  const up = aspect < 1 ? shot.slackUp[0] : shot.slackUp[1];
  const cy = (tyMax + tyMin) / 2;
  const cx = (txMax + txMin) / 2;
  return {
    pitch,
    tanV,
    // 사용 가능한 영역의 가운데 = 대상 가운데 (UI 쪽 반대로 민다)
    shiftX: cx - tanH * (ins.l - ins.r),
    shiftY: cy - tanV * (ins.b - ins.t) + slack * (2 * up - 1),
    vfov: (2 * Math.atan(tanV) * 180) / Math.PI,
    // 세로 화면은 가로 FOV(좁은 쪽)로 왜곡을 판단 → 세로 폰에서 카메라가 불필요하게 멀어지지 않게
    fovCheck: (2 * Math.atan(tanV * Math.min(1, aspect)) * 180) / Math.PI,
  };
}

export function solveShot(shot, pts, aspect, insets = { l: 0, r: 0, t: 0, b: 0 }) {
  // 세로 화면 전용 눈 위치(더 높이서 내려다봐 앞뒤 줄이 겹치지 않게)
  const eye = new THREE.Vector3().fromArray(aspect < 0.9 && shot.eyeTall ? shot.eyeTall : shot.eye);
  const dolly = new THREE.Vector3().fromArray(shot.dolly).normalize().multiplyScalar(shot.dollyStep);
  let res = solve(eye, pts, shot, aspect, insets);
  for (let i = 0; i < (shot.maxDollySteps ?? 40) && res.fovCheck > shot.maxVFov; i++) {
    eye.add(dolly);
    res = solve(eye, pts, shot, aspect, insets);
  }
  return { eye, pitch: res.pitch, tanV: res.tanV, shiftX: res.shiftX, shiftY: res.shiftY };
}

export function lerpPose(a, b, t, out = {}) {
  out.eye = (out.eye || new THREE.Vector3()).copy(a.eye).lerp(b.eye, t);
  out.pitch = a.pitch + (b.pitch - a.pitch) * t;
  // FOV는 로그 공간에서 보간해야 줌이 고르게 느껴진다
  out.tanV = Math.exp(Math.log(a.tanV) + (Math.log(b.tanV) - Math.log(a.tanV)) * t);
  out.shiftX = a.shiftX + (b.shiftX - a.shiftX) * t;
  out.shiftY = a.shiftY + (b.shiftY - a.shiftY) * t;
  return out;
}

export function applyPose(camera, pose, aspect) {
  camera.position.copy(pose.eye);
  camera.rotation.set(pose.pitch, 0, 0, 'YXZ');
  camera.aspect = aspect;
  camera.fov = (2 * Math.atan(pose.tanV) * 180) / Math.PI;
  const n = camera.near;
  const tV = pose.tanV;
  const tH = pose.tanV * aspect;
  const sx = pose.shiftX;
  const sy = pose.shiftY;
  camera.projectionMatrix.makePerspective(n * (sx - tH), n * (sx + tH), n * (sy + tV), n * (sy - tV), n, camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld(true);
}
