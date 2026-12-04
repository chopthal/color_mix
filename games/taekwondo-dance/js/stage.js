/**
 * 무대 장면: 정면 고정 카메라, 왼쪽 호야 · 오른쪽 '나', 발자국 매트, 반짝이.
 * 슬라이스용 임시 무대(공연·막·관객·무대 4곳은 본편).
 */
import * as THREE from '../vendor/three.module.min.js';
import { buildChibi } from './rig.js';

export const LAYOUT = {
  hoyaX: -1.05,
  meX: 1.05,
  stageTop: 0.0,
};

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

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

export class Stage {
  constructor(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x3a2b4a);
    scene.fog = new THREE.Fog(0x3a2b4a, 9, 20);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    this.lookAt = new THREE.Vector3(0, 0.78, 0);

    // 빛: 반구광(무대 위아래) + 그림자 내는 주광 + 양쪽 색 스포트 + 뒤 림라이트
    scene.add(new THREE.HemisphereLight(0xfff1dc, 0x5a3e5c, 1.1));
    const key = new THREE.DirectionalLight(0xfff2e0, 2.2);
    key.position.set(1.5, 5, 4.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -1;
    key.shadow.radius = 4;
    key.shadow.bias = -0.0008;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfd8ff, 1.4);
    rim.position.set(-2, 3, -4);
    scene.add(rim);
    this.spots = [];
    for (const [x, color] of [[LAYOUT.hoyaX, 0xffc27a], [LAYOUT.meX, 0xffe6f2]]) {
      const s = new THREE.SpotLight(color, 9, 9, 0.42, 0.6, 1.2);
      s.position.set(x * 1.3, 4.5, 2.5);
      s.target.position.set(x, 0, 0);
      scene.add(s, s.target);
      this.spots.push(s);
    }

    this._buildSet();

    this.hoya = buildChibi('hoya');
    this.hoya.root.position.set(LAYOUT.hoyaX, LAYOUT.stageTop, 0);
    this.hoya.root.rotation.y = 0.18;
    scene.add(this.hoya.root);

    this.me = buildChibi('me');
    this.me.root.position.set(LAYOUT.meX, LAYOUT.stageTop, 0.15);
    this.me.root.rotation.y = -0.18;
    this.me.root.visible = false;
    scene.add(this.me.root);

    this.ghost = buildChibi('ghost');
    this.ghost.root.position.copy(this.me.root.position);
    this.ghost.root.rotation.y = this.me.root.rotation.y;
    scene.add(this.ghost.root);

    this._buildMat();
    this._buildSparkles();
    this.resize();
  }

  _buildSet() {
    const floorTex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#c98f5a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? '#c28552' : '#cf9762';
        ctx.fillRect(0, (i * h) / 8, w, h / 8 - 3);
        ctx.fillStyle = 'rgba(80,40,20,0.25)';
        ctx.fillRect(0, ((i + 1) * h) / 8 - 3, w, 3);
      }
    });
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(2, 1);
    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.5, 0.3, 64, 1, false, -Math.PI / 2, Math.PI),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55 }),
    );
    stage.rotation.y = Math.PI;
    stage.scale.z = 0.62;
    stage.position.set(0, -0.15, -0.4);
    stage.receiveShadow = true;
    this.scene.add(stage);
    const back = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.3, 1.2), stage.material);
    back.position.set(0, -0.15, -1.0);
    back.receiveShadow = true;
    this.scene.add(back);

    // 막 (임시): 붉은 주름 기둥들
    const cloth = new THREE.MeshStandardMaterial({ color: 0xb43a4a, roughness: 0.8 });
    const fold = new THREE.CylinderGeometry(0.16, 0.16, 4.6, 12);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(fold, cloth);
      m.position.set(-3.6 + i * 0.29, 2.1, -1.55 + (i % 2) * 0.08);
      m.receiveShadow = true;
      this.scene.add(m);
    }
    const valance = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 0.3), new THREE.MeshStandardMaterial({ color: 0x8e2a3a, roughness: 0.8 }));
    valance.position.set(0, 3.6, -1.2);
    this.scene.add(valance);
  }

  _buildMat() {
    this.matTex = canvasTexture(512, 320, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#7fc6b4';
      const r = 60;
      ctx.beginPath();
      ctx.roundRect(8, 8, w - 16, h - 16, r);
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

    // "뒤로 콩콩" 화살표: 매트 뒤쪽을 가리키는 두 겹 꺾쇠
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
    // 바닥에서 카메라 쪽으로 세워 잘 보이게
    arrow.rotation.x = -Math.PI / 2 + 0.75;
    arrow.position.set(LAYOUT.meX, 0.25, 0.95);
    arrow.visible = false;
    this.scene.add(arrow);
    this.arrow = arrow;
  }

  _buildSparkles() {
    const N = 160;
    const geo = new THREE.BufferGeometry();
    this.sp = { pos: new Float32Array(N * 3), vel: new Float32Array(N * 3), life: new Float32Array(N), n: N, next: 0 };
    geo.setAttribute('position', new THREE.BufferAttribute(this.sp.pos, 3));
    const tex = canvasTexture(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,236,150,0.9)');
      g.addColorStop(1, 'rgba(255,200,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    });
    const mat = new THREE.PointsMaterial({ size: 0.13, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.sparkPoints = new THREE.Points(geo, mat);
    this.sparkPoints.frustumCulled = false;
    for (let i = 0; i < N; i++) this.sp.pos[i * 3 + 1] = -99;
    this.scene.add(this.sparkPoints);
  }

  /** 반짝이 터뜨리기 (size 0~1: 크게 성공하면 더 많이·크게) */
  burst(x, y, z, size = 0.5) {
    const count = Math.round(40 + size * 80);
    const sp = this.sp;
    for (let k = 0; k < count; k++) {
      const i = sp.next;
      sp.next = (sp.next + 1) % sp.n;
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI - Math.PI / 2;
      const speed = 1.2 + Math.random() * (1.2 + size * 1.6);
      sp.pos[i * 3] = x;
      sp.pos[i * 3 + 1] = y;
      sp.pos[i * 3 + 2] = z;
      sp.vel[i * 3] = Math.cos(a) * Math.cos(e) * speed;
      sp.vel[i * 3 + 1] = Math.abs(Math.sin(e)) * speed + 1.2;
      sp.vel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * speed * 0.5;
      sp.life[i] = 1.1 + Math.random() * 0.6;
    }
  }

  update(dt, tSec) {
    const sp = this.sp;
    for (let i = 0; i < sp.n; i++) {
      if (sp.life[i] <= 0) continue;
      sp.life[i] -= dt;
      sp.vel[i * 3 + 1] -= 3.2 * dt;
      sp.pos[i * 3] += sp.vel[i * 3] * dt;
      sp.pos[i * 3 + 1] += sp.vel[i * 3 + 1] * dt;
      sp.pos[i * 3 + 2] += sp.vel[i * 3 + 2] * dt;
      if (sp.life[i] <= 0) sp.pos[i * 3 + 1] = -99;
    }
    this.sparkPoints.geometry.attributes.position.needsUpdate = true;

    // 매트 반짝 (몸이 안 잡힐 때) · 뒤로 화살표 깜빡 (초당 1회 — 광과민 기준 3회 미만)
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
