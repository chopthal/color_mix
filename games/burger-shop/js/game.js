/**
 * 게임 진행 (상태 머신). 한 판 = 손님 5명:
 *   idle → opening → [손님마다: order → grill → build(소스 포함) → (5번째 세트: fries → drink) → serve → eat → photo → leave] → closing → end
 * 각 상태는 async 흐름 + 입력 핸들러. 손님 종·주문·좋아하는 것·먹는 버릇은 config(CUSTOMERS·ROUND) 기반.
 * 원칙: No Penalty(다른 재료 = 특별 버거) · 타이머 압박 없음 · 모든 터치 100ms 안에 소리 + 모션 · 애니 중 입력은 즉시 반응하거나 큐잉.
 * 정리 규칙: 장면이 바뀌면 그릴·도마를 반드시 비우고, 떠난 손님·다 먹은 음식의 지오메트리는 dispose.
 */
import * as THREE from '../vendor/three.module.min.js';
import { DEBUG, LAYOUT, TALL_ASPECT, CUSTOMERS, SPECIES, ROUND, TOPPINGS, TALL_PATTIES, SOURCE_OF, TIMING, LINES, PHOTOS } from './config.js';
import { ease } from './tween.js';
import { sfx, sizzleLevel, fryLevel, pourLevel, stopLoops, speak, lineDuration, unlockAudio } from './audio.js';
import { makeIngredient, disposeFood, STACK_H, RADIUS, DIM, isTop } from './models/food.js';
import { makeCup } from './models/drink.js';
import { SauceLine, makeDrips } from './fx/sauce.js';
import { rng } from './geo.js';
import { ripple, flash, polaroid } from './ui/dom.js';

const KK = window.KidsKit;
const MAX_LAYERS = 11;
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _ray = new THREE.Raycaster();
const _plane = new THREE.Plane();
const UP = new THREE.Vector3(0, 1, 0);
const PLAY = ['order', 'grill', 'build', 'fries', 'drink', 'serve', 'eat', 'photo', 'leave'];

function haptic(k) {
  if (KK) KK.haptic(k);
}

export class Game {
  constructor(ctx) {
    Object.assign(this, ctx);
    this.state = 'idle';
    this.run = 0;
    this.cust = null; // 지금 손님 (Customer)
    this.baby = null; // 아기 동반
    this.crowd = []; // 엔딩 손님들
    this.info = null; // 지금 손님 정보 { kind, order, set, baby, secret }
    this.sp = CUSTOMERS.bear;
    this.order = [];
    this.stack = []; // { kind, obj, landed }
    this.reservedH = 0;
    this.burger = null;
    this.patty = null; // 그릴 위 패티
    this.idle = 0; // 실제 초(배속 무관)
    this.lastTts = -99;
    this.hintStage = 0;
    this.drag = null;
    this.sauce = [];
    this.visits = this.store.get('visits', 0);
    this.photos = this.loadPhotos();
    this.flags = {};
    this.realT = 0;
    this.round = null;
    this.queuedBin = null;
    this.pendingTop = null;
    this.cup = null;
    this.set = null; // 세트 진행 { phase, ... }
    this.hold = false;
    this.tallSway = 0;
    this.served = 0; // 이번 판에 다 먹고 간 손님 수
    const seed = DEBUG.seed ?? (Date.now() & 0xffffff);
    this.rand = rng(seed);
    this.seed = seed;
  }

  /* ---------- 공용 ---------- */

  wait(s) {
    return this.tw.wait(s);
  }

  setState(s) {
    this.state = s;
    this.idle = 0;
    this.hintStage = 0;
    this.hand.hide();
    this.card.nudge(false);
    for (const k in this.bins) this.bins[k].glow = 0;
  }

  /** 손님 대사: 말풍선(그림 + 글자) + TTS + 입 뻥긋. 반환 = 대사 길이만큼 기다리는 Promise */
  async say(key, icon, who = this.cust) {
    const text = LINES[key];
    const d = lineDuration(text);
    this.bubble.say(icon, text);
    this.bubble.show();
    if (who) who.talk(Math.min(d, 2.2));
    speak(text);
    await this.wait(d);
  }

  tts(key) {
    speak(LINES[key]);
    this.lastTts = this.realT;
  }

  stackKinds() {
    return this.stack.map((e) => e.kind);
  }

  landedKinds() {
    return this.stack.filter((e) => e.landed).map((e) => e.kind);
  }

  pick(arr) {
    return arr[Math.floor(this.rand() * arr.length) % arr.length];
  }

  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ---------- 사진 저장 (재방문 훅): [{ u: dataURL, s: 종 }] ---------- */

  loadPhotos() {
    const raw = this.store.get(PHOTOS.key, []);
    if (!Array.isArray(raw)) return [];
    // ② 슬라이스 저장분(문자열 = 아기 곰 사진) 호환
    return raw.map((p) => (typeof p === 'string' ? { u: p, s: 'bear' } : p)).filter((p) => p && p.u);
  }

  /* ---------- 한 판 구성 ---------- */

  planRound() {
    const first = this.visits === 0;
    let kinds = this.shuffle(SPECIES);
    if (first) kinds = ['bear', ...kinds.filter((k) => k !== 'bear')];
    if (DEBUG.cust) kinds = DEBUG.cust.filter((k) => CUSTOMERS[k]).concat(kinds.filter((k) => !DEBUG.cust.includes(k)));
    kinds = kinds.slice(0, ROUND.customers);
    const list = kinds.map((kind, i) => {
      const set = i === ROUND.setIndex;
      let order;
      if (i < 2) order = ['bunBottom', 'patty', 'bunTop'];
      else {
        const n = set ? 1 : 1 + Math.floor(this.rand() * 2);
        const tops = this.shuffle(TOPPINGS).slice(0, n);
        order = ['bunBottom', 'patty', ...TOPPINGS.filter((t) => tops.includes(t)), 'bunTop'];
      }
      const babyR = this.rand();
      const secretR = this.rand();
      const baby = DEBUG.baby ? DEBUG.baby === 'all' || DEBUG.baby.split(',').includes(String(i)) : babyR < ROUND.babyChance;
      const secret = DEBUG.secret ? DEBUG.secret === 'all' ? i >= ROUND.secretFrom : DEBUG.secret.split(',').includes(String(i)) : i >= ROUND.secretFrom && secretR < ROUND.secretChance;
      if (secret) order = order.map((k) => (k === 'bunBottom' ? 'rbunBottom' : k === 'bunTop' ? 'rbunTop' : k));
      return { kind, order, set, baby, secret };
    });
    this.round = { list, idx: 0, today: [] };
  }

  /* ---------- 시작 ---------- */

  boot() {
    this.shutter.set(0);
    this.bubble.hide();
    this.card.show(false);
    this.tray.group.visible = false;
    this.bins.rainbow.group.visible = false;
    this.cam.go('start', 0);
    this.startScreen.show(true);
    this.setState('idle');
  }

  /** "가게 열기" (오디오 언락 겸) · 엔딩의 "또 할래" */
  async open() {
    if (this.state !== 'idle' && this.state !== 'end') return;
    unlockAudio();
    sfx('pop');
    haptic('medium');
    this.startScreen.show(false);
    this.ending.show(false);
    const run = ++this.run;
    this.setState('opening');
    this.clearCrowd();
    this.planRound();
    this.visits++;
    this.store.set('visits', this.visits);
    this.served = 0;
    sfx('shutter');
    const from = this.shutterOpen ?? 0;
    this.cam.go('order', 1.6);
    await this.tw.to({ dur: 1.25, ease: ease.inOutCubic, update: (v) => this.setShutter(from + (1 - from) * v) });
    if (run !== this.run) return;
    this.nextCustomer(run);
  }

  setShutter(v) {
    this.shutterOpen = v;
    this.shutter.set(v);
  }

  async nextCustomer(run) {
    const R = this.round;
    const info = R.list[R.idx];
    this.info = info;
    this.order = info.order.slice();
    this.sp = CUSTOMERS[info.kind];
    this.resetBoard();
    // 손님 (지금 손님만 메시 생성 → 퇴장 시 dispose)
    this.cust = this.makeCustomer(info.kind);
    this.baby = info.baby ? this.makeCustomer(info.kind, { baby: true }) : null;
    this.card.set(this.order);
    this.card.update([]);
    if (info.secret) this.showRainbowBin(true);
    this.cam.go('order');
    await this.customerEnter(run);
    if (run !== this.run) return;
    this.setState('order');
    const c = this.cust;
    const revisit = this.photos.some((p) => p.s === info.kind);
    if (revisit) {
      c.setPose('wave');
      c.setFace('happy');
      await this.say('revisit', 'hello');
      if (run !== this.run || this.state !== 'order') return;
      c.setFace('normal');
      c.setPose('rest');
    }
    this.bubble.setOrder(this.order, info.set);
    this.bubble.show();
    const text = info.set ? LINES.setOrder : LINES.order;
    c.talk(2);
    speak(text);
    await this.wait(lineDuration(text) + 0.6);
    if (run !== this.run || this.state !== 'order') return;
    this.toGrill();
  }

  /** 판(도마·그릴·쟁반) 정리 — 남은 것 없이 */
  resetBoard() {
    if (this.burger) disposeFood(this.burger);
    this.burger = null;
    this.clearGrill(false);
    for (const s of this.sauce) s.dispose();
    this.sauce = [];
    this.stack = [];
    this.reservedH = 0;
    this.flags = {};
    this.queuedBin = null;
    this.pendingTop = null;
    this.tallSway = 0;
    if (this.cup) this.cup.dispose();
    this.cup = null;
    this.set = null;
    this.hold = false;
    this.fryer.reset();
    this.drink.setStream(false);
    this.drink.setPressed(0);
    fryLevel(0);
    pourLevel(0);
    this.tray.group.visible = false;
    this.tray.group.scale.setScalar(1);
    this.tray.group.position.set(LAYOUT.tray.x, LAYOUT.counterY, LAYOUT.tray.z);
    this.serveReady = false;
    this.showRainbowBin(false);
    this.newBurger();
  }

  /** 그릴 비우기 (animated = 반짝 퐁 사라짐) */
  clearGrill(animated = true) {
    const p = this.patty;
    if (!p) return;
    this.patty = null;
    const at = p.pivot.getWorldPosition(new THREE.Vector3());
    if (animated) {
      sfx('pop');
      this.sparkles.emit(at, { n: 10, kind: 'star', colors: [0xfff3c4, 0xffe08a], speed: 0.3, up: 0.4, size: 0.035, life: 0.6, gravity: -0.3 });
      const pv = p.pivot;
      this.tw.to({ dur: 0.25, update: (v) => pv.scale.setScalar(Math.max(0.01, 1 - v)) }).then(() => disposeFood(pv));
    } else disposeFood(p.pivot);
    this.sizzle = 0;
    sizzleLevel(0);
  }

  showRainbowBin(on) {
    const b = this.bins.rainbow;
    if (!on) {
      b.group.visible = false;
      return;
    }
    b.group.visible = true;
    b.wob.scale.setScalar(0.01);
    sfx('sparkle');
    this.tw.to({ dur: 0.6, delay: 0.3, ease: ease.outBack, update: (v) => b.wob.scale.setScalar(Math.max(0.01, v)) });
    this.tw.wait(0.9).then(() => this.sparkles.emit(b.topWorld(), { n: 16, kind: 'star', colors: [0xef8f8f, 0xf5d76e, 0x9fd38a, 0x8ec3ea, 0xb79ce3], speed: 0.4, up: 0.5, size: 0.04, life: 0.9, gravity: -0.3 }));
  }

  /** burger = 통째로 옮기는 그룹(도마 → 쟁반 → 손님 손) · burgerInner = 층이 쌓이는 그룹(왕버거 흔들흔들) */
  newBurger() {
    this.burger = new THREE.Group();
    this.burgerInner = new THREE.Group();
    this.burgerInner.rotation.y = -0.35;
    this.burger.add(this.burgerInner);
    this.board.stack.add(this.burger);
  }

  async customerEnter(run) {
    const C = LAYOUT.customer;
    const c = this.cust;
    const b = this.baby;
    const dur = 2.1 * c.walkStyle.dur;
    c.group.visible = true;
    c.group.position.set(C.enterX, C.y, C.z);
    c.group.rotation.y = Math.PI / 2;
    c.setPose('walk', true);
    c.walking = 1;
    if (b) {
      b.group.visible = true;
      b.group.position.set(C.enterX - 0.5, C.y + 0.26, C.z + LAYOUT.baby.dz);
      b.group.rotation.y = Math.PI / 2;
      b.setPose('walk', true);
      b.walking = 1;
    }
    let lastStep = 0;
    await this.tw.to({
      dur,
      ease: ease.outQuad,
      update: (v, t) => {
        c.group.position.x = C.enterX + (C.x - C.enterX) * v;
        if (b) b.group.position.x = C.enterX - 0.5 + (C.x + LAYOUT.baby.dx - C.enterX + 0.5) * v;
        const ph = Math.floor(c.walkPhase / Math.PI);
        if (ph !== lastStep && t < 0.95) {
          lastStep = ph;
          sfx(this.info.kind === 'elephant' ? 'thump' : 'step');
        }
      },
    });
    if (run !== this.run) return;
    c.walking = 0;
    c.setPose('rest');
    const face = this.faceYaw();
    if (b) {
      b.walking = 0;
      b.setPose('waveFree');
      b.setFace('happy');
    }
    await this.tw.to({
      dur: 0.35,
      ease: ease.outBack,
      update: (v) => {
        c.group.rotation.y = Math.PI / 2 + (face - Math.PI / 2) * v;
        if (b) b.group.rotation.y = Math.PI / 2 + (face - 0.25 - Math.PI / 2) * v;
      },
    });
    c.hop = 0;
    await this.tw.to({ dur: 0.3, ease: ease.linear, update: (v) => (c.hop = Math.sin(v * Math.PI) * 0.05) });
  }

  faceYaw() {
    const C = LAYOUT.customer;
    return Math.atan2(0 - C.x, 0.62 - C.z);
  }

  /* ---------- 그릴 ---------- */

  toGrill() {
    this.setState('grill');
    this.bubble.hide();
    this.card.show(true);
    this.card.update([]);
    this.cam.go('grill');
  }

  /** 생패티 → 그릴 (fromWorld: 날아오는 시작점) */
  placeRawPatty(fromWorld, auto = false) {
    const g = this.grill;
    const pivot = new THREE.Group();
    const mesh = makeIngredient(this.M, 'patty', { cookTop: 0, cookBot: 0, sizzle: 0, seed: 4 + Math.floor(this.rand() * 3) });
    mesh.castShadow = false;
    mesh.position.y = -DIM.pattyH / 2;
    pivot.add(mesh);
    const spot = g.pattySpot.clone();
    spot.y += DIM.pattyH / 2;
    const target = g.group.localToWorld(spot.clone());
    pivot.position.copy(fromWorld);
    this.scene.add(pivot);
    const p = { pivot, mesh, u: mesh.userData.cook, phase: 'flying', auto, flipped: false, t: 0 };
    this.patty = p;
    sfx('pop');
    sfx('whoosh');
    const from = fromWorld.clone();
    this.tw
      .to({
        dur: TIMING.fly,
        ease: ease.linear,
        update: (v) => {
          const e = ease.inOutQuad(v);
          pivot.position.lerpVectors(from, target, e);
          pivot.position.y += Math.sin(v * Math.PI) * 0.22;
          pivot.rotation.x = (1 - e) * 0.8;
          pivot.scale.set(1 - 0.08 * Math.sin(v * Math.PI), 1 + 0.15 * Math.sin(v * Math.PI), 1 - 0.08 * Math.sin(v * Math.PI));
        },
      })
      .then(() => {
        if (this.patty !== p) return;
        g.group.attach(pivot);
        pivot.position.copy(spot);
        pivot.rotation.set(0, 0.6, 0);
        this.squash(pivot, 0.6);
        sfx('tok');
        sfx('sss');
        haptic('light');
        this.sparkles.emit(g.group.localToWorld(spot.clone()), { n: 10, kind: 'dot', colors: [0xfff6e6, 0xffe8c8], speed: 0.25, up: 0.5, size: 0.03, life: 0.6, gravity: 0.2 });
        p.phase = 'cookBot';
        p.t = 0;
      });
  }

  /** 뒤집기 */
  flip() {
    const p = this.patty;
    if (!p || p.phase !== 'flipReady') return false;
    p.phase = 'flipping';
    this.hand.hide();
    const g = this.grill;
    const sp = g.spatula;
    const home = sp.userData.home;
    sp.rotation.z = 0;
    sfx('flip');
    haptic('medium');
    const base = p.pivot.position.clone();
    const spotIn = new THREE.Vector3(base.x + 0.02, g.pattySpot.y - 0.02, base.z + 0.1);
    this.tw.to({ dur: 0.16, ease: ease.outQuad, update: (v) => {
      sp.position.lerpVectors(home.pos, spotIn, v);
      sp.rotation.y = home.rotY + (0.9 - home.rotY) * v;
    } }).then(() => {
      this.tw.to({ dur: 0.22, ease: ease.outQuad, update: (v) => (sp.position.y = spotIn.y + 0.06 * Math.sin(v * Math.PI)) });
      this.tw.to({ dur: 0.36, delay: 0.24, ease: ease.inOutQuad, update: (v) => {
        sp.position.lerpVectors(spotIn, home.pos, v);
        sp.rotation.y = 0.9 + (home.rotY - 0.9) * v;
      } });
      this.tw.to({
        dur: 0.6,
        ease: ease.linear,
        update: (v) => {
          if (this.patty !== p) return;
          p.pivot.position.y = base.y + Math.sin(v * Math.PI) * 0.2;
          p.pivot.rotation.x = ease.inOutCubic(v) * Math.PI;
          const s = Math.sin(v * Math.PI);
          p.pivot.scale.set(1 - 0.06 * s, 1 + 0.12 * s, 1 - 0.06 * s);
        },
      }).then(() => {
        if (this.patty !== p) return;
        p.pivot.position.y = base.y;
        p.flipped = true;
        this.squash(p.pivot, 0.55);
        sfx('tok');
        sfx('sss');
        this.sparkles.emit(this.grill.group.localToWorld(base.clone()), { n: 12, kind: 'dot', colors: [0xfff6e6, 0xffe8c8], speed: 0.3, up: 0.55, size: 0.032, life: 0.7, gravity: 0.2 });
        p.phase = 'cookTop';
        p.t = 0;
      });
    });
    return true;
  }

  updatePatty(dt) {
    const p = this.patty;
    let level = 0;
    if (p) {
      const side = p.auto ? TIMING.quickCook : TIMING.cookSide;
      if (p.phase === 'cookBot') {
        p.t += dt;
        p.u.uCookBot.value = Math.min(1, p.t / side);
        p.u.uSizzle.value = 1;
        level = 1;
        if (p.t >= side) {
          p.phase = 'flipReady';
          p.wait = 0;
          if (p.auto) this.tw.wait(0.15).then(() => this.patty === p && this.flip());
          else {
            sfx('sparkle');
            this.idle = 0;
            this.hintStage = 0;
          }
        }
      } else if (p.phase === 'flipReady' || p.phase === 'flipping') {
        level = 0.75;
      } else if (p.phase === 'cookTop') {
        p.t += dt;
        p.u.uCookTop.value = Math.min(1, p.t / side);
        level = 1;
        if (p.t >= side) {
          p.phase = 'done';
          p.u.uSizzle.value = 0.4;
          this.pattyDone(p);
        }
      } else if (p.phase === 'done') level = 0.25;
      if (p.phase === 'cookBot' || p.phase === 'cookTop') {
        p.mesh.scale.y = 1 + 0.03 * Math.sin(this.realT * 40) * Math.random();
      }
    }
    this.sizzle = level;
    sizzleLevel(level);
    this.steam.uniforms.uOpacity.value += ((level > 0.5 ? 0.85 : level * 0.6) - this.steam.uniforms.uOpacity.value) * Math.min(1, dt * 3);
  }

  async pattyDone(p) {
    sfx('chime');
    haptic('success');
    const at = p.pivot.getWorldPosition(new THREE.Vector3());
    at.y += 0.04;
    this.sparkles.emit(at, { n: 14, kind: 'star', colors: [0xffe08a, 0xfff3c4, 0xffc56b], speed: 0.45, up: 0.55, size: 0.045, life: 0.9, gravity: -0.3 });
    if (p.auto) {
      await this.wait(0.2);
      if (this.patty === p && this.state === 'build') this.usePatty();
      return;
    }
    if (this.state === 'grill') {
      const run = this.run;
      // 기다리는 동안 다른 통을 눌렀으면(큐) 바로 조립대로
      await this.wait(this.queuedBin ? 0.25 : 0.8);
      if (run !== this.run || this.state !== 'grill') return;
      this.toBuild();
    }
  }

  /* ---------- 조립 ---------- */

  toBuild() {
    this.setState('build');
    this.cam.go('build');
    this.card.show(true);
    this.card.update(this.landedKinds());
    // 그릴 장면에서 미리 누른 통(큐) → 이제 적용
    const q = this.queuedBin;
    this.queuedBin = null;
    if (q && this.realT - q.t < 3) this.tapBin(q.k, true);
  }

  /** 재료 하나를 버거 위로 날려 쌓기. obj는 이미 장면에 있음(월드 시작 위치) */
  flyToStack(kind, obj, fromWorld) {
    const entry = { kind, obj, landed: false };
    this.stack.push(entry);
    const y = this.reservedH;
    this.reservedH += STACK_H[kind];
    const local = new THREE.Vector3((Math.random() - 0.5) * 0.008, y, (Math.random() - 0.5) * 0.008);
    const qEnd = new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.04, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.04));
    this.scene.attach(obj);
    if (fromWorld) obj.position.copy(fromWorld);
    const from = obj.position.clone();
    const qFrom = obj.quaternion.clone();
    const spin = (Math.random() < 0.5 ? -1 : 1) * Math.PI;
    const holder = this.burgerInner;
    const end = new THREE.Vector3();
    const qWorld = new THREE.Quaternion();
    sfx('whoosh');
    const arc = 0.2 + Math.min(0.15, from.distanceTo(holder.localToWorld(local.clone())) * 0.15);
    return this.tw
      .to({
        dur: TIMING.fly,
        ease: ease.linear,
        update: (v) => {
          holder.updateWorldMatrix(true, false);
          end.copy(local).applyMatrix4(holder.matrixWorld);
          const e = ease.inOutQuad(v);
          obj.position.lerpVectors(from, end, e);
          obj.position.y += Math.sin(v * Math.PI) * arc;
          holder.getWorldQuaternion(qWorld).multiply(qEnd);
          obj.quaternion.slerpQuaternions(qFrom, qWorld, e);
          _q.setFromAxisAngle(UP, spin * (1 - e));
          obj.quaternion.premultiply(_q);
          const s = Math.sin(v * Math.PI);
          obj.scale.set(1 - 0.1 * s, 1 + 0.22 * s, 1 - 0.1 * s);
        },
      })
      .then(() => {
        if (this.burgerInner !== holder || !this.stack.includes(entry)) {
          if (!this.stack.includes(entry)) disposeFood(obj);
          return;
        }
        holder.attach(obj);
        obj.position.copy(local);
        obj.quaternion.copy(qEnd);
        obj.scale.setScalar(1);
        entry.landed = true;
        this.onLand(entry);
      });
  }

  onLand(entry) {
    const { kind, obj } = entry;
    this.squash(obj, 0.5);
    sfx('tok');
    haptic('light');
    const at = obj.getWorldPosition(new THREE.Vector3());
    at.y += 0.02;
    this.sparkles.emit(at, { n: 6, kind: 'dot', colors: [0xfff3d6, 0xffe1a8], speed: 0.35, up: 0.25, size: 0.022, life: 0.45, gravity: -1.2 });
    for (const e of this.stack) if (e !== entry && e.landed) this.squash(e.obj, 0.22, 0.06);
    if (kind === 'cheese' && obj.userData.melt) {
      const idx = this.stack.indexOf(entry);
      const below = idx > 0 ? this.stack[idx - 1].kind : 'bunBottom';
      const support = (RADIUS[below] || RADIUS.patty) * 0.98;
      obj.userData.support = support;
      this.tw.to({ dur: 1.1, ease: ease.outCubic, update: (v) => obj.userData.melt(v, support) });
    }
    const landed = this.landedKinds();
    this.card.update(landed);
    if (landed[landed.length - 1] === this.order[landed.length - 1]) sfx('pop');
    if (isTop(kind)) {
      this.sauceDrips(entry);
      this.complete();
      return;
    }
    // 왕버거 (패티 4장 이상): 흔들흔들 + 손님 깜짝
    if (kind === 'patty') {
      const n = landed.filter((k) => k === 'patty').length;
      if (n >= TALL_PATTIES && !this.flags.tall) {
        this.flags.tall = true;
        this.tallSway = 1;
        this.surpriseTall();
      }
    }
    // 대기 중인 윗빵(패티가 다 얹힌 다음)
    if (this.pendingTop && !this.patty && this.stack.every((e) => e.landed)) {
      const k = this.pendingTop;
      this.pendingTop = null;
      this.tapBin(k, true);
      return;
    }
    const next = this.order[this.stack.length];
    if (next && isTop(next) && !this.flags.sauceInvite) {
      this.flags.sauceInvite = true;
      for (const k in this.bottles) this.hopBottle(this.bottles[k]);
    }
  }

  async surpriseTall() {
    const c = this.cust;
    if (!c) return;
    const run = this.run;
    c.setFace('wow');
    this.cheerHop();
    sfx('sparkle');
    this.bubble.say('tall', LINES.tall);
    this.bubble.show();
    c.talk(1.6);
    speak(LINES.tall);
    await this.wait(lineDuration(LINES.tall));
    if (run !== this.run) return;
    if (['build', 'grill'].includes(this.state)) {
      this.bubble.hide();
      c.setFace('normal');
    }
  }

  /** 윗빵이 덮이면 아래층 소스가 가장자리로 살짝 흘러나옴 */
  sauceDrips(topEntry) {
    const idx = this.stack.indexOf(topEntry);
    for (let i = idx - 1; i >= 0; i--) {
      const e = this.stack[i];
      const lines = this.sauce.filter((s) => s.parent === e.obj && s.pts.length);
      if (!lines.length) continue;
      const y = lines[0].pts[0].y;
      const mat = lines[0].material;
      const R = Math.min(RADIUS.bunTop, (RADIUS[e.kind] || RADIUS.patty) * 1.02);
      const drips = makeDrips(lines, R, y, mat);
      if (drips) {
        drips.scale.set(1, 0.01, 1);
        e.obj.add(drips);
        this.tw.to({ dur: 0.7, delay: 0.15, ease: ease.outBack, update: (v) => drips.scale.set(1, Math.max(0.01, v), 1) });
      }
    }
  }

  squash(obj, dur = 0.5, amt = 0.28) {
    const base = obj.userData.baseScale || 1;
    this.tw.to({
      dur,
      ease: ease.linear,
      update: (v) => {
        const e = 1 - ease.outElastic(v);
        obj.scale.set(base * (1 + e * amt * 0.6), base * (1 - e * amt), base * (1 + e * amt * 0.6));
      },
    });
  }

  wobble(group, amt = 0.12) {
    this.tw.to({
      dur: 0.45,
      ease: ease.linear,
      update: (v) => {
        const e = 1 - ease.outElastic(v);
        group.scale.set(1 + e * amt * 0.5, 1 - e * amt, 1 + e * amt * 0.5);
      },
    });
  }

  hopBottle(bt) {
    if (bt.held) return;
    this.tw.to({ dur: 0.5, ease: ease.linear, update: (v) => {
      if (!bt.held) bt.group.position.y = bt.home.y + Math.sin(v * Math.PI) * 0.06;
    } });
  }

  /** 재료통 탭 — 어떤 상태에서든 통이 즉시 통통(먹혔다는 피드백) */
  tapBin(k, fromQueue = false) {
    const bin = this.bins[k];
    if (!fromQueue) this.wobble(bin.wob);
    bin.glow = 0;
    const st = this.state;
    if (st === 'order') {
      this.toGrill();
      if (k !== 'patty') {
        sfx('boing');
        return;
      }
    }
    if (this.state === 'grill') {
      const p = this.patty;
      if (k === 'patty' && !p) {
        this.placeRawPatty(bin.topWorld());
        return;
      }
      if (k !== 'patty' && p && p.phase === 'done') {
        // 다 익었으면 바로 조립대로 + 이 탭 적용
        sfx('pop');
        this.queuedBin = { k, t: this.realT };
        this.toBuild();
        return;
      }
      if (k !== 'patty' && p && (p.phase === 'cookTop' || p.phase === 'flipping')) {
        // 거의 다 익음 → 조립대로 넘어가면 바로 얹힘(큐)
        sfx('pop');
        this.queuedBin = { k, t: this.realT };
        return;
      }
      sfx('boing');
      return;
    }
    if (this.state !== 'build') {
      sfx('boing');
      return;
    }
    if (this.stack.length >= MAX_LAYERS || this.stack.some((e) => isTop(e.kind)) || this.pendingTop) {
      sfx('boing');
      return;
    }
    if (k === 'patty') {
      this.usePatty(bin);
      return;
    }
    let kind = k;
    if (k === 'bun' || k === 'rainbow') {
      const empty = this.stack.length === 0;
      kind = k === 'bun' ? (empty ? 'bunBottom' : 'bunTop') : empty ? 'rbunBottom' : 'rbunTop';
      if (!empty && (this.patty?.auto || this.stack.some((e) => !e.landed))) {
        // 패티가 아직 그릴에서 익는 중/날아가는 중 → 패티가 얹힌 다음 윗빵 (뒤바뀜·그릴 잔여물 방지)
        this.pendingTop = k;
        sfx('pop');
        return;
      }
    }
    sfx('pop');
    const obj = makeIngredient(this.M, kind, { seed: 1 + this.stack.length * 3, melt: 0, cook: 1 });
    obj.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    this.flyToStack(kind, obj, bin.topWorld());
  }

  /** 익은 패티 사용 (그릴에서 날아옴). 그릴이 비었으면 생패티를 올려 빨리 굽고 자동으로 사용 */
  usePatty(bin) {
    const p = this.patty;
    if (p && p.phase === 'done') {
      this.patty = null;
      const mesh = p.mesh;
      const world = mesh.getWorldPosition(new THREE.Vector3());
      this.scene.attach(mesh);
      p.pivot.removeFromParent();
      mesh.rotation.set(0, mesh.rotation.y, 0);
      mesh.position.copy(world);
      mesh.position.y -= DIM.pattyH / 2;
      mesh.scale.setScalar(1);
      mesh.userData.cook.uSizzle.value = 0;
      sfx('pop');
      this.flyToStack('patty', mesh, null);
      return;
    }
    if (!p) {
      const from = bin ? bin.topWorld() : this.bins.patty.topWorld();
      this.placeRawPatty(from, true);
      return;
    }
    sfx('boing');
    this.wobble(p.pivot, 0.2);
  }

  /** 맨 위 재료를 위로 쓸면 통으로 돌아감 */
  undoTop() {
    const e = this.stack[this.stack.length - 1];
    if (!e || !e.landed || isTop(e.kind)) {
      sfx('boing');
      return;
    }
    this.stack.pop();
    this.reservedH -= STACK_H[e.kind];
    const obj = e.obj;
    const bin = this.bins[SOURCE_OF[e.kind]];
    const to = bin.topWorld();
    this.scene.attach(obj);
    const from = obj.position.clone();
    sfx('whoosh');
    haptic('light');
    this.tw.to({
      dur: 0.42,
      ease: ease.linear,
      update: (v) => {
        const k = ease.inOutQuad(v);
        obj.position.lerpVectors(from, to, k);
        obj.position.y += Math.sin(v * Math.PI) * 0.18;
        obj.scale.setScalar(Math.max(0.01, 1 - k * 0.9));
      },
    }).then(() => {
      disposeFood(obj);
      this.wobble(bin.wob);
      sfx('pop');
    });
    this.sauce = this.sauce.filter((s) => s.parent !== obj);
    if (e.kind === 'patty' && this.landedKinds().filter((k) => k === 'patty').length < TALL_PATTIES) this.tallSway = 0;
    this.card.update(this.landedKinds());
  }

  /* ---------- 소스 ---------- */

  canSauce() {
    return this.state === 'build' && this.stack.some((e) => e.landed) && !this.stack.some((e) => isTop(e.kind)) && !this.pendingTop;
  }

  grabBottle(bt, x, y) {
    if (!this.canSauce()) {
      this.hopBottle(bt);
      sfx('boing');
      return false;
    }
    bt.held = true;
    if (bt.blob) bt.blob.visible = false;
    sfx('pop');
    haptic('light');
    this.drag = { bt, line: null, lastSq: 0 };
    this.cam.go('sauce', 0.45);
    this.moveBottle(x, y);
    return true;
  }

  moveBottle(x, y) {
    const d = this.drag;
    if (!d) return;
    const bt = d.bt;
    const top = this.stack.filter((e) => e.landed).pop();
    this.burgerInner.updateWorldMatrix(true, false);
    const planeY = this.burgerInner.localToWorld(_v2.set(0, this.reservedH + 0.004, 0)).y;
    const center = this.burgerInner.getWorldPosition(new THREE.Vector3());
    _ray.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, -(y / this.size.h) * 2 + 1), this.camera);
    _plane.set(UP, -planeY);
    const hit = _ray.ray.intersectPlane(_plane, _v);
    if (!hit) return;
    const dx = hit.x - center.x;
    const dz = hit.z - center.z;
    const r = Math.hypot(dx, dz);
    const R = RADIUS.bunBottom * 0.9;
    const over = r < R * 1.6;
    const tilt = over ? Math.PI * 0.88 : Math.PI * 0.55;
    bt.tilt.rotation.set(tilt, 0, 0);
    bt.group.rotation.set(0, 0, 0);
    bt.group.updateMatrixWorld(true);
    const noz = bt.nozzleWorld(new THREE.Vector3());
    const off = noz.sub(bt.group.position);
    bt.group.position.set(hit.x - off.x, planeY + 0.03 - off.y, hit.z - off.z);
    if (over && top) {
      // 가장자리 밖은 가장자리로 붙임 (선이 끊기지 않게)
      const k = r > R ? R / r : 1;
      const p = new THREE.Vector3(center.x + dx * k, planeY, center.z + dz * k);
      if (!d.line || d.line.parent !== top.obj) {
        const mat = this.M.sauce[bt.kind];
        d.line = new SauceLine(mat);
        top.obj.add(d.line.mesh);
        d.line.parent = top.obj;
        this.sauce.push(d.line);
      }
      top.obj.updateWorldMatrix(true, false);
      const lp = top.obj.worldToLocal(p.clone());
      if (d.line.add(lp)) {
        if (this.realT - d.lastSq > 0.16) {
          d.lastSq = this.realT;
          sfx('squeeze');
        }
      }
    }
  }

  releaseBottle() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const bt = d.bt;
    if (this.state === 'build') this.cam.go('build', 0.6);
    const from = bt.group.position.clone();
    const tilt0 = bt.tilt.rotation.x;
    if (d.line && d.line.pts.length) d.line.rebuild();
    // 소스 그림 → 손님이 따라 웃음
    if (d.line && d.line.length > 0.08 && this.cust && !this.flags.sauceGiggle) {
      this.flags.sauceGiggle = true;
      this.giggle(true);
    }
    this.tw.to({
      dur: 0.4,
      ease: ease.outCubic,
      update: (v) => {
        bt.group.position.lerpVectors(from, bt.home, v);
        bt.group.position.y += Math.sin(v * Math.PI) * 0.08;
        bt.tilt.rotation.x = tilt0 * (1 - v);
      },
    }).then(() => {
      bt.held = false;
      if (bt.blob) bt.blob.visible = true;
      bt.group.position.copy(bt.home);
      bt.tilt.rotation.set(0, 0, 0);
      bt.group.rotation.set(0, bt.homeRotY || 0, 0);
      sfx('tok');
    });
  }

  /* ---------- 완성 → (세트) → 건네기 ---------- */

  async complete() {
    const run = this.run;
    this.setState('serve');
    this.card.show(false);
    // 그릴에 남은 패티(안 쓴 것)는 반짝 정리 → 그릴 잔여물 0
    this.clearGrill(true);
    sfx('sparkle');
    haptic('success');
    const at = this.burger.getWorldPosition(new THREE.Vector3());
    at.y += this.reservedH * 0.6;
    this.sparkles.emit(at, { n: 18, kind: 'star', colors: [0xffe08a, 0xfff3c4, 0xffc56b, 0xffffff], speed: 0.6, up: 0.6, size: 0.05, life: 1, gravity: -0.4 });
    await this.wait(0.5);
    if (run !== this.run) return;
    const set = this.info.set;
    this.cam.go(set ? 'serve' : 'serve');
    const tr = this.tray.group;
    tr.visible = true;
    tr.position.set(LAYOUT.tray.x, LAYOUT.counterY, LAYOUT.tray.z);
    sfx('pop');
    await this.tw.to({ dur: 0.4, ease: ease.outBack, update: (v) => tr.scale.setScalar(Math.max(0.01, v)) });
    if (run !== this.run) return;
    const b = this.burger;
    this.scene.attach(b);
    const from = b.position.clone();
    this.tray.top.updateWorldMatrix(true, false);
    const slot = set ? new THREE.Vector3(-0.075, 0, 0.01) : new THREE.Vector3(0, 0, 0);
    const to = this.tray.top.localToWorld(slot.clone());
    sfx('whoosh');
    await this.tw.to({
      dur: 0.45,
      ease: ease.linear,
      update: (v) => {
        b.position.lerpVectors(from, to, ease.inOutQuad(v));
        b.position.y += Math.sin(v * Math.PI) * 0.16;
      },
    });
    if (run !== this.run) return;
    this.tray.top.attach(b);
    b.position.copy(slot);
    this.squash(b, 0.5, 0.2);
    sfx('tok');
    if (set) {
      await this.wait(0.35);
      if (run !== this.run) return;
      this.toFries();
      return;
    }
    this.serveReady = true;
    this.idle = 0;
  }

  /* ---------- 세트: 감자튀김 ---------- */

  toFries() {
    this.setState('fries');
    this.set = { phase: 'ready', shakes: 0 };
    this.fryer.reset();
    this.cam.go('fries');
  }

  tapFryer() {
    const s = this.set;
    const f = this.fryer;
    this.wobble(f.group, 0.06);
    if (this.state !== 'fries' || !s) {
      sfx('boing');
      return;
    }
    if (s.phase === 'ready') this.fry();
    else if (s.phase === 'frying') {
      sfx('plop');
      this.sparkles.emit(f.group.localToWorld(new THREE.Vector3(0, 0.22, 0)), { n: 6, kind: 'dot', colors: [0xfff1c4, 0xffffff], speed: 0.2, up: 0.4, size: 0.025, life: 0.5, gravity: -0.4 });
    } else if (s.phase === 'salt') this.shakeSalt();
    else sfx('tick');
  }

  async fry() {
    const run = this.run;
    const s = this.set;
    const f = this.fryer;
    s.phase = 'frying';
    this.hand.hide();
    haptic('medium');
    sfx('whoosh');
    // 퐁당
    await this.tw.to({ dur: 0.38, ease: ease.inQuad, update: (v) => f.setDrop(v) });
    if (run !== this.run) return;
    sfx('plop');
    haptic('light');
    const top = f.group.localToWorld(new THREE.Vector3(0, 0.22, 0));
    this.sparkles.emit(top, { n: 14, kind: 'dot', colors: [0xfff1c4, 0xffffff, 0xffe08a], speed: 0.35, up: 0.6, size: 0.03, life: 0.7, gravity: -0.6 });
    // 보글보글: 거품·소리·색
    await this.tw.to({
      dur: TIMING.fry,
      ease: ease.linear,
      update: (v) => {
        f.level = Math.min(1, v * 4) * (1 - Math.max(0, v - 0.9) * 5);
        fryLevel(f.level);
        f.setCook(ease.inOutQuad(v));
        f.basket.position.x = 0.003 * Math.sin(v * 70);
      },
    });
    if (run !== this.run) return;
    f.level = 0;
    fryLevel(0);
    // 톡 올라옴
    sfx('ding');
    await this.tw.to({ dur: 0.45, ease: ease.outBack, update: (v) => f.setDrop(1 - v) });
    if (run !== this.run) return;
    this.sparkles.emit(f.basket.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0)), { n: 16, kind: 'star', colors: [0xffe08a, 0xfff3c4, 0xffc56b], speed: 0.4, up: 0.5, size: 0.04, life: 0.8, gravity: -0.3 });
    s.phase = 'salt';
    this.idle = 0;
  }

  /** 소금 톡톡 (탭 또는 흔들기 1번 = 톡) */
  shakeSalt() {
    const s = this.set;
    if (!s || s.phase !== 'salt' || s.shaking) return;
    s.shaking = true;
    const f = this.fryer;
    const salt = f.salt;
    const home = salt.userData.home;
    const over = f.basket.position.clone().add(new THREE.Vector3(0.04, 0.2, 0.02));
    sfx('salt');
    haptic('light');
    this.hand.hide();
    this.tw.to({
      dur: 0.7,
      ease: ease.linear,
      update: (v) => {
        const k = Math.sin(Math.min(1, v * 1.4) * Math.PI);
        salt.position.lerpVectors(home, over, Math.min(1, v * 3) * (v < 0.75 ? 1 : (1 - v) * 4));
        salt.rotation.z = (Math.PI * 0.75 + 0.25 * Math.sin(v * 40)) * Math.min(1, v * 4) * (v < 0.75 ? 1 : (1 - v) * 4);
        if (k > 0.3 && Math.random() < 0.5) {
          const at = salt.getWorldPosition(new THREE.Vector3());
          this.sparkles.emit(at.add(new THREE.Vector3(0, -0.02, 0)), { n: 2, kind: 'dot', colors: [0xffffff], speed: 0.08, up: -0.2, size: 0.012, life: 0.5, gravity: -1.5 });
        }
      },
    }).then(() => {
      salt.position.copy(home);
      salt.rotation.set(0, 0, 0);
      s.shaking = false;
      s.shakes++;
      if (s.shakes >= 2 && s.phase === 'salt') this.bagFries();
    });
  }

  async bagFries() {
    const run = this.run;
    const s = this.set;
    const f = this.fryer;
    s.phase = 'bag';
    // 봉투가 톡 → 튀김이 쏙
    const bag = f.bag;
    bag.visible = true;
    bag.children[1].visible = false;
    bag.scale.setScalar(0.01);
    sfx('bag');
    await this.tw.to({ dur: 0.35, ease: ease.outBack, update: (v) => bag.scale.setScalar(Math.max(0.01, v)) });
    if (run !== this.run) return;
    sfx('whoosh');
    const bk = f.basket;
    await this.tw.to({ dur: 0.3, ease: ease.inOutQuad, update: (v) => (bk.rotation.z = v * 0.9) });
    f.fries.visible = false;
    bag.children[1].visible = true;
    this.squash(bag, 0.5, 0.2);
    sfx('tok');
    this.sparkles.emit(bag.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.12, 0)), { n: 12, kind: 'star', colors: [0xffe08a, 0xfff3c4], speed: 0.35, up: 0.4, size: 0.035, life: 0.7, gravity: -0.3 });
    this.tw.to({ dur: 0.3, ease: ease.inOutQuad, update: (v) => (bk.rotation.z = 0.9 * (1 - v)) });
    await this.wait(0.35);
    if (run !== this.run) return;
    // 봉투 → 쟁반
    await this.flyToTray(bag, new THREE.Vector3(0.12, 0, -0.07));
    if (run !== this.run) return;
    this.toDrink();
  }

  /** obj를 쟁반 위 자리(쟁반 로컬)로 깡충 */
  async flyToTray(obj, slot) {
    this.scene.attach(obj);
    const from = obj.position.clone();
    this.tray.top.updateWorldMatrix(true, false);
    const to = this.tray.top.localToWorld(slot.clone());
    sfx('whoosh');
    await this.tw.to({
      dur: 0.55,
      ease: ease.linear,
      update: (v) => {
        obj.position.lerpVectors(from, to, ease.inOutQuad(v));
        obj.position.y += Math.sin(v * Math.PI) * 0.2;
      },
    });
    this.tray.top.attach(obj);
    obj.position.copy(slot);
    obj.rotation.set(0, 0, 0);
    this.squash(obj, 0.45, 0.2);
    sfx('tok');
  }

  /* ---------- 세트: 음료 ---------- */

  toDrink() {
    this.setState('drink');
    this.set = { phase: 'cup' };
    this.cam.go('drink');
  }

  tapCups() {
    this.wobble(this.cupStack.group, 0.08);
    const s = this.set;
    if (this.state !== 'drink' || !s || s.phase !== 'cup') {
      sfx('boing');
      return;
    }
    s.phase = 'placing';
    this.hand.hide();
    const cup = makeCup(this.M);
    this.cup = cup;
    const from = this.cupStack.topWorld();
    cup.group.position.copy(from);
    this.scene.add(cup.group);
    const to = this.drink.group.localToWorld(this.drink.cupSpot.clone());
    sfx('pop');
    sfx('whoosh');
    this.tw.to({
      dur: 0.5,
      ease: ease.linear,
      update: (v) => {
        cup.group.position.lerpVectors(from, to, ease.inOutQuad(v));
        cup.group.position.y += Math.sin(v * Math.PI) * 0.15;
      },
    }).then(() => {
      if (this.cup !== cup) return;
      this.drink.group.attach(cup.group);
      cup.group.position.copy(this.drink.cupSpot);
      cup.group.rotation.set(0, 0, 0);
      this.squash(cup.group, 0.45, 0.18);
      sfx('cup');
      s.phase = 'pour';
      this.idle = 0;
    });
  }

  /** 버튼 누름 (누르고 있으면 차오름) */
  pressDrink() {
    const s = this.set;
    this.drink.setPressed(1);
    haptic('light');
    if (this.state !== 'drink' || !s || s.phase !== 'pour') {
      sfx('boing');
      this.tw.wait(0.18).then(() => !this.hold && this.drink.setPressed(0));
      if (s && s.phase === 'cup') this.cupStackHop();
      return false;
    }
    sfx('pop');
    this.hold = true;
    this.hand.hide();
    return true;
  }

  releaseDrink() {
    this.hold = false;
    this.drink.setPressed(0);
    this.drink.setStream(false);
    pourLevel(0);
  }

  cupStackHop() {
    const g = this.cupStack.group;
    const y0 = g.position.y;
    this.tw.to({ dur: 0.45, update: (v) => (g.position.y = y0 + Math.sin(v * Math.PI) * 0.04) }).then(() => (g.position.y = y0));
  }

  updateDrink(dt) {
    const s = this.set;
    if (!this.cup || !s || s.phase !== 'pour') return;
    if (!this.hold) return;
    const cup = this.cup;
    const fill = Math.min(0.9, cup.fill + dt / TIMING.pour);
    cup.setFill(fill);
    const topY = this.drink.cupSpot.y + cup.topY();
    this.drink.setStream(true, topY);
    pourLevel(1, fill);
    if (fill >= 0.9) {
      // 가득 차면 자동으로 멈춤 (넘침 없음)
      s.phase = 'full';
      this.releaseDrink();
      this.drinkFull();
    }
  }

  async drinkFull() {
    const run = this.run;
    const cup = this.cup;
    sfx('chime');
    haptic('success');
    cup.lid.visible = true;
    cup.lid.scale.setScalar(0.01);
    await this.wait(0.2);
    sfx('lid');
    await this.tw.to({ dur: 0.35, ease: ease.outBack, update: (v) => cup.lid.scale.setScalar(Math.max(0.01, v)) });
    if (run !== this.run) return;
    this.sparkles.emit(cup.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.16, 0)), { n: 14, kind: 'star', colors: [0xffe08a, 0xfff3c4, 0xffc56b], speed: 0.4, up: 0.5, size: 0.04, life: 0.8, gravity: -0.3 });
    await this.wait(0.35);
    if (run !== this.run) return;
    await this.flyToTray(cup.group, new THREE.Vector3(0.125, 0, 0.075));
    if (run !== this.run) return;
    this.setState('serve');
    this.cam.go('serve');
    this.serveReady = true;
    this.idle = 0;
  }

  async serve() {
    if (this.state !== 'serve' || !this.serveReady) return;
    this.serveReady = false;
    const run = this.run;
    this.hand.hide();
    sfx('slide');
    haptic('medium');
    const tr = this.tray.group;
    tr.scale.setScalar(1);
    const from = tr.position.clone();
    const to = new THREE.Vector3(LAYOUT.serve.x, LAYOUT.ledgeTop, LAYOUT.serve.z);
    this.cust.setPose('hold');
    this.cust.setFace('wow');
    await this.tw.to({
      dur: 0.95,
      ease: ease.linear,
      update: (v) => {
        const e = ease.inOutCubic(v);
        tr.position.lerpVectors(from, to, e);
        tr.position.y = from.y + (to.y - from.y) * ease.outQuad(v) + Math.sin(v * Math.PI) * 0.06;
      },
    });
    if (run !== this.run) return;
    sfx('tok');
    this.eat(run);
  }

  /* ---------- 냠냠 → 사진 ---------- */

  /** 좋아하는 것이 들어갔나 */
  likesIt(kinds, sauced) {
    const l = this.sp.likes;
    const patties = kinds.filter((k) => k === 'patty').length;
    if (l === 'sauce') return sauced;
    if (l === 'patty2') return patties >= 2;
    if (l === 'tall') return patties >= TALL_PATTIES;
    return kinds.includes(l);
  }

  likeIcon() {
    const l = this.sp.likes;
    if (l === 'sauce') return 'sauce';
    if (l === 'patty2') return 'like:patty2';
    if (l === 'tall') return 'like:tall';
    return 'like:' + l;
  }

  /** 버거를 잡을 곳: 코끼리 = 코 끝, 나머지 = 두 앞발 가운데 */
  holder() {
    const c = this.cust;
    return c.trunk ? c.trunkTip : c.holdAnchor;
  }

  async eat(run) {
    this.setState('eat');
    this.card.show(false);
    this.cam.go('eat');
    const c = this.cust;
    const kinds = this.stackKinds();
    const match = kinds.length === this.order.length && kinds.every((k, i) => k === this.order[i]);
    const sauced = this.sauce.some((s) => s.pts.length >= 2);
    const likes = this.likesIt(kinds, sauced);
    await this.wait(0.7);
    if (run !== this.run) return;
    // 1) 판정 (둘 다 성공)
    c.setFace('happy');
    c.setPose('cheer');
    this.cheerHop();
    if (c.tail) c.wag = 0.6;
    const bAt = this.burger.getWorldPosition(new THREE.Vector3());
    bAt.y += 0.12;
    if (match) {
      sfx('sparkle');
      this.sparkles.emit(bAt, { n: 24, kind: 'star', colors: [0xffe08a, 0xfff3c4, 0xffc56b], speed: 0.7, up: 0.8, size: 0.06, life: 1.2, gravity: -0.5 });
      await this.say('match', 'star');
    } else {
      sfx('chime');
      this.sparkles.emit(bAt, { n: 16, kind: 'star', colors: [0xffd0e0, 0xfff3c4, 0xb8e6d6], speed: 0.6, up: 0.7, size: 0.05, life: 1.1, gravity: -0.5 });
      await this.say('special', 'special');
    }
    if (run !== this.run) return;
    if (likes) {
      c.setFace('happy');
      this.cheerHop();
      if (c.tail) c.wag = 1;
      this.sparkles.emit(bAt, { n: 12, kind: 'dot', colors: [0xf59a8f, 0xf37b7b], speed: 0.4, up: 0.6, size: 0.045, life: 1, gravity: -0.2 });
      await this.say('like', this.likeIcon());
      if (run !== this.run) return;
    }
    if (sauced) {
      c.setFace('happy');
      this.cheerHop();
      await this.say('sauce', 'sauce');
      if (run !== this.run) return;
    }
    // 2) 잡기 → 사진 (아이가 만든 버거가 사진에 남도록 먹기 전에 찰칵)
    this.bubble.hide();
    this.tallSway = 0;
    c.setPose(c.trunk ? 'rest' : 'hold');
    c.setFace('normal');
    if (c.trunk) await this.tw.to({ dur: 0.35, update: (v) => (c.trunkLift = 0.45 * v) });
    else await this.wait(0.35);
    if (run !== this.run) return;
    const b = this.burger;
    this.scene.attach(b);
    const from = b.position.clone();
    const h = this.reservedH;
    const hold = this.holder();
    const off = c.trunk ? new THREE.Vector3(0, -0.03 - h * 0.5, 0.06) : new THREE.Vector3(0, -h * 0.45, 0.02);
    await this.tw.to({
      dur: 0.55,
      ease: ease.linear,
      update: (v) => {
        c.group.updateMatrixWorld(true);
        const to = hold.localToWorld(_v2.copy(off));
        b.position.lerpVectors(from, to, ease.inOutCubic(v));
        b.position.y += Math.sin(v * Math.PI) * 0.05;
      },
    });
    if (run !== this.run) return;
    hold.attach(b);
    b.position.copy(off);
    b.quaternion.identity();
    c.setFace('happy');
    await this.wait(0.45);
    if (run !== this.run) return;
    await this.takePhoto(run);
    if (run !== this.run) return;
    // 3) 먹는 버릇 (종마다 다름)
    await this.eatStyle(run, b, h);
    if (run !== this.run) return;
    disposeFood(b);
    this.burger = null;
    c.trunkLift = 0;
    // 세트: 감자튀김·주스도 냠냠·쭉
    if (this.info.set) await this.eatSides(run);
    if (run !== this.run) return;
    c.setPose(this.sp.flippers ? 'flap' : 'cheer');
    c.setFace('happy');
    this.cheerHop();
    if (c.tail) c.wag = 1;
    await this.say('yum', 'yum');
    if (run !== this.run) return;
    if (c.tail) c.wag = 0;
    await this.showPhoto(run);
    if (run !== this.run) return;
    this.leave(run);
  }

  async bite(run, b, h, s, { lean = 1, dur = 0.22, back = 0.35, sound = 'chomp', crumbs = 9 } = {}) {
    const c = this.cust;
    c.lean = 0;
    await this.tw.to({ dur, ease: ease.outQuad, update: (v) => (c.lean = v * lean) });
    if (run !== this.run) return;
    sfx(sound);
    haptic('soft');
    c.chew(0.5);
    const s0 = b.scale.x;
    const at = b.getWorldPosition(new THREE.Vector3());
    at.y += h * 0.6 * s0;
    this.sparkles.emit(at, { n: crumbs, kind: 'dot', colors: [0xe3a556, 0xf1cd8e, 0x8f5434], speed: 0.4, up: 0.3, size: 0.022, life: 0.7, gravity: -1.4 });
    this.tw.to({ dur: 0.25, ease: ease.outBack, update: (v) => b.scale.setScalar(Math.max(0.001, s0 + (s - s0) * v)) });
    await this.tw.to({ dur: back, ease: ease.inOutQuad, update: (v) => (c.lean = lean * (1 - v)) });
  }

  async eatStyle(run, b, h) {
    const c = this.cust;
    const style = this.sp.eat;
    if (style === 'nibble') {
      // 토끼: 오물오물 빠르게 (작게 6번)
      for (let i = 0; i < 6; i++) {
        await this.bite(run, b, h, 1 - (i + 1) / 6, { lean: 0.45, dur: 0.1, back: 0.12, sound: 'nibble', crumbs: 4 });
        if (run !== this.run) return;
        c.chew(0.3);
      }
    } else if (style === 'flapHop') {
      // 펭귄: 한입 → 날개 파닥 + 통통 점프
      for (let i = 0; i < 3; i++) {
        await this.bite(run, b, h, 1 - (i + 1) / 3, { lean: 0.8 });
        if (run !== this.run) return;
        this.hopHigh(0.08);
        sfx('pop');
        await this.wait(0.32);
      }
    } else if (style === 'purr') {
      // 고양이: 눈 감고 골골, 꼬리 살랑
      c.setFace('happy');
      c.wag = 0.5;
      for (let i = 0; i < 3; i++) {
        await this.bite(run, b, h, 1 - (i + 1) / 3, { lean: 0.7, dur: 0.3, back: 0.45 });
        if (run !== this.run) return;
        c.setFace('happy');
        this.purr();
        await this.wait(0.25);
      }
    } else if (style === 'wagLick') {
      // 강아지: 꼬리 붕붕, 혀 날름
      c.wag = 1;
      for (let i = 0; i < 3; i++) {
        await this.bite(run, b, h, 1 - (i + 1) / 3, { lean: 0.9 });
        if (run !== this.run) return;
        c.lick(0.45);
        await this.wait(0.3);
      }
    } else if (style === 'trunk') {
      // 아기 코끼리: 코로 들어 올려 한입
      for (let i = 0; i < 2; i++) {
        await this.tw.to({ dur: 0.4, ease: ease.inOutQuad, update: (v) => (c.trunkLift = 0.45 + 0.55 * v) });
        if (run !== this.run) return;
        sfx('chomp');
        haptic('soft');
        c.chew(0.6);
        const s0 = b.scale.x;
        const s = 1 - (i + 1) / 2;
        this.sparkles.emit(b.getWorldPosition(new THREE.Vector3()), { n: 10, kind: 'dot', colors: [0xe3a556, 0xf1cd8e, 0x8f5434], speed: 0.4, up: 0.3, size: 0.022, life: 0.7, gravity: -1.4 });
        this.tw.to({ dur: 0.25, ease: ease.outBack, update: (v) => b.scale.setScalar(Math.max(0.001, s0 + (s - s0) * v)) });
        await this.tw.to({ dur: 0.4, ease: ease.inOutQuad, update: (v) => (c.trunkLift = 1 - 0.55 * v) });
        if (run !== this.run) return;
        await this.wait(0.15);
      }
    } else {
      // 아기 곰: 두 손으로 꼭 잡고 크게 앙 ×3
      for (let i = 0; i < 3; i++) {
        await this.bite(run, b, h, 1 - (i + 1) / 3);
        if (run !== this.run) return;
        await this.wait(0.12);
      }
    }
    b.visible = false;
  }

  /** 세트: 감자튀김·주스 냠냠 쭉 (쟁반 위) */
  async eatSides(run) {
    const c = this.cust;
    const top = this.tray.top;
    const items = top.children.filter((o) => o !== this.burger);
    for (const it of items) {
      c.lean = 0;
      await this.tw.to({ dur: 0.2, update: (v) => (c.lean = v * 0.6) });
      if (run !== this.run) return;
      const isCup = this.cup && it === this.cup.group;
      sfx(isCup ? 'slurp' : 'chomp');
      c.chew(0.5);
      await this.tw.to({ dur: 0.35, ease: ease.inBack || ease.inQuad, update: (v) => it.scale.setScalar(Math.max(0.01, 1 - v)) });
      it.visible = false;
      await this.tw.to({ dur: 0.2, update: (v) => (c.lean = 0.6 * (1 - v)) });
      if (run !== this.run) return;
    }
  }

  hopHigh(hgt) {
    const c = this.cust;
    this.tw.to({ dur: 0.36, ease: ease.linear, update: (v) => (c.hop = Math.sin(v * Math.PI) * hgt) });
    const pose = c.pose;
    c.setPose('flap');
    this.tw.wait(0.36).then(() => c === this.cust && c.pose === 'flap' && c.setPose(pose === 'flap' ? 'hold' : pose));
  }

  purr() {
    sfx('purr');
  }

  cheerHop() {
    const c = this.cust;
    if (!c) return;
    this.tw.to({ dur: 0.42, ease: ease.linear, update: (v) => (c.hop = Math.sin(v * Math.PI) * 0.06) });
  }

  async takePhoto(run) {
    this.setState('photo');
    speak(LINES.photo);
    this.bubble.hide();
    await this.wait(0.35);
    if (run !== this.run) return;
    this.photoURL = this.capture();
    sfx('click');
    sfx('flash');
    flash();
    haptic('medium');
    await this.wait(0.5);
  }

  async showPhoto(run) {
    const url = this.photoURL;
    this.bubble.hide();
    if (!url) return;
    // 저장 (최근 12장, 종 기록 → 재방문 인사)
    this.photos.push({ u: url, s: this.info.kind });
    while (this.photos.length > PHOTOS.max) this.photos.shift();
    let saved = this.store.set(PHOTOS.key, this.photos);
    while (!saved && this.photos.length > 1) {
      this.photos.shift();
      saved = this.store.set(PHOTOS.key, this.photos);
    }
    this.cam.go('wall');
    await this.wait(0.2);
    const k = this.photos.length - 1;
    const slot = this.gallery.slotWorld(k);
    const pt = this.cam.projectAtTarget(slot);
    sfx('whoosh');
    await polaroid(url, pt.x, pt.y, this.speed);
    if (run !== this.run) return;
    await this.loadGallery();
    sfx('tok');
    const sAt = slot.clone();
    sAt.z += 0.05;
    this.sparkles.emit(sAt, { n: 12, kind: 'star', colors: [0xffe08a, 0xfff3c4], speed: 0.35, up: 0.3, size: 0.04, life: 0.8, gravity: -0.2 });
    await this.wait(0.8);
  }

  loadGallery() {
    const list = this.photos.slice();
    return Promise.all(
      list.map(
        (p) =>
          new Promise((res) => {
            const im = new Image();
            im.onload = () => res(im);
            im.onerror = () => res(null);
            im.src = p.u;
          })
      )
    ).then((imgs) => this.gallery.canvas.draw(imgs.filter(Boolean)));
  }

  /* ---------- 퇴장 → 다음 손님 / 엔딩 ---------- */

  async leave(run) {
    this.setState('leave');
    const c = this.cust;
    const b = this.baby;
    this.cam.go('order');
    c.setFace('happy');
    c.setPose('wave');
    await this.wait(1.3);
    if (run !== this.run) return;
    c.setPose('walk');
    c.setFace('normal');
    const C = LAYOUT.customer;
    const yaw0 = c.group.rotation.y;
    const yawB = b ? b.group.rotation.y : 0;
    await this.tw.to({
      dur: 0.3,
      update: (v) => {
        c.group.rotation.y = yaw0 + (-Math.PI / 2 - yaw0) * v;
        if (b) b.group.rotation.y = yawB + (-Math.PI / 2 - yawB) * v;
      },
    });
    c.group.rotation.y = Math.PI / 2;
    c.walking = 1;
    if (b) {
      b.group.rotation.y = Math.PI / 2;
      b.setPose('walk');
      b.walking = 1;
    }
    const x0 = c.group.position.x;
    const bx0 = b ? b.group.position.x : 0;
    const tr = this.tray.group;
    this.tw.to({ dur: 0.5, update: (v) => tr.scale.setScalar(Math.max(0.01, 1 - v)) }).then(() => (tr.visible = false));
    let lastStep = 0;
    await this.tw.to({
      dur: 1.9 * c.walkStyle.dur,
      ease: ease.inQuad,
      update: (v, t) => {
        c.group.position.x = x0 + (C.exitX - x0) * v;
        if (b) b.group.position.x = bx0 + (C.exitX + 0.6 - bx0) * v;
        const ph = Math.floor(c.walkPhase / Math.PI);
        if (ph !== lastStep && t > 0.1 && t < 0.7) {
          lastStep = ph;
          sfx(this.info.kind === 'elephant' ? 'thump' : 'step');
        }
      },
    });
    if (run !== this.run) return;
    this.round.today.push(this.info.kind);
    this.served++;
    this.disposeCustomers();
    this.resetBoard();
    this.round.idx++;
    if (this.round.idx < this.round.list.length) this.nextCustomer(run);
    else this.closing(run);
  }

  disposeCustomers() {
    if (this.cust) this.cust.dispose();
    if (this.baby) this.baby.dispose();
    this.cust = null;
    this.baby = null;
  }

  clearCrowd() {
    for (const c of this.crowd) c.dispose();
    this.crowd = [];
  }

  /** 소프트 엔딩: 셔터가 스르르 → 오늘 온 손님들이 창밖에서 손 흔듦 → "오늘 장사 끝!" */
  async closing(run) {
    this.setState('closing');
    stopLoops();
    this.card.show(false);
    this.cam.go('ending', 1.4);
    // 손님들 한 줄로 (창밖 길가)
    const K = this.size.w / this.size.h < TALL_ASPECT ? { ...LAYOUT.crowd, ...LAYOUT.crowdTall } : LAYOUT.crowd;
    const kinds = this.round.today.slice(0, ROUND.customers);
    const n = kinds.length;
    kinds.forEach((kind, i) => {
      const c = this.makeCustomer(kind, { crowd: true });
      const x = n > 1 ? K.x0 + ((K.x1 - K.x0) * i) / (n - 1) : 0;
      c.group.position.set(x, K.y - 0.3 + (i % 2) * K.dy, K.z - (i % 2) * K.dz);
      c.group.rotation.y = Math.atan2(-x * 0.6, 3);
      c.setPose('waveFree', true);
      c.setFace('happy');
      c.group.visible = true;
      this.crowd.push(c);
    });
    sfx('shutter');
    const from = this.shutterOpen ?? 1;
    await this.tw.to({ dur: 1.6, ease: ease.inOutCubic, update: (v) => this.setShutter(from + (K.shutter - from) * v) });
    if (run !== this.run) return;
    // 하나씩 톡 올라와 손 흔들기
    this.crowd.forEach((c, i) => {
      const y0 = c.group.position.y;
      this.tw.to({ dur: 0.45, delay: i * 0.16, ease: ease.outBack, update: (v) => (c.group.position.y = y0 + 0.3 * v) }).then(() => {
        sfx('pop');
        this.tw.to({ dur: 0.4, ease: ease.linear, update: (v) => (c.hop = Math.sin(v * Math.PI) * 0.05) });
      });
    });
    await this.wait(0.45 + n * 0.16);
    if (run !== this.run) return;
    this.end();
  }

  end() {
    this.setState('end');
    stopLoops();
    speak(LINES.ending);
    sfx('chime');
    this.ending.show(true, LINES.ending);
    this.cam.relayout && this.cam.relayout();
  }

  /** 엔딩 "또 할래" */
  again() {
    if (this.state !== 'end') return;
    speak(LINES.again);
    this.open();
  }

  /** 엔딩 "쉬자" → 물 한 잔 · 쉬기 · 로비 */
  async rest() {
    if (this.state !== 'end') return;
    this.setState('resting');
    speak(LINES.rest);
    this.ending.showRest(LINES.rest);
    sfx('shutter');
    const from = this.shutterOpen ?? 0.66;
    await this.tw.to({ dur: 1.4, ease: ease.inOutCubic, update: (v) => this.setShutter(from * (1 - v)) });
    // 대사를 다 듣고(실제 시간) 로비로
    setTimeout(() => (location.href = '../../index.html'), Math.max(1600, lineDuration(LINES.rest) * 1000 - 600));
  }

  /* ---------- 입력 ---------- */

  pointerDown(x, y) {
    this.idle = 0;
    this.hintStage = 0;
    this.card.nudge(false);
    for (const k in this.bins) this.bins[k].glow = 0;
    if (this.state !== 'serve') this.hand.hide();
    ripple(x, y);
    const id = this.picker.pick(x, y) || (this.cam.t < 1 ? this.picker.pick(x, y, this.cam.finalCamera()) : null);
    this.lastPick = id;
    if (!id) {
      sfx('tick');
      return null;
    }
    if (id.startsWith('bin:')) {
      this.tapBin(id.slice(4));
      return null;
    }
    if (id.startsWith('bottle:')) {
      const bt = this.bottles[id.slice(7)];
      return this.grabBottle(bt, x, y) ? 'bottle' : null;
    }
    if (id === 'grill') {
      if (this.state === 'grill' || this.state === 'order') {
        if (this.state === 'order') this.toGrill();
        if (!this.patty) {
          this.placeRawPatty(this.bins.patty.topWorld());
          return null;
        }
        if (this.flip()) return null;
        sfx('tick');
        this.wobble(this.patty.pivot, 0.15);
        return null;
      }
      if (this.state === 'build') {
        if (this.patty && this.patty.phase === 'done') this.usePatty();
        else if (this.patty && this.patty.phase === 'flipReady') this.flip();
        else sfx('tick');
        return null;
      }
      sfx('tick');
      return null;
    }
    if (id === 'stack') {
      sfx('tick');
      if (this.burger) this.wobble(this.burgerInner, 0.08);
      return 'stack';
    }
    if (id === 'tray') {
      this.serve();
      return null;
    }
    if (id === 'fryer') {
      this.tapFryer();
      return null;
    }
    if (id === 'salt') {
      if (this.set && this.set.phase === 'salt') this.shakeSalt();
      else {
        this.wobble(this.fryer.salt, 0.12);
        sfx('tick');
      }
      return 'salt';
    }
    if (id === 'cups') {
      this.tapCups();
      return null;
    }
    if (id === 'drinkBtn') {
      return this.pressDrink() ? 'hold' : null;
    }
    if (id === 'customer') {
      this.giggle();
      return null;
    }
    sfx('tick');
    return null;
  }

  giggle(big = false) {
    const c = this.cust;
    if (!c) return;
    sfx('pop');
    this.cheerHop();
    if (big) sfx('sparkle');
    if (['order', 'grill', 'build', 'serve', 'fries', 'drink'].includes(this.state)) {
      const prev = c.face;
      c.setFace('happy');
      if (c.tail) c.wag = 0.8;
      this.tw.wait(big ? 1.2 : 0.8).then(() => {
        if (c !== this.cust) return;
        if (c.tail) c.wag = 0;
        if (c.face === 'happy' && ['order', 'grill', 'build', 'serve', 'fries', 'drink'].includes(this.state)) c.setFace(prev === 'happy' ? 'normal' : prev);
      });
    }
  }

  /* ---------- 매 프레임 ---------- */

  update(dt, realDt) {
    this.realT += realDt;
    this.idle += realDt;
    this.updatePatty(dt);
    this.updateDrink(dt);
    if (this.drag && this.drag.line) this.drag.line.rebuild();
    // 왕버거 흔들흔들
    if (this.burgerInner) {
      const s = this.tallSway;
      this.burgerInner.rotation.z = s * 0.045 * Math.sin(this.realT * 3.2);
      this.burgerInner.rotation.x = s * 0.03 * Math.sin(this.realT * 2.3 + 1);
    }
    if (this.cust) this.cust.update(this.uiT, dt);
    if (this.baby) this.baby.update(this.uiT + 0.7, dt);
    for (const c of this.crowd) c.update(this.uiT + c.group.position.x, dt);
    this.hints();
  }

  /** 스캐폴딩: 무입력 8초 카드 통통 / 15초 재료통 반짝 + TTS. 그릴·건네기·세트는 바로 손가락 */
  hints() {
    const t = this.idle;
    const st = this.state;
    if (st === 'grill') {
      const p = this.patty;
      if (!p) {
        if (t > 1.2) this.pointAt('bin:patty', 'tap');
        if (t > 1.2) this.bins.patty.glow = 1;
        if (t > TIMING.hintBin && this.realT - this.lastTts > TIMING.hintRepeat) this.tts('hintAdd');
      } else if (p.phase === 'flipReady') {
        this.pointAtPatty();
        this.spatulaHop();
        if (t > TIMING.flipHintTts && this.realT - this.lastTts > TIMING.hintRepeat) this.tts('hintFlip');
      } else this.hand.hide();
      return;
    }
    if (st === 'build') {
      if (this.drag) return;
      const p = this.patty;
      if (p && p.phase === 'flipReady' && !p.auto) {
        this.pointAtPatty();
        this.spatulaHop();
        return;
      }
      const landed = this.landedKinds().length;
      if (landed !== this.stack.length || this.pendingTop) return;
      const next = this.order[landed] || this.order[this.order.length - 1];
      const src = SOURCE_OF[next];
      if (t > TIMING.hintCard) this.card.nudge(true);
      if (t > TIMING.hintBin && this.bins[src]) {
        this.bins[src].glow = 1;
        this.pointAt('bin:' + src, 'tap');
        if (this.realT - this.lastTts > TIMING.hintRepeat) this.tts('hintAdd');
      }
      return;
    }
    if (st === 'fries' && this.set) {
      const ph = this.set.phase;
      if (ph === 'ready' && t > 1.0) this.pointAt('fryer', 'tap');
      else if (ph === 'salt' && !this.set.shaking) {
        if (t > 0.6) this.pointAt('salt', 'tap');
        const s = this.fryer.salt;
        const b = Math.max(0, Math.sin(this.realT * 6));
        s.position.y = s.userData.home.y + 0.02 * b * b;
      } else this.hand.hide();
      return;
    }
    if (st === 'drink' && this.set) {
      const ph = this.set.phase;
      if (ph === 'cup' && t > 0.8) this.pointAt('cups', 'tap');
      else if (ph === 'pour' && !this.hold && t > 0.6) this.pointAt('drinkBtn', 'hold');
      else this.hand.hide();
      return;
    }
    if (st === 'serve' && this.serveReady) {
      const tr = this.tray.group;
      const s = 1 + 0.06 * Math.max(0, Math.sin(this.realT * 5));
      tr.scale.setScalar(s);
      if (t > 0.6) this.pointAt('tray', 'swipeUp');
    }
  }

  spatulaHop() {
    const sp = this.grill.spatula;
    const home = sp.userData.home;
    if (this.patty && this.patty.phase === 'flipping') return;
    const b = Math.max(0, Math.sin(this.realT * 7));
    sp.position.y = home.pos.y + 0.03 * b * b;
    sp.rotation.z = 0.12 * Math.sin(this.realT * 7);
  }

  /** 뒤집기 힌트: 손가락이 패티 한가운데를 가리킴 */
  pointAtPatty() {
    const p = this.patty;
    if (!p) return;
    const at = p.pivot.getWorldPosition(_v).project(this.camera);
    this.hand.show('tap', (at.x * 0.5 + 0.5) * this.size.w, (-at.y * 0.5 + 0.5) * this.size.h);
  }

  pointAt(id, mode) {
    const r = this.picker.rect(id);
    if (!r) return;
    this.hand.show(mode, r.x + r.w * 0.5, r.y + r.h * 0.5);
  }
}
