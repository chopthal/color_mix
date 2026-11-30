/**
 * 뚝딱 버거 가게 — 본편 (한 판 = 손님 5명 · 6종 · 메뉴 단계 · 5번째 세트 · 발견 레이어 · 사진 벽 · 소프트 엔딩).
 * 1인칭 사장 시점: 카운터 안쪽에서 주문 창 너머 손님을 본다. 장면(주문 창 → 그릴 → 조립대 → 건네기 → 사진 벽)마다
 * 카메라가 부드럽게 이동하고, 화면비마다 그 장면의 터치 대상이 크게 보이도록 다시 맞춘다.
 *
 * 디버그: ?speed=2 (진행 배속) · ?seed=N (결정적 랜덤) · ?cust=cat,dog · ?baby=all · ?secret=all
 *        window.__burgerDebug.stats() / .targets() / .state() / .residue()
 */
import * as THREE from '../vendor/three.module.min.js';
import { DEBUG, LAYOUT, CAMERA, RENDER, PERF, TALL_ASPECT, CUSTOMERS, PHOTOS } from './config.js';
import { tileTexture, woodTexture, menuTexture, blobTexture, textureBytes, TEXTURES } from './textures.js';
import { createMaterials, U } from './materials.js';
import { buildEnvironment } from './env.js';
import { buildShop } from './models/shop.js';
import { buildStreet } from './models/street.js';
import { buildGrill } from './models/grill.js';
import { buildBoard, BOARD } from './models/board.js';
import { buildBins, placeBins, BIN } from './models/bins.js';
import { buildTray, buildShutter, buildGallery, TRAY } from './models/props.js';
import { Customer } from './models/customer.js';
import { buildFryer } from './models/fryer.js';
import { buildDrink, buildCupStack } from './models/drink.js';
import { Steam } from './fx/steam.js';
import { Sparkles } from './fx/sparkle.js';
import { OrderBubble } from './ui/bubble.js';
import { OrderCard, Hand, StartScreen, Ending } from './ui/dom.js';
import { solveShot, lerpPose, applyPose, cornersOf } from './camera.js';
import { Picker } from './input.js';
import { Tweens, ease } from './tween.js';
import { Game } from './game.js';

const T0 = performance.now();
const KK = window.KidsKit;

/* ---------- 렌더러 ---------- */

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PERF.pixelRatioMax));
renderer.toneMapping = RENDER.toneMapping === 'agx' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // 정적 요소만 그림자 맵(배치가 바뀔 때만 다시 굽기). 움직이는 것은 접촉 블롭
renderer.shadowMap.needsUpdate = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xfdebd2);
scene.fog = new THREE.Fog(0xf8e6cf, 16, 62);
const envRT = buildEnvironment(renderer, RENDER.envSize);
scene.environment = envRT.texture;
scene.environmentIntensity = RENDER.envIntensity;

const camera = new THREE.PerspectiveCamera(50, 1, CAMERA.near, CAMERA.far);
const photoCam = new THREE.PerspectiveCamera(50, 4 / 3, CAMERA.near, CAMERA.far);

/* ---------- 텍스처 · 재질 ---------- */

const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
const tex = {
  tile: tileTexture(aniso),
  wood: woodTexture(aniso),
  menu: menuTexture(),
  blob: blobTexture(),
};
const M = createMaterials(tex);

/* ---------- 장면 구성 ---------- */

const L = LAYOUT;
const camRef = new THREE.Vector3().fromArray(CAMERA.shots.overview.eye);

const shop = buildShop(M);
scene.add(shop.group);
const street = buildStreet(M);
scene.add(street.group);

const grill = buildGrill(M);
grill.group.position.set(L.grill.x, L.counterY, L.grill.z);
grill.group.rotation.y = Math.atan2(camRef.x - L.grill.x, camRef.z - L.grill.z);
scene.add(grill.group);

const board = buildBoard(M, { x: L.board.x, y: L.counterY, z: L.board.z, yaw: 0.06 });
scene.add(board.group);

const binSet = buildBins(M);
scene.add(binSet.group);

const tray = buildTray(M);
scene.add(tray.group);

const shutter = buildShutter();
scene.add(shutter.mesh);

const gallery = buildGallery(M);
scene.add(gallery.group);

const C = L.customer;
/** 손님은 지금 오는 손님만 만든다(퇴장 시 dispose) */
function makeCustomer(kind, { baby = false, crowd = false } = {}) {
  const c = new Customer(M, CUSTOMERS[kind], { ledgeY: L.ledgeTop - C.y, ledgeZ: -1.6 - C.z, kind });
  c.group.position.set(C.x, C.y, C.z);
  if (baby) c.group.scale.setScalar(0.6);
  if (crowd) c.group.scale.setScalar(0.92);
  c.group.visible = false;
  scene.add(c.group);
  return c;
}

const fryer = buildFryer(M);
fryer.group.position.set(L.fryer.x, L.counterY, L.fryer.z);
scene.add(fryer.group);
const drink = buildDrink(M);
drink.group.position.set(L.drink.x, L.counterY, L.drink.z);
scene.add(drink.group);
const cupStack = buildCupStack(M);
cupStack.group.position.set(L.cups.x, L.counterY, L.cups.z);
scene.add(cupStack.group);

const bubble = new OrderBubble({ width: L.bubble.w });
scene.add(bubble.mesh);

const steam = new Steam({ opacity: 0 });
steam.points.position.copy(grill.steamOrigin);
grill.group.add(steam.points);

const sparkles = new Sparkles();
scene.add(sparkles.points);

/* ---------- 접촉 그림자 (블롭) ---------- */

const blobQuad = new THREE.PlaneGeometry(1, 1);
blobQuad.rotateX(-Math.PI / 2);
function blob(parent, sx, sz, y = 0.0015, x = 0, z = 0) {
  const me = new THREE.Mesh(blobQuad, M.blob);
  me.scale.set(sx, 1, sz);
  me.position.set(x, y, z);
  me.renderOrder = 2;
  parent.add(me);
  return me;
}
blob(grill.group, 0.78, 0.6);
blob(board.group, 0.58, 0.46);
for (const k in binSet.bins) blob(binSet.bins[k].group, BIN.w * 1.25, BIN.d * 1.3);
for (const k in binSet.bottles) binSet.bottles[k].blob = blob(binSet.bottles[k].group, 0.13, 0.13);
blob(tray.group, TRAY.w * 1.15, TRAY.d * 1.2);
blob(fryer.group, 0.5, 0.44);
blob(drink.group, 0.4, 0.36);
blob(cupStack.group, 0.16, 0.16);

/* ---------- 조명 ---------- */

const sun = new THREE.DirectionalLight(0xffdcb0, 3.4);
const sunTarget = new THREE.Vector3(0.15, 0.95, -0.9);
sun.position.copy(sunTarget).add(new THREE.Vector3(-0.4, 1.25, -1).normalize().multiplyScalar(9));
sun.target.position.copy(sunTarget);
sun.castShadow = true;
sun.shadow.mapSize.set(PERF.shadowMapSize, PERF.shadowMapSize);
const sc = sun.shadow.camera;
sc.left = -2.6;
sc.right = 2.6;
sc.top = 2.2;
sc.bottom = -2.2;
sc.near = 3;
sc.far = 16;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.012;
scene.add(sun, sun.target);

const fill = new THREE.DirectionalLight(0xfff0dc, 0.85);
fill.position.set(0.8, 3.2, 3.2);
fill.target.position.set(0, 0.9, -0.8);
scene.add(fill, fill.target);

scene.add(new THREE.HemisphereLight(0xfff4e6, 0xe6c9a6, 0.45));

for (const p of shop.lamps) {
  const l = new THREE.SpotLight(0xffd6a0, 2.4, 3.4, 1.05, 0.9, 2);
  l.position.copy(p);
  l.target.position.set(p.x * 0.6, L.counterY, p.z - 0.45);
  scene.add(l, l.target);
}

/* ---------- UI ---------- */

const card = new OrderCard();
const hand = new Hand();
const size = { w: 1, h: 1 };
const picker = new Picker(camera);
const tw = new Tweens();

/* ---------- 장면별 카메라 ---------- */

const W = L.window;
let tall = false;

function boxAt(x, y, z, hx, hy, hz) {
  return new THREE.Box3(new THREE.Vector3(x - hx, y, z - hz), new THREE.Vector3(x + hx, y + hy, z + hz));
}

function custWorldBox(local) {
  const b = local.clone();
  b.min.add(new THREE.Vector3(C.x, C.y, C.z));
  b.max.add(new THREE.Vector3(C.x, C.y, C.z));
  return b;
}

const ending = new Ending();
const LOOK = {
  window: () => [new THREE.Vector3(W.x0, W.y0, L.wallZ), new THREE.Vector3(W.x1, W.y1 + 0.08, L.wallZ)],
  windowMid: () => [new THREE.Vector3(W.x0, W.y0, L.wallZ), new THREE.Vector3(W.x0 + 1.15, W.y1 + 0.08, L.wallZ)],
  windowLeft: () => [new THREE.Vector3(W.x0 - 0.1, W.y0 - 0.06, L.wallZ), new THREE.Vector3(W.x0 + 0.3, W.y1 + 0.08, L.wallZ)],
  windowTop: () => [new THREE.Vector3(W.x0 + 0.5, W.y1 + 0.1, L.wallZ), new THREE.Vector3(W.x1 - 0.5, W.y1 + 0.1, L.wallZ)],
  sill: () => [new THREE.Vector3(W.x0 + 0.4, W.y0 - 0.02, L.wallZ + 0.05), new THREE.Vector3(W.x1 - 0.4, W.y0 - 0.02, L.wallZ + 0.05)],
  grill: () => cornersOf([grill.group]),
  grillTop: () => {
    const pts = cornersOf([grill.group]);
    pts.push(grill.group.localToWorld(grill.pattySpot.clone().add(new THREE.Vector3(0, 0.26, 0))));
    return pts;
  },
  grillTopOnly: () => cornersOf([boxAt(L.grill.x, L.counterY, L.grill.z, 0.3, 0.18, 0.22)]),
  binPatty: () => cornersOf([binSet.bins.patty.hitBox()]),
  bins: () => cornersOf(Object.values(binSet.bins).filter((b) => b.kind !== 'rainbow' || b.group.visible).map((b) => b.hitBox())),
  fryer: () => cornersOf([fryer.hitBox(new THREE.Box3()), fryer.saltBox(new THREE.Box3())]),
  bagSpot: () => cornersOf([boxAt(L.fryer.x + fryer.bagSpot.x, L.counterY, L.fryer.z + fryer.bagSpot.z, 0.07, 0.16, 0.06)]),
  drink: () => cornersOf([drink.hitBox(new THREE.Box3())]),
  cups: () => cornersOf([cupStack.hitBox(new THREE.Box3())]),
  bottles: () => cornersOf(Object.values(binSet.bottles).map((b) => boxAt(b.home.x, b.home.y, b.home.z, 0.06, b.height, 0.06))),
  board: () => cornersOf([boxAt(L.board.x, L.counterY, L.board.z, BOARD.w / 2, 0.04, BOARD.d / 2)]),
  stackZone: () => cornersOf([boxAt(L.board.x, L.counterY, L.board.z, BOARD.w / 2, 0.3, BOARD.d / 2)]),
  stackTight: () => cornersOf([boxAt(L.board.x, L.counterY, L.board.z, 0.2, 0.16 + Math.min(0.2, game.reservedH), 0.17)]),
  tray: () => cornersOf([boxAt(L.tray.x, L.counterY, L.tray.z, TRAY.w / 2, 0.24, TRAY.d / 2)]),
  serveSpot: () => cornersOf([boxAt(L.serve.x, L.ledgeTop, L.serve.z, TRAY.w / 2, 0.26, TRAY.d / 2)]),
  customerHead: () => cornersOf([custWorldBox(new THREE.Box3(new THREE.Vector3(-0.32, 0.72, -0.25), new THREE.Vector3(0.32, 1.34, 0.3)))]),
  customerUpper: () => cornersOf([custWorldBox(new THREE.Box3(new THREE.Vector3(-0.36, 0.5, -0.25), new THREE.Vector3(0.36, 1.32, 0.42)))]),
  bubble: () => {
    const b = bubble.base;
    const w = L.bubble.w * bubble.boost;
    const h = w * (470 / 512);
    return [b.clone(), new THREE.Vector3(b.x + w * 0.92, b.y + h, b.z)];
  },
  gallery: () => cornersOf([gallery.group]),
};

function shotPoints(shot) {
  const pts = [];
  const look = tall && shot.lookTall ? shot.lookTall : shot.look;
  for (const k of look) pts.push(...LOOK[k]());
  return pts;
}

function hudInsets() {
  if (tall) return { l: 0, r: 0, t: (12 + 64 + 10) / size.h, b: 0.02 };
  return { l: 0, r: 0, t: size.h < 500 ? 0.02 : 0.05, b: 0.02 };
}

/** 화면 아래 DOM 패널(가게 열기 버튼·엔딩 카드)이 가리는 만큼 아래 여백 */
function bottomPanelInset(el) {
  if (!el) return 0;
  const r = el.getBoundingClientRect();
  if (!r.height) return 0;
  return Math.min(0.6, (size.h - r.top + 10) / size.h);
}

function computePose(name) {
  const shot = CAMERA.shots[name];
  let ins;
  if (name === 'grill' || name === 'build' || name === 'sauce') ins = card.insets(size.w, size.h);
  else ins = hudInsets();
  // 시작·엔딩: 사진 벽이 위쪽 HUD(놀이터·소리 버튼)에 가리지 않게
  if (name === 'start' || name === 'ending') ins = { ...ins, t: Math.max(ins.t, (12 + 64 + 6) / size.h) };
  if (name === 'start') ins = { ...ins, b: Math.max(ins.b, bottomPanelInset(document.getElementById('openBtn'))) };
  if (name === 'ending' && ending.isOn()) ins = { ...ins, b: Math.max(ins.b, bottomPanelInset(ending.panel)) };
  return solveShot(shot, shotPoints(shot), size.w / size.h, ins);
}

const finalCam = new THREE.PerspectiveCamera(50, 1, CAMERA.near, CAMERA.far);
const clonePose = (p) => ({ eye: p.eye.clone(), pitch: p.pitch, tanV: p.tanV, shiftX: p.shiftX, shiftY: p.shiftY });

const cam = {
  name: 'overview',
  pose: null,
  from: null,
  to: null,
  t: 1,
  dur: 1,
  go(name, dur = CAMERA.ease) {
    this.name = name;
    const target = computePose(name);
    if (!this.pose || dur <= 0) {
      this.pose = clonePose(target);
      this.t = 1;
      return;
    }
    this.from = clonePose(this.pose);
    this.to = target;
    this.t = 0;
    this.dur = dur;
  },
  relayout() {
    const target = computePose(this.name);
    if (this.t < 1 && this.from) this.to = target;
    else this.pose = clonePose(target);
  },
  update(dt) {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.dur);
      lerpPose(this.from, this.to, ease.inOutCubic(this.t), this.pose);
    }
    applyPose(camera, this.pose, size.w / size.h);
  },
  /** 이동이 끝났을 때의 카메라 (전환 중 탭 피킹 보조) */
  finalCamera() {
    const pose = this.t < 1 ? this.to : this.pose;
    applyPose(finalCam, pose, size.w / size.h);
    return finalCam;
  },
  /** 카메라 이동이 끝났을 때의 화면 좌표 */
  projectAtTarget(v) {
    const pose = this.t < 1 ? this.to : this.pose;
    const tmp = camera.clone();
    applyPose(tmp, pose, size.w / size.h);
    const p = v.clone().project(tmp);
    return { x: (p.x * 0.5 + 0.5) * size.w, y: (-p.y * 0.5 + 0.5) * size.h };
  },
};

/* ---------- 배치(화면비) ---------- */

function layout() {
  tall = size.w / size.h < TALL_ASPECT;
  placeBins(binSet, tall ? L.bins.tall : L.bins.wide, tall ? L.bottles.tall : L.bottles.wide, L.counterY, camRef);
  const bp = tall ? L.bubble.tall : L.bubble.wide;
  bubble.place(bp.x, bp.y, bp.z);
  // 폰: 말풍선을 키워 글자가 16px 이상이 되게
  bubble.setBoost(Math.min(size.w, size.h) < 500 ? 1.32 : 1);
  bubble.setScreen(size.w, size.h);
  card.layout(size.w, size.h);
  scene.updateMatrixWorld(true);
  renderer.shadowMap.needsUpdate = true;
}

function resize() {
  size.w = window.innerWidth;
  size.h = window.innerHeight;
  renderer.setSize(size.w, size.h);
  picker.setSize(size.w, size.h);
  layout();
  if (cam.pose) cam.relayout();
}

/* ---------- 탭 대상 ---------- */

const game = new Game({
  scene,
  camera,
  tw,
  cam,
  picker,
  grill,
  board,
  bins: binSet.bins,
  bottles: binSet.bottles,
  tray,
  shutter,
  gallery,
  makeCustomer,
  fryer,
  drink,
  cupStack,
  ending,
  bubble,
  steam,
  sparkles,
  card,
  hand,
  M,
  size,
  speed: DEBUG.speed,
  store: KK ? KK.store('burger-shop') : { get: (k, d) => d, set: () => false },
  capture,
  startScreen: new StartScreen(() => game.open()),
});
ending.onAgain = () => game.again();
ending.onRest = () => game.rest();
const PLAYING = ['order', 'grill', 'build', 'fries', 'drink', 'serve', 'eat', 'photo', 'leave'];

const st = () => game.state;
// 재료통은 플레이 중 언제나 눌림(쓸 수 없는 때도 통통 + 소리로 '먹혔다' 피드백)
for (const k in binSet.bins) {
  const b = binSet.bins[k];
  picker.add('bin:' + k, (out) => b.hitBox(out), () => b.group.visible && PLAYING.includes(st()));
}
for (const k in binSet.bottles) {
  const bt = binSet.bottles[k];
  picker.add('bottle:' + k, (out) => bt.hitBox(out), () => st() === 'build');
}
const grillBox = new THREE.Box3();
picker.add(
  'grill',
  (out) => {
    // 석쇠 윗면 + 뒤집개 (패티·뒤집개 어느 쪽을 눌러도 됨)
    grillBox.setFromObject(grill.group, false);
    grillBox.max.y = L.counterY + 0.32;
    return out.copy(grillBox);
  },
  () => ['order', 'grill', 'build'].includes(st())
);
picker.add(
  'stack',
  (out) => {
    board.group.updateMatrixWorld(true);
    return out.copy(boxAt(L.board.x, L.counterY, L.board.z, 0.17, Math.max(0.1, game.reservedH + 0.08), 0.15));
  },
  () => st() === 'build' && game.stack.length > 0,
  1.5
);
picker.add('tray', (out) => out.copy(tray.hitLocal).applyMatrix4(tray.group.matrixWorld), () => st() === 'serve' && !!game.serveReady);
picker.add('fryer', (out) => fryer.hitBox(out), () => PLAYING.includes(st()), 0.5);
picker.add('salt', (out) => fryer.saltBox(out), () => st() === 'fries', 0);
picker.add('cups', (out) => cupStack.hitBox(out), () => PLAYING.includes(st()), 0.3);
picker.add('drinkBtn', (out) => drink.btnBox(out), () => PLAYING.includes(st()), 0.2);
picker.add(
  'customer',
  (out) => out.copy(custWorldBox(new THREE.Box3(new THREE.Vector3(-0.3, 0.72, -0.25), new THREE.Vector3(0.3, 1.3, 0.3)))),
  () => !!game.cust && game.cust.walking === 0 && ['order', 'grill', 'serve', 'eat', 'fries', 'drink'].includes(st()),
  1.5
);

/* ---------- 입력 ---------- */

const drags = new Map();
canvas.addEventListener('pointerdown', (e) => {
  if (!PLAYING.includes(game.state)) return;
  e.preventDefault();
  const kind = game.pointerDown(e.clientX, e.clientY);
  if (kind) {
    drags.set(e.pointerId, { kind, x0: e.clientX, y0: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* noop */
    }
  }
});
canvas.addEventListener('pointermove', (e) => {
  const d = drags.get(e.pointerId);
  if (!d) return;
  game.idle = 0;
  if (d.kind === 'bottle') {
    // 저fps에서도 선이 이어지게: 합쳐진 포인터 이벤트까지 모두 반영
    const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
    if (list && list.length > 1) for (const ce of list) game.moveBottle(ce.clientX, ce.clientY);
    else game.moveBottle(e.clientX, e.clientY);
  } else if (d.kind === 'salt' && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 36) {
    d.x0 = e.clientX;
    d.y0 = e.clientY;
    game.shakeSalt();
  } else if (d.kind === 'stack' && d.y0 - e.clientY > 45) {
    d.kind = 'done';
    game.undoTop();
  }
});
const up = (e) => {
  const d = drags.get(e.pointerId);
  if (!d) return;
  drags.delete(e.pointerId);
  if (d.kind === 'bottle') game.releaseBottle();
  if (d.kind === 'hold') game.releaseDrink();
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);

/* ---------- 사진 (실제 장면을 4:3으로 렌더 → 200px JPEG) ---------- */

const photoCanvas = document.createElement('canvas');
photoCanvas.width = PHOTOS.w;
photoCanvas.height = PHOTOS.h;
function capture() {
  try {
    const pr = renderer.getPixelRatio();
    const vw = Math.floor(Math.min(size.w, (size.h * 4) / 3));
    const vh = Math.floor((vw * 3) / 4);
    const cu = game.cust;
    cu.group.updateMatrixWorld(true);
    const hold = (game.burger || cu.holdAnchor).getWorldPosition(new THREE.Vector3());
    const pts = cornersOf([custWorldBox(new THREE.Box3(new THREE.Vector3(-0.34, 0.62, -0.2), new THREE.Vector3(0.34, 1.3, 0.3)))]);
    if (game.baby) pts.push(...cornersOf([game.baby.group]));
    pts.push(hold.clone().add(new THREE.Vector3(0.16, 0.12, 0)), hold.clone().add(new THREE.Vector3(-0.16, -0.12, 0)));
    const shot = { ...CAMERA.shots.eat, margin: 0.06, maxVFov: 40 };
    applyPose(photoCam, solveShot(shot, pts, 4 / 3), 4 / 3);
    const bv = bubble.mesh.visible;
    bubble.mesh.visible = false;
    renderer.setViewport(0, 0, vw, vh);
    renderer.render(scene, photoCam);
    const g = photoCanvas.getContext('2d');
    const H = renderer.domElement.height;
    g.drawImage(renderer.domElement, 0, H - vh * pr, vw * pr, vh * pr, 0, 0, PHOTOS.w, PHOTOS.h);
    renderer.setViewport(0, 0, size.w, size.h);
    bubble.mesh.visible = bv;
    renderer.render(scene, camera);
    return photoCanvas.toDataURL('image/jpeg', PHOTOS.quality);
  } catch (e) {
    renderer.setViewport(0, 0, size.w, size.h);
    return null;
  }
}

/* ---------- 루프 ---------- */

let frames = 0;
let firstFrameMs = 0;
let maxCalls = 0;
let last = performance.now();
let t = 0;

function frame(now) {
  // 힌트 타이머는 실제 시계(느린 기기에서도 8초·15초가 정확히), 연출은 프레임당 최대 50ms
  const wallDt = Math.min(1, Math.max(0, (now - last) / 1000));
  const realDt = Math.min(0.05, wallDt);
  last = now;
  const dt = realDt * DEBUG.speed;
  t += dt;
  const ti = DEBUG.shot ? DEBUG.t : t;
  U.time.value = ti;
  tw.update(dt);
  game.uiT = ti;
  game.update(dt, wallDt);
  cam.update(dt);
  fryer.update(ti);
  for (const k in binSet.bins) binSet.bins[k].update(ti, realDt);
  bubble.update(ti, dt, camera);
  steam.update(ti);
  sparkles.update(dt);
  const hpx = renderer.getDrawingBufferSize(_size).y;
  steam.setViewport(hpx, camera.projectionMatrix);
  sparkles.setViewport(hpx, camera.projectionMatrix);
  grill.light.intensity = 0.4 + 0.25 * game.sizzle + 0.06 * Math.sin(ti * 3.1) + 0.04 * Math.sin(ti * 7.3);
  renderer.render(scene, camera);
  if (frames > 2) maxCalls = Math.max(maxCalls, renderer.info.render.calls);
  frames++;
  if (frames === 1) firstFrameMs = performance.now() - T0;
  if (frames === 3) window.__burgerReady = true;
  requestAnimationFrame(frame);
}
const _size = new THREE.Vector2();

window.addEventListener('resize', resize);
resize();
game.boot();
game.loadGallery();
requestAnimationFrame(frame);

/* ---------- HUD ---------- */

const soundBtn = document.getElementById('soundBtn');
function setSoundIcon(m) {
  soundBtn.classList.toggle('is-muted', m);
  soundBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
}
if (KK) {
  setSoundIcon(KK.sound.isMuted());
  soundBtn.addEventListener('click', () => {
    const m = KK.sound.toggleMute();
    setSoundIcon(m);
    if (!m) KK.sound.play('pop');
  });
}
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ---------- 디버그 ---------- */

window.__burgerDebug = {
  renderer,
  scene,
  camera,
  game,
  state: () => game.state,
  /** 그릴·도마 잔여물 (매 손님 후 0이어야 함) */
  residue: () => ({ grill: game.patty ? 1 : 0, board: board.stack.children.reduce((n, c) => n + c.children.reduce((m, d) => m + d.children.length, 0), 0), stack: game.stack.length }),
  /** 메모리 누수 검사용: 손님(지금 손님·아기·엔딩 손님) 지오메트리를 뺀 나머지 수 — 회차를 거듭해도 늘지 않아야 함 */
  geoBase: () => {
    const cs = [game.cust, game.baby, ...game.crowd].filter(Boolean);
    return renderer.info.memory.geometries - cs.reduce((n, c) => n + c.geos.length, 0);
  },
  round: () => game.round && { list: game.round.list.map((x) => ({ ...x })), idx: game.round.idx, today: game.round.today.slice() },
  bubbleTextPx: () => bubble.textPx(camera, size.h),
  targets: () => picker.list(),
  pick: (x, y) => picker.pick(x, y),
  shot: () => cam.name,
  cam,
  camDone: () => cam.t >= 1,
  resetMax() {
    maxCalls = 0;
  },
  stats() {
    const info = renderer.info;
    const shadowBytes = PERF.shadowMapSize * PERF.shadowMapSize * 4;
    const envImg = envRT.texture.image;
    return {
      calls: info.render.calls,
      maxCalls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      authoredTextures: TEXTURES.length,
      authoredTextureMB: +(textureBytes() / 1048576).toFixed(2),
      envMB: +((envImg.width * envImg.height * 8) / 1048576).toFixed(2),
      shadowMapMB: +(shadowBytes / 1048576).toFixed(2),
      pixelRatio: renderer.getPixelRatio(),
      vfov: +camera.fov.toFixed(1),
      firstFrameMs: Math.round(firstFrameMs),
    };
  },
};
