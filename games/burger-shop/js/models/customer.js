/**
 * 손님 공용 리그 (아기 곰 기준 — 6종이 같은 구조를 종별 파라미터로 재사용).
 * 구조: group(발바닥 원점, +z가 정면)
 *        └ body(엉덩이 피벗: 숨쉬기·기울기) ─ 몸통 · 턱받이 · armL/armR(어깨 피벗) · head · tail
 *        head ─ 머리(주둥이·볼) · 귀 2 · 얼굴(코/부리/코끼리 코) · 입(웃음/벌림) · 눈(보통/웃음)
 * 종별 실루엣(config CUSTOMERS[종].face / ears): 곰(둥근 귀·주둥이) · 토끼(긴 귀·앞니) · 펭귄(부리·하얀 얼굴·지느러미)
 *   · 고양이(뾰족 귀·수염·이마 줄무늬·꼬리) · 강아지(늘어진 귀·큰 코·혀·꼬리) · 아기 코끼리(부채 귀·긴 코)
 * 포즈: rest(선반에 앞발) · hold(두 손으로 버거) · wave · walk · cheer · flap(펭귄 파닥)
 * 표정: normal · happy(^^) · wow(눈 크게) + talk(입 뻥긋) · chew · lick(혀) · wag(꼬리) · trunk(코 들기)
 * 손님이 떠나면 dispose()로 지오메트리를 모두 해제(재질은 공용).
 */
import * as THREE from '../../vendor/three.module.min.js';
import { Batch, capsule, smooth } from '../geo.js';

const S = (r, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h);
const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3();

const SHOULDER = { x: 0.215, y: 0.7, z: 0.05 };
const HEAD_Y = 0.86;

export class Customer {
  /** ledge = 선반 윗면(손님 로컬 y, z) */
  constructor(M, sp, { ledgeY = 0.52, ledgeZ = 0.3, kind = 'bear' } = {}) {
    this.sp = sp;
    this.kind = kind;
    this.geos = [];
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.body.position.y = 0.2;
    this.group.add(this.body);
    this.inner = new THREE.Group();
    this.inner.position.y = -0.2;
    this.body.add(this.inner);
    this.head = new THREE.Group();
    this.head.position.set(0, HEAD_Y, 0.03);
    this.inner.add(this.head);
    const mk = (batch, mat, opts) => {
      const me = batch.mesh(mat, opts);
      this.geos.push(me.geometry);
      return me;
    };
    const face = sp.face;

    const furC = (c, p) => c.multiplyScalar(0.8 + 0.2 * smooth(0.25, 0.85, p.y));

    /* 몸통 + 배 */
    const torso = new Batch();
    torso.add(S(1, 32, 24), { pos: [0, 0.5, 0], scale: [0.26, 0.33, 0.23], color: sp.fur, colorFn: furC });
    if (face === 'beak') {
      // 펭귄: 넓고 하얀 배
      torso.add(S(1, 28, 20), { pos: [0, 0.47, 0.07], scale: [0.21, 0.29, 0.17], color: sp.belly });
    } else {
      torso.add(S(1, 24, 16), { pos: [0, 0.43, 0.12], scale: [0.18, 0.21, 0.12], color: sp.belly, colorFn: furC });
    }
    this.inner.add(mk(torso, M.fur));

    /* 턱받이 (종마다 옷깃 색이 다름): 가슴 앞 둥근 천 + 테두리 + 단추 */
    const bib = new Batch();
    const bc = new THREE.Color();
    const tc = new THREE.Color(sp.bibTrim);
    bib.add(S(1, 32, 16), {
      pos: [0, 0.685, 0.14],
      rot: [-0.42, 0, 0],
      scale: [0.2, 0.14, 0.085],
      color: sp.bib,
      colorFn: (c, p) => {
        const d = Math.hypot(p.x / 0.2, (p.y - 0.66) / 0.13);
        bc.copy(c);
        c.copy(bc).lerp(tc, smooth(0.78, 0.86, d));
      },
    });
    for (const sx of [-1, 1]) {
      bib.add(S(1, 12, 8), { pos: [sx * 0.05, 0.62, 0.225], scale: [0.017, 0.017, 0.01], color: sp.bibTrim });
    }
    this.inner.add(mk(bib, M.cloth));

    /* 팔 (어깨 피벗, 아래(-Y)로 뻗은 캡슐 + 앞발) — 펭귄은 납작한 지느러미 */
    const sh = new THREE.Vector3(SHOULDER.x, SHOULDER.y, SHOULDER.z);
    const restPaw = new THREE.Vector3(0.17, ledgeY + 0.06, ledgeZ);
    this.armLen = Math.max(0.22, restPaw.distanceTo(sh));
    const L = this.armLen;
    this.arms = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * SHOULDER.x, SHOULDER.y, SHOULDER.z);
      const a = new Batch();
      if (sp.flippers) {
        a.add(S(1, 20, 14), { pos: [0, -L * 0.52, 0], scale: [0.045, L * 0.56, 0.1], color: sp.fur });
        a.add(S(1, 16, 10), { pos: [0, -L * 0.98, 0.02], scale: [0.05, 0.06, 0.08], color: sp.fur });
      } else {
        a.add(capsule(0.07, L - 0.02, 6, 14), { pos: [0, -L / 2, 0], color: sp.fur, colorFn: (c) => c.multiplyScalar(0.92) });
        a.add(S(1, 20, 14), { pos: [0, -L, 0.004], scale: [0.082, 0.07, 0.088], color: sp.fur });
        a.add(S(1, 14, 10), { pos: [0, -L - 0.02, 0.04], scale: [0.05, 0.03, 0.045], color: sp.muzzle });
      }
      pivot.add(mk(a, M.fur));
      this.inner.add(pivot);
      this.arms.push({ sx, pivot, q: new THREE.Quaternion(), target: new THREE.Quaternion() });
    }
    this.restTargets = [-1, 1].map((sx) => new THREE.Vector3(sx * restPaw.x, restPaw.y, restPaw.z));
    this.holdAnchor = new THREE.Object3D();
    this.inner.add(this.holdAnchor);

    /* 머리 */
    const headB = new Batch();
    const headC = (c, p, n) => {
      c.multiplyScalar(0.82 + 0.24 * smooth(-0.1, 0.34, p.y));
      c.multiplyScalar(0.95 + 0.07 * Math.max(0, n.z));
    };
    const headScale = face === 'trunk' ? [0.285, 0.25, 0.255] : face === 'beak' ? [0.26, 0.25, 0.25] : [0.27, 0.245, 0.25];
    if (face === 'cat' && sp.stripes) {
      // 이마 줄무늬 3개
      const st = new THREE.Color(sp.stripes);
      headB.add(S(1, 40, 30), {
        pos: [0, 0.12, 0],
        scale: headScale,
        color: sp.fur,
        colorFn: (c, p, n) => {
          headC(c, p, n);
          const lx = p.x;
          const up = smooth(0.16, 0.25, p.y) * smooth(-0.3, 0.1, n.z);
          const band = Math.max(0, Math.cos(lx * 48)) ** 6 * (Math.abs(lx) < 0.09 ? 1 : 0);
          c.lerp(st, band * up * 0.95);
        },
      });
    } else if (face === 'dog' && sp.spot) {
      const spot = new THREE.Color(sp.spot);
      headB.add(S(1, 40, 30), {
        pos: [0, 0.12, 0],
        scale: headScale,
        color: sp.fur,
        colorFn: (c, p, n) => {
          headC(c, p, n);
          // 한쪽 눈가 갈색 점박이
          const d = Math.hypot((p.x + 0.1) / 0.085, (p.y - 0.17) / 0.075);
          c.lerp(spot, (1 - smooth(0.8, 1.0, d)) * smooth(0, 0.3, n.z));
        },
      });
    } else {
      headB.add(S(1, 40, 30), { pos: [0, 0.12, 0], scale: headScale, color: sp.fur, colorFn: headC });
    }
    const ms = sp.muzzleScale || 1;
    if (face === 'bear' || face === 'dog') {
      headB.add(S(1, 28, 20), { pos: [0, 0.055, 0.2], scale: [0.125 * ms, 0.088 * ms, 0.085 * ms], color: sp.muzzle });
    } else if (face === 'bunny' || face === 'cat') {
      // 볼록한 두 볼(ω 주둥이)
      for (const sx of [-1, 1]) headB.add(S(1, 20, 14), { pos: [sx * 0.04, 0.05, 0.225], scale: [0.062 * ms * 1.25, 0.05 * ms * 1.2, 0.05], color: sp.muzzle });
    } else if (face === 'beak') {
      // 하얀 얼굴 가면 (하트 모양: 두 원)
      for (const sx of [-1, 1]) headB.add(S(1, 24, 18), { pos: [sx * 0.075, 0.125, 0.115], scale: [0.12, 0.14, 0.14], color: sp.muzzle });
      headB.add(S(1, 24, 18), { pos: [0, 0.06, 0.14], scale: [0.15, 0.1, 0.12], color: sp.muzzle });
    } else if (face === 'trunk') {
      headB.add(S(1, 24, 18), { pos: [0, 0.075, 0.18], scale: [0.09, 0.085, 0.09], color: sp.fur });
    }
    for (const sx of [-1, 1]) {
      headB.add(S(1, 20, 12), { pos: [sx * 0.165, 0.065, 0.168], rot: [0, sx * 0.75, 0], scale: [0.052, 0.034, 0.02], color: sp.cheek });
    }
    this.head.add(mk(headB, M.fur));

    // 귀
    this.ears = [];
    this.earBase = [];
    if (sp.ears !== 'none') {
      for (const sx of [-1, 1]) {
        const eb = new Batch();
        buildEar(eb, sp, sx);
        const ear = mk(eb, M.fur);
        const pose = earPose(sp.ears, sx);
        ear.position.set(...pose.pos);
        ear.rotation.set(...pose.rot);
        this.head.add(ear);
        this.ears.push(ear);
        this.earBase.push(pose.rot.slice());
      }
    }

    // 코·부리·수염·앞니 (짙은/고유색)
    const fb = new Batch();
    if (face === 'bear' || face === 'dog') {
      const big = face === 'dog' ? 1.35 : 1;
      fb.add(S(1, 20, 14), { pos: [0, 0.098, 0.283 + (big - 1) * 0.03], scale: [0.042 * big, 0.03 * big, 0.028 * big], color: sp.nose });
      fb.add(S(1, 8, 6), { pos: [-0.012, 0.11, 0.307 + (big - 1) * 0.04], scale: [0.012, 0.007, 0.006], color: 0x8a6a5e });
      fb.add(capsule(0.0042, 0.018, 2, 6), { pos: [0, 0.064, 0.284 + (big - 1) * 0.03], color: sp.nose });
    } else if (face === 'bunny' || face === 'cat') {
      fb.add(S(1, 16, 12), { pos: [0, 0.088, 0.265], scale: [0.026, 0.018, 0.016], color: sp.nose });
      if (face === 'bunny') {
        // 앞니 두 개
        for (const sx of [-1, 1]) fb.add(new THREE.BoxGeometry(0.016, 0.022, 0.008), { pos: [sx * 0.0095, 0.018, 0.262], color: 0xffffff });
      } else {
        // 수염 (양쪽 3가닥)
        for (const sx of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            fb.add(capsule(0.0028, 0.085, 2, 4), {
              pos: [sx * 0.125, 0.06 + (i - 1) * 0.018, 0.225],
              rot: [0, sx * 0.35, Math.PI / 2 + sx * (i - 1) * 0.18],
              color: 0x6b4a3a,
            });
          }
        }
      }
    } else if (face === 'beak') {
      fb.add(new THREE.ConeGeometry(0.042, 0.1, 18), { pos: [0, 0.085, 0.27], rot: [Math.PI / 2 + 0.12, 0, 0], scale: [1.25, 1, 0.75], color: sp.nose });
    }
    if (fb.count) this.head.add(mk(fb, face === 'beak' ? M.gloss : M.dark, { cast: false }));

    // 코끼리 코: 피벗(주둥이)에서 아래로 늘어졌다가 끝이 앞으로 말림. trunk(0~1) = 앞으로 들어 올림
    this.trunk = null;
    if (face === 'trunk') {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const a = t * 1.9;
        pts.push(new THREE.Vector3(0, -Math.sin(a) * 0.15 - t * 0.02, Math.cos(a) * 0.02 + t * 0.04 + (t > 0.7 ? (t - 0.7) * 0.18 : 0)));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 24, 1, 14, false);
      const p = tube.attributes.position;
      // 굵기: 뿌리 0.055 → 끝 0.03 (튜브 반경 1을 다시 스케일)
      const centers = curve.getSpacedPoints(24);
      for (let i = 0; i < p.count; i++) {
        const seg = Math.min(24, Math.floor(i / 15));
        const c = centers[seg];
        const r = 0.056 - 0.026 * (seg / 24);
        _v.fromBufferAttribute(p, i).sub(c).multiplyScalar(r).add(c);
        p.setXYZ(i, _v.x, _v.y, _v.z);
      }
      tube.computeVertexNormals();
      const tb = new Batch();
      tb.add(tube, { color: sp.fur, colorFn: (c, q) => c.multiplyScalar(0.92 + 0.12 * smooth(-0.2, 0, q.y)) });
      // 콧구멍 끝 (분홍 링)
      const tip = pts[pts.length - 1];
      tb.add(S(1, 14, 10), { pos: [tip.x, tip.y - 0.004, tip.z + 0.012], scale: [0.032, 0.018, 0.028], color: sp.earIn });
      this.trunk = new THREE.Group();
      this.trunk.position.set(0, 0.09, 0.235);
      this.trunk.add(mk(tb, M.fur));
      this.trunkTip = new THREE.Object3D();
      this.trunkTip.position.copy(tip);
      this.trunk.add(this.trunkTip);
      this.head.add(this.trunk);
    }

    // 입: 웃음(ω) / 벌림(O + 혀)
    const mouthY = face === 'beak' ? 0.03 : face === 'trunk' ? -0.005 : face === 'bunny' || face === 'cat' ? 0.036 : 0.05;
    const mouthZ = face === 'beak' ? 0.24 : face === 'trunk' ? 0.235 : face === 'bunny' || face === 'cat' ? 0.262 : 0.282;
    const smile = new Batch();
    if (face === 'beak') {
      smile.add(new THREE.ConeGeometry(0.03, 0.06, 14), { pos: [0, mouthY + 0.02, mouthZ + 0.03], rot: [Math.PI / 2 + 0.35, 0, 0], scale: [1.2, 1, 0.5], color: sp.nose });
    } else {
      for (const sx of [-1, 1]) {
        smile.add(new THREE.TorusGeometry(0.018, 0.0045, 6, 14, Math.PI), { pos: [sx * 0.018, mouthY, mouthZ], rot: [0.1, 0, Math.PI], color: face === 'trunk' ? 0x5d5a6e : sp.nose === 0xe57f90 || sp.nose === 0xe98d8a ? 0x7a4a44 : sp.nose });
      }
    }
    this.mouthSmile = mk(smile, face === 'beak' ? M.gloss : M.dark, { cast: false });
    const open = new Batch();
    open.add(S(1, 18, 12), { pos: [0, mouthY - 0.015, mouthZ - 0.012], scale: [0.04, 0.034, 0.02], color: 0x5a2a26 });
    open.add(S(1, 14, 10), { pos: [0, mouthY - 0.028, mouthZ + 0.001], scale: [0.026, 0.016, 0.01], color: 0xf08a86 });
    if (face === 'beak') open.add(new THREE.ConeGeometry(0.03, 0.06, 14), { pos: [0, mouthY - 0.008, mouthZ + 0.03], rot: [Math.PI / 2 + 0.75, 0, 0], scale: [1.2, 1, 0.5], color: sp.nose });
    this.mouthOpen = mk(open, M.dark, { cast: false });
    this.mouthOpen.visible = false;
    this.head.add(this.mouthSmile, this.mouthOpen);
    // 강아지 혀 날름 (lick)
    this.tongue = null;
    if (face === 'dog') {
      const tg = new Batch();
      tg.add(S(1, 16, 12), { pos: [0, -0.02, 0.0], scale: [0.03, 0.045, 0.014], color: 0xf07f86 });
      this.tongue = mk(tg, M.dark, { cast: false });
      this.tongue.position.set(0, mouthY - 0.01, mouthZ + 0.004);
      this.tongue.visible = false;
      this.head.add(this.tongue);
    }

    // 눈: 보통(검은 타원 + 하이라이트) / 웃음(^^)
    this.eyes = new THREE.Group();
    this.eyes.position.set(0, 0.15, face === 'beak' ? 0.235 : 0.24);
    this.head.add(this.eyes);
    const eyes = new Batch();
    const hi = new Batch();
    const happy = new Batch();
    const ex0 = face === 'trunk' ? 0.105 : 0.098;
    for (const sx of [-1, 1]) {
      const ex = sx * ex0;
      eyes.add(S(1, 20, 16), { pos: [ex, 0, -0.012], rot: [0, sx * 0.38, 0], scale: [0.04, 0.05, 0.028], color: 0x2b1d17 });
      hi.add(S(1, 12, 8), { pos: [ex + sx * 0.004 + 0.011, 0.019, 0.014], scale: 0.0125 });
      hi.add(S(1, 10, 6), { pos: [ex - 0.012, -0.016, 0.014], scale: 0.006 });
      happy.add(new THREE.TorusGeometry(0.03, 0.0075, 6, 16, Math.PI), { pos: [ex, -0.012, 0.006], rot: [0, sx * 0.38, 0], color: 0x2b1d17 });
    }
    this.eyeNormal = new THREE.Group();
    this.eyeNormal.add(mk(eyes, M.eye, { cast: false }), mk(hi, M.white, { cast: false, receive: false }));
    this.eyeHappy = mk(happy, M.dark, { cast: false });
    this.eyeHappy.visible = false;
    this.eyes.add(this.eyeNormal, this.eyeHappy);

    // 꼬리 (고양이: 길게 휘어 올라감 / 강아지: 짧게 위로) — 몸 옆으로 보이게
    this.tail = null;
    if (sp.tail) {
      const tb = new Batch();
      if (sp.tail === 'cat') {
        const pts = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          pts.push(new THREE.Vector3(t * 0.2, t * 0.32 + Math.sin(t * 3) * 0.04, -t * 0.05));
        }
        tb.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.026, 10, false), { color: sp.fur });
        tb.add(S(1, 12, 10), { pos: [0.2, 0.33 + Math.sin(3) * 0.04, -0.05], scale: 0.03, color: sp.stripes || sp.fur });
      } else {
        tb.add(S(1, 16, 12), { pos: [0.06, 0.1, 0], rot: [0, 0, -0.7], scale: [0.04, 0.11, 0.04], color: sp.fur });
      }
      this.tail = new THREE.Group();
      this.tail.add(mk(tb, M.fur));
      // 선반 위로 보이게 어깨 옆에서 위로 (몸 뒤쪽)
      this.tail.position.set(0.17, sp.tail === 'cat' ? 0.5 : 0.56, -0.13);
      this.inner.add(this.tail);
    }

    this.group.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });

    // 상태
    this.face = 'normal';
    this.talkUntil = 0;
    this.chewUntil = 0;
    this.lickUntil = 0;
    this.pose = 'rest';
    this.walking = 0; // 0~1 걷기 섞임
    this.walkPhase = 0;
    this.lean = 0; // 앞으로 숙이기(한입)
    this.hop = 0; // 기쁨 점프 높이
    this.wag = 0; // 꼬리 흔들기 세기(0~1)
    this.trunkLift = 0; // 코끼리 코 들기(0~1)
    this.flapAmt = 0;
    this.t = 0;
    const w = sp.walk || [9, 0.035, 0.06, 1];
    this.walkStyle = { rate: w[0], bob: w[1], sway: w[2], dur: w[3] };
    this.setPose('rest', true);
  }

  /** 상체가 화면에 맞을 점들(로컬 → 월드는 호출 쪽에서) */
  get upperBox() {
    return new THREE.Box3(new THREE.Vector3(-0.36, 0.5, -0.25), new THREE.Vector3(0.36, 1.32, 0.42));
  }

  setFace(f) {
    this.face = f;
    this.eyeNormal.visible = f !== 'happy';
    this.eyeHappy.visible = f === 'happy';
    this.eyes.scale.setScalar(f === 'wow' ? 1.18 : 1);
  }

  talk(sec) {
    this.talkUntil = this.t + sec;
  }

  chew(sec) {
    this.chewUntil = this.t + sec;
  }

  lick(sec) {
    this.lickUntil = this.t + sec;
  }

  setPose(p, instant = false) {
    this.pose = p;
    for (const a of this.arms) {
      this.poseTarget(a, 0, a.target);
      if (instant) a.q.copy(a.target);
    }
  }

  /** 포즈별 팔 방향 (어깨 기준 목표점 → 회전) */
  poseTarget(a, t, out) {
    const sx = a.sx;
    const sh = _v.set(sx * SHOULDER.x, SHOULDER.y, SHOULDER.z);
    let tgt;
    switch (this.pose) {
      case 'hold':
        tgt = new THREE.Vector3(sx * 0.12, 0.83, 0.38);
        break;
      case 'wave':
        tgt = sx > 0 ? new THREE.Vector3(0.44 + 0.06 * Math.sin(t * 9), 1.05, 0.16) : this.restTargets[0].clone();
        break;
      case 'waveFree':
        tgt = sx > 0 ? new THREE.Vector3(0.44 + 0.07 * Math.sin(t * 8 + this.kind.length), 1.08, 0.16) : new THREE.Vector3(-0.3, 0.32, 0.08);
        break;
      case 'cheer':
        tgt = new THREE.Vector3(sx * 0.42, 1.02 + 0.04 * Math.sin(t * 10 + sx), 0.12);
        break;
      case 'flap':
        tgt = new THREE.Vector3(sx * (0.34 + 0.12 * Math.sin(t * 22)), 0.52 + 0.14 * Math.sin(t * 22), 0.08);
        break;
      case 'walk':
        tgt = new THREE.Vector3(sx * 0.3, 0.38, 0.05 + 0.12 * Math.sin(this.walkPhase + (sx > 0 ? 0 : Math.PI)));
        break;
      default:
        tgt = this.restTargets[sx < 0 ? 0 : 1].clone();
    }
    const dir = tgt.sub(sh).normalize();
    return out.setFromUnitVectors(DOWN, dir);
  }

  /** 앞발 가운데(버거 잡는 자리) 로컬 좌표 */
  pawMid(out) {
    out.set(0, 0, 0);
    for (const a of this.arms) {
      _v.set(0, -this.armLen, 0.03).applyQuaternion(a.q).add(a.pivot.position);
      out.add(_v);
    }
    return out.multiplyScalar(0.5);
  }

  update(t, dt) {
    this.t = t;
    const br = Math.sin(t * 2.1);
    this.body.scale.set(1 + 0.01 * br, 1 + 0.016 * br, 1 + 0.01 * br);
    // 걷기: 종마다 다름 (코끼리 = 느리고 크게 쿵쿵, 펭귄 = 짧은 보폭으로 뒤뚱)
    const ws = this.walkStyle;
    if (this.walking > 0) this.walkPhase += dt * ws.rate;
    const w = this.walking;
    const bob = Math.abs(Math.sin(this.walkPhase)) * ws.bob * w;
    this.body.position.y = 0.2 + bob + this.hop;
    this.body.rotation.z = ws.sway * Math.sin(this.walkPhase) * w;
    this.body.rotation.x = this.lean * 0.22;
    this.head.position.y = HEAD_Y + 0.006 * br;
    this.head.rotation.z = (0.07 * Math.sin(t * 0.8) + 0.04) * (1 - w);
    this.head.rotation.x = -0.04 + 0.02 * Math.sin(t * 0.6 + 1) + this.lean * 0.2;
    this.head.rotation.y = 0.05 * Math.sin(t * 0.5);
    // 깜빡
    if (this.face !== 'happy') {
      const bt = t % 3.4;
      const blink = bt < 0.14 ? Math.sin((bt / 0.14) * Math.PI) : 0;
      this.eyes.scale.y = (this.face === 'wow' ? 1.18 : 1) * (1 - 0.9 * blink);
    }
    // 귀 쫑긋 (긴 귀·부채 귀는 살랑)
    if (this.ears.length) {
      const et = t % 5.2;
      const flick = et < 0.3 ? Math.sin((et / 0.3) * Math.PI) : 0;
      const e0 = this.earBase[0];
      const e1 = this.earBase[1];
      if (this.sp.ears === 'fan') {
        const f = 0.12 * Math.sin(t * 2.2) + 0.25 * flick;
        this.ears[0].rotation.set(e0[0], e0[1] - f, e0[2]);
        this.ears[1].rotation.set(e1[0], e1[1] + f, e1[2]);
      } else if (this.sp.ears === 'floppy') {
        const f = 0.06 * Math.sin(t * 2.6) + 0.12 * w * Math.sin(this.walkPhase);
        this.ears[0].rotation.set(e0[0], e0[1], e0[2] + f);
        this.ears[1].rotation.set(e1[0], e1[1], e1[2] - f);
      } else {
        this.ears[0].rotation.set(e0[0], e0[1], e0[2] + 0.18 * flick);
        this.ears[1].rotation.set(e1[0], e1[1], e1[2]);
      }
    }
    // 입: 말하기 뻥긋 / 씹기
    let open = false;
    if (t < this.talkUntil) open = Math.sin(t * 17) > 0.1;
    else if (t < this.chewUntil) open = Math.sin(t * (this.kind === 'rabbit' ? 24 : 11)) > 0.4;
    this.mouthOpen.visible = open;
    this.mouthSmile.visible = !open;
    if (this.tongue) {
      const lk = t < this.lickUntil;
      this.tongue.visible = lk;
      if (lk) this.tongue.rotation.x = -0.3 + 0.5 * Math.sin(t * 16);
    }
    // 꼬리: 평소 살랑, wag(0~1)만큼 빠르고 크게
    if (this.tail) {
      const sp = 2.2 + this.wag * 14;
      const amp = 0.18 + this.wag * 0.35;
      this.tail.rotation.z = -0.2 + amp * Math.sin(t * sp);
      this.tail.rotation.y = 0.15 * Math.sin(t * sp * 0.5);
    }
    if (this.trunk) {
      const lift = this.trunkLift;
      this.trunk.rotation.x = -lift * 1.75 + 0.05 * Math.sin(t * 1.6) * (1 - lift);
      this.trunk.rotation.z = 0.08 * Math.sin(t * 1.1) * (1 - lift);
    }
    // 팔
    const k = 1 - Math.exp(-dt * (this.pose === 'flap' ? 30 : 10));
    for (const a of this.arms) {
      this.poseTarget(a, t, a.target);
      a.q.slerp(a.target, k);
      a.pivot.quaternion.copy(a.q);
    }
    this.pawMid(this.holdAnchor.position);
  }

  dispose() {
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
  }
}

function earPose(type, sx) {
  if (type === 'long') return { pos: [sx * 0.085, 0.31, -0.02], rot: [-0.12, 0, -sx * 0.14] };
  if (type === 'pointy') return { pos: [sx * 0.15, 0.3, 0.0], rot: [0, 0, -sx * 0.38] };
  if (type === 'floppy') return { pos: [sx * 0.23, 0.2, 0.0], rot: [0, 0, sx * 0.32] };
  if (type === 'fan') return { pos: [sx * 0.25, 0.12, -0.04], rot: [0, sx * 0.25, 0] };
  return { pos: [sx * 0.185, 0.3, -0.01], rot: [0, 0, -sx * 0.32] };
}

function buildEar(b, sp, sx) {
  if (sp.ears === 'long') {
    b.add(S(1), { pos: [0, 0.13, 0], scale: [0.058, 0.17, 0.04], color: sp.fur });
    b.add(S(1), { pos: [0, 0.125, 0.026], scale: [0.034, 0.13, 0.02], color: sp.earIn });
  } else if (sp.ears === 'pointy') {
    b.add(new THREE.ConeGeometry(0.085, 0.15, 16), { pos: [0, 0.05, 0], scale: [1, 1, 0.5], color: sp.fur });
    b.add(new THREE.ConeGeometry(0.052, 0.1, 16), { pos: [0, 0.035, 0.024], scale: [1, 1, 0.3], color: sp.earIn });
  } else if (sp.ears === 'floppy') {
    const c = sp.earColor || sp.fur;
    b.add(S(1), { pos: [0, -0.07, 0.01], rot: [0, 0, 0], scale: [0.058, 0.12, 0.035], color: c });
  } else if (sp.ears === 'fan') {
    // 큰 부채 귀: 납작한 원판 + 분홍 안쪽
    b.add(S(1, 28, 18), { pos: [sx * 0.07, 0, 0], scale: [0.14, 0.16, 0.025], color: sp.fur });
    b.add(S(1, 24, 16), { pos: [sx * 0.07, -0.005, 0.017], scale: [0.1, 0.12, 0.012], color: sp.earIn });
  } else {
    b.add(S(1), { pos: [0, 0, 0], scale: [0.088, 0.085, 0.055], color: sp.fur });
    b.add(S(1), { pos: [0, -0.006, 0.03], scale: [0.054, 0.052, 0.03], color: sp.earIn });
  }
}
