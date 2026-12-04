/**
 * 무대 장면: 정면 고정 카메라, 왼쪽 호야 · 오른쪽 '나'(둘 다 3/4로 돌아서서 앞으로 뻗는 동작이 보이게),
 * 발자국 매트, 앞 막(열고 닫기), 무대 조명(스포트·림·색 번쩍), 관객 동물, 동작별 효과, 꽃가루.
 * 무대 4곳의 모양은 sets.js. 품질 단계(config.js QUALITY)로 그림자·관객 수·장식·입자 수를 줄인다.
 * 광과민(기획서 §9): 번쩍임은 flash() 하나로만 내고, 0.4초에 한 번까지(초당 2.5회 < 3회).
 */
import * as THREE from '../vendor/three.module.min.js';
import { buildChibi, tipWorld } from './rig.js';
import { THEMES, canvasTexture, buildAnimal } from './sets.js';
import { QUALITY } from './config.js';

export const LAYOUT = {
  hoyaX: -1.05,
  meX: 1.05,
  meZ: 0.15,
  stageTop: 0.0,
  /**
   * 3/4로 돌아선 각(라디안): 정면 카메라에서 지르기·앞차기가 옆으로 보이게. 둘 다 화면 오른쪽으로 돈다 —
   * 오른손잡이 아이의 오른팔(거울 → 캐릭터 왼팔)이 몸 뒤쪽에서 바깥으로 뻗어 가슴에 가리지 않는다
   */
  facing: 0.6,
};

/** 번쩍임 최소 간격 (초당 3회 미만) */
export const FLASH_MIN_GAP_MS = 400;

function footprint(ctx, x, y, s, flip) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -s : s, s);
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(-14 + i * 7.5, -44 + Math.abs(i - 1.5) * 3, 5.5 - i * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const softDot = () =>
  canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });

const petalTex = () =>
  canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(32, 32, 26, 15, 0.6, 0, Math.PI * 2);
    ctx.fill();
  });

/** 입자 묶음: 색·속도·수명·중력·흔들림. 한 번의 draw call */
class Particles {
  constructor(scene, n, { size, map, additive }) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.sway = new Float32Array(n);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -99;
    scene.add(this.points);
    this.scale = 1;
    this.active = 0;
  }
  emit(x, y, z, vx, vy, vz, life, color, grav = 3.2, sway = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.col.set([color.r, color.g, color.b], i * 3);
    this.life[i] = life;
    this.grav[i] = grav;
    this.sway[i] = sway;
    this.active = 1.5;
  }
  /** 품질 단계에 맞춘 개수 */
  count(k) {
    return Math.max(1, Math.round(k * this.scale));
  }
  update(dt, t) {
    if (this.active <= 0) return;
    this.active -= dt;
    let alive = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      alive = true;
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      if (this.sway[i]) this.vel[j] += Math.sin(t * 3 + i) * this.sway[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.life[i] <= 0) this.pos[j + 1] = -99;
    }
    if (alive) this.active = Math.max(this.active, 0.1);
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

const _v = new THREE.Vector3();
const _c = new THREE.Color();

export class Stage {
  constructor(canvas, qualityName = 'high') {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x3a2b4a);
    scene.fog = new THREE.Fog(0x3a2b4a, 9, 20);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    this.lookAt = new THREE.Vector3(0, 0.78, 0);

    // 빛: 반구광 + 그림자 내는 주광 + 뒤 림라이트 + 캐릭터 스포트 둘 + 가운데 색 스포트(번쩍)
    this.hemi = new THREE.HemisphereLight(0xfff1dc, 0x5a3e5c, 1.1);
    scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xfff2e0, 2.0);
    key.position.set(1.5, 5, 4.5);
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -1;
    key.shadow.radius = 4;
    key.shadow.bias = -0.0008;
    scene.add(key);
    this.key = key;
    // 림라이트: 뒤에서 캐릭터 윤곽을 밝힌다
    const rim = new THREE.DirectionalLight(0xbfd8ff, 1.8);
    rim.position.set(-1.5, 3, -4);
    scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffd8c0, 1.2);
    rim2.position.set(2, 2.5, -4);
    scene.add(rim2);
    this.rims = [rim, rim2];
    this.spots = [];
    for (const [x, z] of [[LAYOUT.hoyaX, 0], [LAYOUT.meX, LAYOUT.meZ]]) {
      const s = new THREE.SpotLight(0xffffff, 9, 9, 0.42, 0.6, 1.2);
      s.position.set(x * 1.3, 4.5, 2.5);
      s.target.position.set(x, 0, z);
      scene.add(s, s.target);
      this.spots.push(s);
    }
    this.colorSpot = new THREE.SpotLight(0xffffff, 0, 10, 0.75, 0.5, 1.0);
    this.colorSpot.position.set(0, 5, 1.5);
    this.colorSpot.target.position.set(0, 0, 0);
    scene.add(this.colorSpot, this.colorSpot.target);

    this.anims = [];
    this.flashT = 0;
    this.flashMax = 0;
    this.lastFlash = -Infinity;
    this.flashCount = 0;
    this.showLights = 0;
    this.showLightsTarget = 0;
    this.beatPulse = 0;

    this._buildStageFloor();
    this._buildCurtains();

    this.hoya = buildChibi('hoya');
    this.hoya.root.position.set(LAYOUT.hoyaX, LAYOUT.stageTop, 0);
    scene.add(this.hoya.root);

    this.me = buildChibi('me');
    this.me.root.position.set(LAYOUT.meX, LAYOUT.stageTop, LAYOUT.meZ);
    this.me.root.visible = false;
    scene.add(this.me.root);

    this.ghost = buildChibi('ghost');
    this.ghost.root.position.copy(this.me.root.position);
    scene.add(this.ghost.root);

    this.facing = { hoya: LAYOUT.facing, me: LAYOUT.facing };
    this.facingTarget = { ...this.facing };
    this._applyFacing();

    this._buildMat();
    this._buildFx();

    this.themeId = null;
    this.audience = [];
    this.setQuality(qualityName);
    this.setTheme('dojang');
    this.resize();
  }

  /* ---------- 고정 무대 ---------- */

  _buildStageFloor() {
    this.floorMat = new THREE.MeshStandardMaterial({ roughness: 0.55 });
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.5, 0.3, 64, 1, false, -Math.PI / 2, Math.PI), this.floorMat);
    stage.rotation.y = Math.PI;
    stage.scale.z = 0.62;
    stage.position.set(0, -0.15, -0.4);
    stage.receiveShadow = true;
    this.scene.add(stage);
    const back = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.3, 1.6), this.floorMat);
    back.position.set(0, -0.15, -1.2);
    back.receiveShadow = true;
    this.scene.add(back);
    // 관객 자리 (양쪽 뒤 계단)
    const riserMat = new THREE.MeshStandardMaterial({ color: 0x7a4a5a, roughness: 0.8 });
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 0.5), riserMat);
      r.position.set(sx * 2.25, 0.11, -1.05);
      r.receiveShadow = true;
      this.scene.add(r);
    }
    this.backdropMat = new THREE.MeshBasicMaterial({ fog: false });
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(10, 5.2), this.backdropMat);
    backdrop.position.set(0, 1.9, -1.9);
    this.scene.add(backdrop);
  }

  _buildCurtains() {
    // 앞 막 두 장: 주름진 판. open 0 = 닫힘(가운데에서 만남), 1 = 열림(양옆)
    const tex = canvasTexture(256, 64, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? '#8e2436' : '#c4404f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide });
    this.curtains = [];
    for (const sx of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(2.5, 3.4, 40, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.06 * Math.sin(p.getX(i) * 13));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.position.set(sx * 1.25, 1.5, 1.15);
      this.scene.add(m);
      this.curtains.push({ mesh: m, sx });
    }
    const val = new THREE.Mesh(
      new THREE.BoxGeometry(7, 0.5, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x7e1f30, roughness: 0.8, emissive: 0x200408 }),
    );
    val.position.set(0, 2.45, 1.2);
    this.scene.add(val);
    // 막 가장자리 금색 술
    const trim = new THREE.Mesh(new THREE.BoxGeometry(7, 0.05, 0.22), new THREE.MeshStandardMaterial({ color: 0xffcf5a, roughness: 0.4, emissive: 0x4a3000 }));
    trim.position.set(0, 2.2, 1.21);
    this.scene.add(trim);
    this.curtainOpen = 1;
    this.curtainTarget = 1;
    this.curtainSpeed = 1;
    this._applyCurtain();
  }

  _applyCurtain() {
    // 닫힘: 안쪽 끝이 x=0 / 열림: 안쪽 끝이 x=±1.75 (화면 가장자리에 살짝 걸쳐 액자처럼)
    const inner = 1.75 * this.curtainOpen;
    for (const c of this.curtains) {
      c.mesh.position.x = c.sx * (inner + 1.25);
      c.mesh.scale.x = 1 - 0.15 * this.curtainOpen;
    }
  }

  /** 막 열기·닫기 (초) */
  curtain(open, seconds = 1.4) {
    this.curtainTarget = open ? 1 : 0;
    this.curtainSpeed = 1 / Math.max(0.1, seconds);
  }

  _buildMat() {
    this.matTex = canvasTexture(512, 320, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#7fc6b4';
      ctx.beginPath();
      ctx.roundRect(8, 8, w - 16, h - 16, 60);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#fff6e6';
      ctx.stroke();
      ctx.fillStyle = '#fff6e6';
      footprint(ctx, w * 0.38, h * 0.55, 1.5, false);
      footprint(ctx, w * 0.62, h * 0.55, 1.5, true);
    });
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.72),
      new THREE.MeshStandardMaterial({ map: this.matTex, transparent: true, roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0, emissiveMap: this.matTex }),
    );
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(LAYOUT.meX, 0.006, 0.35);
    mat.receiveShadow = true;
    this.scene.add(mat);
    this.mat = mat;

    const arrowTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = '#ffe27a';
      ctx.lineWidth = 30;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const y of [70, 150]) {
        ctx.beginPath();
        ctx.moveTo(50, y + 50);
        ctx.lineTo(128, y - 20);
        ctx.lineTo(206, y + 50);
        ctx.stroke();
      }
    });
    const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, depthWrite: false }));
    arrow.rotation.x = -Math.PI / 2 + 0.75;
    arrow.position.set(LAYOUT.meX, 0.25, 0.95);
    arrow.visible = false;
    this.scene.add(arrow);
    this.arrow = arrow;
  }

  /* ---------- 효과 ---------- */

  _buildFx() {
    const dot = softDot();
    this.sparks = new Particles(this.scene, 320, { size: 0.13, map: dot, additive: true });
    this.confetti = new Particles(this.scene, 360, { size: 0.09, map: petalTex(), additive: false });
    // 별 (지르기): 주먹 끝에 커지는 별
    const starTex = canvasTexture(128, 128, (ctx) => {
      ctx.fillStyle = '#ffe066';
      ctx.strokeStyle = '#fff8d0';
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 22 : 56;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        ctx.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
    const shieldTex = canvasTexture(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
      g.addColorStop(0, 'rgba(200,240,255,0.15)');
      g.addColorStop(0.75, 'rgba(140,220,255,0.75)');
      g.addColorStop(1, 'rgba(140,220,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(64, 6);
      ctx.lineTo(116, 26);
      ctx.quadraticCurveTo(112, 92, 64, 122);
      ctx.quadraticCurveTo(16, 92, 12, 26);
      ctx.closePath();
      ctx.fill();
    });
    const rainbowTex = canvasTexture(256, 128, (ctx) => {
      const cols = ['#ff6b6b', '#ffa94d', '#ffe066', '#8ce99a', '#74c0fc', '#9775fa'];
      ctx.lineWidth = 9;
      cols.forEach((c, i) => {
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.arc(128, 128, 110 - i * 9, Math.PI, Math.PI * 2);
        ctx.stroke();
      });
    });
    const sprite = (map) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      s.visible = false;
      this.scene.add(s);
      return s;
    };
    this.fxStar = sprite(starTex);
    this.fxShield = sprite(shieldTex);
    this.fxRainbow = sprite(rainbowTex);
    this.fxBeltStar = sprite(starTex);
    this.ripples = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.5, 40),
        new THREE.MeshBasicMaterial({ color: 0x8fe07a, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      );
      r.rotation.x = -Math.PI / 2;
      r.visible = false;
      this.scene.add(r);
      this.ripples.push(r);
    }
  }

  /** 반짝이 터뜨리기 (size 0~1: 크게 성공하면 더 많이·크게) */
  burst(x, y, z, size = 0.5, color = 0xffe27a) {
    const count = this.sparks.count(40 + size * 80);
    _c.setHex(color);
    const white = new THREE.Color(0xffffff);
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI - Math.PI / 2;
      const speed = 1.2 + Math.random() * (1.2 + size * 1.6);
      const col = k % 3 ? _c : white;
      this.sparks.emit(x, y, z, Math.cos(a) * Math.cos(e) * speed, Math.abs(Math.sin(e)) * speed + 1.2, Math.sin(a) * Math.cos(e) * speed * 0.5, 1.1 + Math.random() * 0.6, col);
    }
  }

  _anim(dur, fn, done) {
    this.anims.push({ t: 0, dur, fn, done });
  }

  _spriteFx(sprite, pos, from, to, dur, rise = 0) {
    sprite.visible = true;
    sprite.position.copy(pos);
    const y0 = pos.y;
    sprite.material.opacity = 1;
    this._anim(dur, (k) => {
      const s = from + (to - from) * Math.min(1, k * 2.2);
      sprite.scale.set(s, s, s);
      sprite.position.y = y0 + rise * k;
      sprite.material.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    }, () => (sprite.visible = false));
  }

  /**
   * 동작 효과 (기획서 §3-2 무대 효과). rig 의 동작 부위에서 나온다. size 0~1, loud = 기합 소리
   */
  effect(fx, rig, size = 0.6, color = 0xffe27a) {
    const root = rig.root.position;
    const big = 0.7 + size * 0.6;
    if (fx === 'petals') {
      this.petals(root.x, 1.9, root.z, 40 + size * 40);
    } else if (fx === 'star') {
      const a = tipWorld(rig, 'armL', new THREE.Vector3());
      const b = tipWorld(rig, 'armR', new THREE.Vector3());
      const tip = a.distanceTo(root) > b.distanceTo(root) ? a : b;
      // 별은 주먹 바로 위에서 솟는다 (주먹·팔을 가리지 않게)
      tip.y += 0.18;
      this._spriteFx(this.fxStar, tip, 0.08, 0.32 * big, 1.1, 0.3);
      this.burst(tip.x, tip.y, tip.z, size * 0.6, color);
    } else if (fx === 'shield') {
      const a = tipWorld(rig, 'armL', new THREE.Vector3());
      const b = tipWorld(rig, 'armR', new THREE.Vector3());
      const tip = a.y > b.y ? a : b;
      tip.y += 0.12;
      this._spriteFx(this.fxShield, tip, 0.2, 0.75 * big, 1.2);
    } else if (fx === 'drops') {
      const a = tipWorld(rig, 'legL', new THREE.Vector3());
      const b = tipWorld(rig, 'legR', new THREE.Vector3());
      const tip = a.y > b.y ? a : b;
      const blue = new THREE.Color(0x6fd3ff);
      for (let k = 0; k < this.sparks.count(30 + size * 40); k++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = 0.6 + Math.random() * 1.4;
        this.sparks.emit(tip.x, tip.y, tip.z, Math.cos(ang) * sp, 1.2 + Math.random() * 1.8, Math.sin(ang) * sp * 0.5, 0.9 + Math.random() * 0.4, blue, 6);
      }
    } else if (fx === 'ripple') {
      this.ripples.forEach((r, i) => {
        r.position.set(root.x, 0.012, root.z);
        setTimeout(() => {
          r.visible = true;
          this._anim(1.1, (k) => {
            const s = 0.6 + k * (1.8 + size);
            r.scale.set(s, s, s);
            r.material.opacity = 0.85 * (1 - k);
          }, () => (r.visible = false));
        }, i * 220);
      });
    } else if (fx === 'flash') {
      const a = tipWorld(rig, 'armL', new THREE.Vector3());
      const b = tipWorld(rig, 'armR', new THREE.Vector3());
      this.burst(a.x, a.y, a.z, size * 0.7, color);
      this.burst(b.x, b.y, b.z, size * 0.7, color);
      this.flash(0xfff6d0, 0.6 + size * 0.6);
    } else if (fx === 'rainbow') {
      const a = tipWorld(rig, 'legL', new THREE.Vector3());
      const b = tipWorld(rig, 'legR', new THREE.Vector3());
      const tip = a.y > b.y ? a : b;
      tip.y += 0.15;
      this._spriteFx(this.fxRainbow, tip, 0.3, 1.1 * big, 1.4, 0.2);
    } else if (fx === 'whirl') {
      const n = this.sparks.count(50 + size * 50);
      _c.setHex(color);
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 6;
        const r = 0.45;
        const x = root.x + Math.cos(ang) * r;
        const z = root.z + Math.sin(ang) * r;
        this.sparks.emit(x, 0.15 + (k / n) * 1.2, z, -Math.sin(ang) * 1.6, 0.8, Math.cos(ang) * 1.0, 0.9 + Math.random() * 0.4, k % 2 ? _c : new THREE.Color(0xffffff), 0.6);
      }
    }
  }

  petals(x, y, z, n = 60) {
    const cols = [0xffb3cf, 0xffc9dc, 0xffe0ec, 0xff9cc0].map((c) => new THREE.Color(c));
    for (let k = 0; k < this.confetti.count(n); k++) {
      this.confetti.emit(x + (Math.random() - 0.5) * 1.4, y + Math.random() * 0.5, z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, -0.2 - Math.random() * 0.3, 0, 2.6 + Math.random() * 1.2, cols[k % cols.length], 0.15, 1.2);
    }
  }

  /** 꽃가루 (공연 끝) */
  confettiShower(n = 220) {
    const cols = [0xff6b6b, 0xffd34d, 0x74c0fc, 0x8ce99a, 0xff9cc0, 0xc9a0ff].map((c) => new THREE.Color(c));
    for (let k = 0; k < this.confetti.count(n); k++) {
      this.confetti.emit((Math.random() - 0.5) * 5, 2.4 + Math.random() * 0.6, (Math.random() - 0.3) * 1.6, (Math.random() - 0.5) * 0.6, -0.3 - Math.random() * 0.5, 0, 3 + Math.random() * 1.5, cols[k % cols.length], 0.2, 1.5);
    }
  }

  /**
   * 무대 번쩍 (색 스포트 + 반구광). 광과민: FLASH_MIN_GAP_MS 안의 두 번째 요청은 무시한다.
   * 반환: 실제로 번쩍였는지
   */
  flash(color, strength = 1) {
    const now = performance.now();
    if (now - this.lastFlash < FLASH_MIN_GAP_MS) return false;
    this.lastFlash = now;
    this.flashCount++;
    this.colorSpot.color.setHex(color);
    this.flashT = 0.45;
    this.flashMax = Math.min(1.4, strength);
    return true;
  }

  /** 별이 호야에게서 '나'의 띠로 날아간다 (초) */
  starToBelt(seconds = 1.4) {
    const from = this.hoya.root.position.clone().add(new THREE.Vector3(0.2, 1.2, 0.2));
    const to = new THREE.Vector3();
    this.me.torso.getWorldPosition(to);
    to.y += 0.04;
    to.z += 0.25;
    const s = this.fxBeltStar;
    s.visible = true;
    s.material.opacity = 1;
    this._anim(seconds, (k) => {
      const e = k * k * (3 - 2 * k);
      s.position.lerpVectors(from, to, e);
      s.position.y += Math.sin(e * Math.PI) * 0.8;
      const sc = 0.35 - 0.22 * e;
      s.scale.set(sc, sc, sc);
    }, () => {
      s.visible = false;
      this.burst(to.x, to.y, to.z, 0.5, 0xffd34d);
    });
  }

  /* ---------- 무대 테마 · 관객 ---------- */

  setTheme(id) {
    const th = THEMES[id] || THEMES.dojang;
    this.themeId = THEMES[id] ? id : 'dojang';
    this.theme = th;
    if (this.themeGroup) {
      this.scene.remove(this.themeGroup);
      this.themeGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
    }
    const g = new THREE.Group();
    this.themeGroup = g;
    this.scene.add(g);
    this.scene.background.setHex(th.bg);
    this.scene.fog.color.setHex(th.bg);
    this.hemi.color.setHex(th.sky);
    this.hemi.groundColor.setHex(th.ground);
    this.spots.forEach((s, i) => s.color.setHex(th.spots[i]));
    this.renderer.toneMappingExposure = th.exposure;
    if (this.floorMat.map) this.floorMat.map.dispose();
    const ft = canvasTexture(512, 512, th.floor);
    ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
    ft.repeat.set(2, 1);
    this.floorMat.map = ft;
    this.floorMat.needsUpdate = true;
    if (this.backdropMat.map) this.backdropMat.map.dispose();
    this.backdropMat.map = canvasTexture(1024, 512, th.backdrop);
    this.backdropMat.needsUpdate = true;
    th.decor(g, this.q.decor);
    this.waveTex = null;
    if (th.waves) {
      const sea = canvasTexture(256, 64, (ctx, w, h) => {
        ctx.fillStyle = '#3fa5d0';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 4;
        for (let r = 0; r < 3; r++) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 8) ctx.lineTo(x, 12 + r * 20 + Math.sin((x / w) * Math.PI * 4) * 5);
          ctx.stroke();
        }
      });
      sea.wrapS = sea.wrapT = THREE.RepeatWrapping;
      sea.repeat.set(4, 1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.2), new THREE.MeshBasicMaterial({ map: sea }));
      m.rotation.x = -Math.PI / 2.6;
      m.position.set(0, 0.25, -1.75);
      g.add(m);
      this.waveTex = sea;
    }
    this._buildAudience();
  }

  _buildAudience() {
    for (const a of this.audience) this.scene.remove(a);
    this.audience = [];
    const th = this.theme;
    // 자리: 양쪽 [앞줄 3, 뒷줄 2]. 0번 = 아기 동물(가장 안쪽 앞자리)
    const seats = [];
    for (const sx of [1, -1]) {
      seats.push([sx * 1.85, 0, -0.45], [sx * 2.2, 0, -0.62], [sx * 2.55, 0, -0.45], [sx * 2.05, 0.22, -1.05], [sx * 2.45, 0.22, -1.05]);
    }
    const order = [0, 5, 1, 6, 2, 7, 3, 8, 4, 9];
    for (let i = 0; i < order.length; i++) {
      const [x, y, z] = seats[order[i]];
      const [kind, color] = th.animals[i % th.animals.length];
      const a = buildAnimal(kind, color, th.sticks[i % th.sticks.length]);
      a.position.set(x, y, z);
      a.lookAt(x * 0.2, y, 1.5);
      if (i === 0) a.scale.setScalar(0.72);
      a.userData.home = a.position.clone();
      a.userData.homeRot = a.rotation.y;
      a.userData.phase = i * 0.7;
      a.userData.jump = 0;
      a.userData.cheer = 0;
      this.scene.add(a);
      this.audience.push(a);
    }
    this._applyAudienceCount();
  }

  _applyAudienceCount() {
    const n = this.q.audience;
    this.audience.forEach((a, i) => (a.visible = i < n));
  }

  /** 관객 응원 (맞았을 때): 응원봉이 그 동작 색으로 */
  cheer(color) {
    for (const a of this.audience) {
      a.userData.cheer = 1;
      a.userData.tipMat.emissive.setHex(color);
      a.userData.tipMat.color.setHex(color);
    }
  }

  /** 관객 파도타기 (발견: 공연 중 만세 기합) */
  audienceWave() {
    this.audience.forEach((a) => {
      const delay = (a.position.x + 3) * 0.12;
      setTimeout(() => (a.userData.jump = 1), delay * 1000);
    });
  }

  clap(on) {
    this.clapping = on;
  }

  /** 아기 동물이 무대에 올라와 같이 춤 (발견). on=false 면 자리로 */
  babyJoin(on) {
    const a = this.audience[0];
    if (!a) return;
    const from = a.position.clone();
    const to = on ? new THREE.Vector3(0, 0, 0.55) : a.userData.home.clone();
    a.userData.moving = true;
    a.userData.dancing = false;
    this._anim(1.0, (k) => {
      a.position.lerpVectors(from, to, k);
      a.position.y += Math.sin(k * Math.PI) * 0.5;
      a.rotation.y = on ? 0 : a.userData.homeRot;
    }, () => {
      a.userData.moving = false;
      a.userData.dancing = on;
    });
  }

  /** 박자마다 (공연 중): 관객이 고개를 까딱, 조명이 살짝 숨쉼 */
  beat() {
    this.beatPulse = 1;
    for (const a of this.audience) a.userData.bob = 1;
  }

  /** 공연 조명: 1 = 객석 어둡게·스포트 밝게 */
  showMode(on) {
    this.showLightsTarget = on ? 1 : 0;
  }

  /** 캐릭터 방향: 'show' = 3/4로 앞, 'face' = 서로 마주 봄 */
  setFacing(mode) {
    if (mode === 'face') this.facingTarget = { hoya: Math.PI / 2 * 0.92, me: -Math.PI / 2 * 0.92 };
    else this.facingTarget = { hoya: LAYOUT.facing, me: LAYOUT.facing };
  }

  _applyFacing() {
    this.hoya.root.rotation.y = this.facing.hoya;
    this.me.root.rotation.y = this.facing.me;
    this.ghost.root.rotation.y = this.facing.me;
  }

  /* ---------- 품질 ---------- */

  setQuality(name) {
    const q = QUALITY[name] || QUALITY.high;
    this.qualityName = QUALITY[name] ? name : 'high';
    this.q = q;
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    const shadowChanged = r.shadowMap.enabled !== q.shadows;
    r.shadowMap.enabled = q.shadows;
    this.key.castShadow = q.shadows;
    if (this.key.shadow.mapSize.x !== q.shadowMap) {
      this.key.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      if (this.key.shadow.map) {
        this.key.shadow.map.dispose();
        this.key.shadow.map = null;
      }
    }
    if (shadowChanged) {
      this.scene.traverse((o) => {
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true));
      });
    }
    this.colorSpot.visible = q.spots >= 3;
    this.sparks.scale = q.particles;
    this.confetti.scale = q.particles;
    if (this.themeId) {
      this.setTheme(this.themeId);
    }
    this.resize();
  }

  /* ---------- 프레임 ---------- */

  update(dt, tSec) {
    this.sparks.update(dt, tSec);
    this.confetti.update(dt, tSec);
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k);
      if (k >= 1) {
        this.anims.splice(i, 1);
        if (a.done) a.done();
      }
    }

    // 막
    if (this.curtainOpen !== this.curtainTarget) {
      const d = this.curtainTarget - this.curtainOpen;
      const step = this.curtainSpeed * dt;
      this.curtainOpen = Math.abs(d) <= step ? this.curtainTarget : this.curtainOpen + Math.sign(d) * step;
      this._applyCurtain();
    }

    // 방향
    const kf = 1 - Math.exp(-dt * 4);
    this.facing.hoya += (this.facingTarget.hoya - this.facing.hoya) * kf;
    this.facing.me += (this.facingTarget.me - this.facing.me) * kf;
    this._applyFacing();

    // 조명: 공연 모드 · 박자 숨쉼(진폭 8% — 번쩍임 아님) · 번쩍
    this.showLights += (this.showLightsTarget - this.showLights) * (1 - Math.exp(-dt * 2));
    this.beatPulse = Math.max(0, this.beatPulse - dt * 3);
    const sl = this.showLights;
    this.hemi.intensity = 1.1 - 0.45 * sl;
    this.key.intensity = 2.0 - 0.6 * sl;
    const spotI = 9 + 7 * sl;
    for (const s of this.spots) s.intensity = spotI * (1 + 0.08 * this.beatPulse * sl);
    if (this.flashT > 0) {
      this.flashT = Math.max(0, this.flashT - dt);
      const f = this.flashT / 0.45;
      this.colorSpot.intensity = 60 * this.flashMax * f;
      this.hemi.intensity += 0.5 * this.flashMax * f;
    } else this.colorSpot.intensity = 0;

    // 관객
    for (const a of this.audience) {
      if (!a.visible) continue;
      const u = a.userData;
      u.bob = Math.max(0, (u.bob || 0) - dt * 4);
      u.jump = Math.max(0, u.jump - dt * 1.6);
      u.cheer = Math.max(0, u.cheer - dt * 0.5);
      const jumpY = Math.sin(u.jump * Math.PI) * 0.25;
      if (u.moving) {
        /* babyJoin 이 움직이는 중 */
      } else if (u.dancing) {
        a.position.y = Math.abs(Math.sin(tSec * 5)) * 0.15;
        a.rotation.y = Math.sin(tSec * 3) * 0.6;
      } else a.position.y = u.home.y + jumpY;
      u.head.rotation.x = -0.15 * u.bob;
      u.head.rotation.z = Math.sin(tSec * 1.3 + u.phase) * 0.08;
      const wave = this.clapping ? Math.sin(tSec * 14 + u.phase) * 0.5 : Math.sin(tSec * 3 + u.phase) * (0.25 + u.cheer * 0.6);
      u.stick.rotation.z = -0.3 + wave;
      if (u.cheer <= 0) {
        u.tipMat.emissive.copy(u.baseColor);
        u.tipMat.color.copy(u.baseColor);
      }
      u.tipMat.emissiveIntensity = 0.7 + u.cheer * 1.5;
    }

    if (this.waveTex) this.waveTex.offset.x = (tSec * 0.03) % 1;
    if (this.theme && this.theme.twinkle) {
      for (const o of this.themeGroup.children) if (o.userData.twinkle != null) o.scale.setScalar(0.8 + 0.3 * Math.sin(tSec * 1.5 + o.userData.twinkle));
    }
    if (this.theme && this.theme.petals && Math.random() < dt * 3 * this.q.decor) {
      this.confetti.emit((Math.random() - 0.5) * 6, 2.6, -1 + Math.random() * 1.5, 0.1, -0.25, 0, 7, new THREE.Color(0xffc4da), 0.02, 0.6);
    }

    // 매트 반짝 (몸이 안 잡힐 때) · 뒤로 화살표 (초당 1회 — 광과민 기준 3회 미만)
    const pulse = 0.5 + 0.5 * Math.sin(tSec * Math.PI * 2);
    this.mat.material.emissiveIntensity = this.matGlow ? 0.15 + 0.35 * pulse : 0;
    if (this.arrow.visible) {
      this.arrow.material.opacity = 0.35 + 0.65 * pulse;
      this.arrow.position.z = 0.95 - 0.12 * pulse;
    }
    this.ghost.root.visible = this.showGhost;
    if (this.showGhost) this.ghost.root.position.y = 0.02 * Math.sin(tSec * 2);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // 가로(태블릿) 기준 거리. 세로·좁은 화면이면 두 캐릭터가 다 들어오게 뒤로
    const dist = aspect >= 1.2 ? 5.0 : 5.0 * (1.2 / aspect) * 0.95;
    this.camera.position.set(0, 1.25, dist);
    this.camera.lookAt(this.lookAt);
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
