/**
 * 한 판 흐름 (기획서 §3·§4·§5·§6·§7):
 *   무대 고르기(열린 무대가 둘 이상일 때) → 무대 서기 → 호야 인사 → 시작 인사(인사 동작)
 *   → 배우기 3개 (1회차: 만세 기합부터 고정 순서 / 2회차부터: 호야가 3개를 내밀면 아이가 몸으로 골라서)
 *   → 음악 공연 (≈ 1분, 박자에 맞춰 배운 동작을 이어서, 놓쳐도 그냥 지나감)
 *   → 막 닫힘 → 막 앞에서 마주 보고 인사 → 띠에 별 (3개면 새 띠·새 무대·새 동작) → 한 번 더 / 쉬자
 * 카메라 모드(실제 카메라 또는 ?fakePose 재생)와 따라 추기 모드(카메라 거부·미지원)를 같은 흐름으로 돈다.
 * 판정 이벤트는 콘솔에 `[tkd] {json}` 한 줄로 남긴다 (E2E 판정 근거).
 */
import { MOVES, REST, FIRST_ROUND, ROUND_SIZE, mirrorPose, lerpPose, demoPoseAt, demoDuration, LIMBS } from './moves.js';
import { analyze, LandmarkSmoother } from './pose.js';
import { matchMove, matchTarget, HoldDetector } from './judge.js';
import { applyPose, setOpacity, setBelt } from './rig.js';
import { LINES, BELT_LINE } from './lines.js';
import { TIMING, SHOW, DEBUG, REST_FIRST_AFTER, DISCOVERY } from './config.js';
import { speak, sfx, stopSpeech, mic } from './audio.js';
import { BELTS, beltOf, starsOnBelt, openMoves, openStages, addStar } from './progress.js';

export function log(ev, data = {}) {
  console.info('[tkd] ' + JSON.stringify({ ev, t: Math.round(performance.now()), ...data }));
}

class Aborted extends Error {}

const clone = (p) => lerpPose(p, p, 0);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- 캐릭터 동작(clip) — 자세는 그 캐릭터 기준 좌우, 화면에는 mirrorPose로 ---------- */

/** 시범 clip: 뻗기·멈춤이 무뎌지지 않게 자세를 빠르게 따라간다 (rate, Driver.update) */
export function clipDemo(move, slow = 1) {
  return { dur: demoDuration(move, slow), at: (t) => demoPoseAt(move, t, slow), rate: 40 };
}

const env = (t, dur, edge) => Math.max(0, Math.min(1, t / edge, (dur - t) / edge));

function clipWave(dur = 2.2) {
  return {
    dur,
    at: (t) => {
      const p = clone(REST);
      const k = env(t, dur, 0.3);
      p.armR = { raise: 12 + 138 * k, fwd: 20, bend: 10 + (25 + 20 * Math.sin(t * 9)) * k };
      return p;
    },
  };
}

function clipClap(dur = 1.8) {
  return {
    dur,
    at: (t) => {
      const p = clone(REST);
      const k = env(t, dur, 0.25);
      const f = 108 + 16 * Math.sin(t * 15);
      p.armL = { raise: 12 + 55 * k, fwd: f * k, bend: 15 };
      p.armR = { raise: 12 + 55 * k, fwd: f * k, bend: 15 };
      return p;
    },
  };
}

function clipBow(dur = 2.2) {
  return {
    dur,
    at: (t) => {
      const p = clone(REST);
      p.bow = 40 * env(t, dur, 0.5);
      return p;
    },
  };
}

/** 호야 웃음 (발견: 자유 춤) — 배를 잡고 몸을 들썩 */
function clipLaugh(dur = 2.0) {
  return {
    dur,
    at: (t) => {
      const p = clone(REST);
      const k = env(t, dur, 0.3);
      p.bow = (-8 + 10 * Math.abs(Math.sin(t * 11))) * k;
      p.armL = { raise: 12 + 22 * k, fwd: 80, bend: 10 + 110 * k };
      p.armR = { raise: 12 + 22 * k, fwd: 80, bend: 10 + 110 * k };
      return p;
    },
  };
}

/** 호야 깜짝 (발견: 같은 동작을 연달아 크게) */
function clipSurprise(dur = 0.9) {
  return {
    dur,
    at: (t) => {
      const p = clone(REST);
      const k = env(t, dur, 0.15);
      p.bow = -12 * k;
      p.armL = { raise: 12 + 120 * k, fwd: 30, bend: 10 + 60 * k };
      p.armR = { raise: 12 + 120 * k, fwd: 30, bend: 10 + 60 * k };
      return p;
    },
  };
}

function clipSeq(...clips) {
  const dur = clips.reduce((a, c) => a + c.dur, 0);
  return {
    dur,
    at: (t) => {
      let tt = t;
      for (const c of clips) {
        if (tt <= c.dur) return c.at(tt);
        tt -= c.dur;
      }
      return clips[clips.length - 1].at(clips[clips.length - 1].dur);
    },
  };
}

/** 캐릭터 하나의 자세 구동: clip 재생 / 거울(추적) / 쉬기 + 부드러운 보간 */
export class Driver {
  constructor(rig) {
    this.rig = rig;
    this.pose = clone(REST);
    this.clip = null;
    this.mirror = null; // { pose, limbs } — 아이의 자세(아이 기준 좌우)
    this.groove = 0; // 공연 중 박자에 맞춘 들썩임 (0~1)
  }
  play(clip) {
    this.clip = { ...clip, t: 0 };
    return clip.dur;
  }
  get busy() {
    return !!this.clip;
  }
  update(dt, tSec) {
    let target;
    let rate = 14;
    const rates = {};
    if (this.clip) {
      this.clip.t += dt;
      // 앞 자세에서 clip 첫 자세로 넘어가는 0.15초는 부드럽게
      if (this.clip.rate && this.clip.t > 0.15) rate = this.clip.rate;
      target = mirrorPose(this.clip.at(this.clip.t));
      if (this.clip.t >= this.clip.dur) this.clip = null;
    } else if (this.mirror) {
      // 거울: 아이의 오른팔 → 화면에서 같은 쪽(= 마주 보는 '나'의 왼팔). 안 잡힌 관절은 쉬는 자세로 천천히
      const shown = mirrorPose(this.mirror.pose);
      const l = this.mirror.limbs;
      const vis = { armL: l.armR, armR: l.armL, legL: l.legR, legR: l.legL };
      target = clone(REST);
      for (const name of LIMBS) {
        if (vis[name]) {
          target[name] = { ...shown[name] };
          rates[name] = 18;
        } else rates[name] = 4;
      }
      target.bow = Math.max(-10, Math.min(60, shown.bow || 0));
      target.turn = l.core ? Math.max(-90, Math.min(90, shown.turn || 0)) : 0;
    } else {
      // 추적이 끊긴 '나'는 쉬는 자세로 천천히 돌아간다
      if (this.slowRest) rate = 4;
      target = clone(REST);
      const breathe = Math.sin(tSec * 2.2);
      target.armL.raise += 3 * breathe;
      target.armR.raise += 3 * breathe;
      if (this.groove > 0) {
        const b = Math.abs(Math.sin(this.beatPhase * Math.PI)) * this.groove;
        target.legL.bend += 18 * b;
        target.legR.bend += 18 * b;
        target.legL.raise += 6 * b;
        target.legR.raise += 6 * b;
        target.armL.raise += 10 * b;
        target.armR.raise += 10 * b;
      }
    }
    const k = (r) => 1 - Math.exp(-dt * r);
    this.pose.bow += (target.bow - this.pose.bow) * k(rate);
    this.pose.turn += ((target.turn || 0) - this.pose.turn) * k(rate);
    this.pose.lean += ((target.lean || 0) - this.pose.lean) * k(rate);
    for (const name of LIMBS) {
      const kk = k(rates[name] || rate);
      for (const key of ['raise', 'fwd', 'bend']) this.pose[name][key] += (target[name][key] - this.pose[name][key]) * kk;
      this.pose[name].twist += ((target[name].twist || 0) - this.pose[name].twist) * kk;
    }
    applyPose(this.rig, this.pose);
  }
}

/** 손목·발목 움직임 크기 (어깨 폭 / 초) — 자유 춤 발견용 */
class MotionMeter {
  constructor() {
    this.prev = null;
    this.energy = 0;
  }
  update(world, tMs) {
    if (!world) {
      this.prev = null;
      this.energy *= 0.9;
      return 0;
    }
    const ids = [15, 16, 27, 28];
    const pts = ids.map((i) => world[i]);
    const sw = Math.hypot(world[11].x - world[12].x, world[11].y - world[12].y, world[11].z - world[12].z) || 0.25;
    if (this.prev) {
      const dt = Math.max(0.016, (tMs - this.prev.t) / 1000);
      let s = 0;
      pts.forEach((p, k) => {
        const q = this.prev.pts[k];
        s += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      });
      const speed = s / 4 / sw / dt;
      this.energy += (speed - this.energy) * 0.15;
    }
    this.prev = { t: tMs, pts: pts.map((p) => ({ x: p.x, y: p.y, z: p.z })) };
    return this.energy;
  }
}

export class Game {
  constructor({ stage, ui, store, music }) {
    this.stage = stage;
    this.ui = ui;
    this.store = store;
    this.music = music;
    this.hoya = new Driver(stage.hoya);
    this.me = new Driver(stage.me);
    this.me.slowRest = true;
    this.mode = null; // 'camera' | 'none'
    this.phase = 'idle';
    this.token = 0;
    this.smoother = new LandmarkSmoother();
    this.motion = new MotionMeter();
    this.analysis = null;
    this.body = 'none';
    this.bodySince = performance.now();
    this.meShown = false;
    this.target = null;
    this.hold = new HoldDetector();
    this.successResolve = null;
    this.lastPrompt = -Infinity;
    this.lastPromptBody = null;
    this.successCount = 0;
    this.meOpacity = 1;
    this.sessionRounds = 0;
    this.introDone = false;
    this.discovery = false;
    this.disc = { copyHold: new HoldDetector(), waveHold: new HoldDetector(), lastMove: null, lastAt: 0, cool: {} };
    this.choice = null;
    this.show = null;
    this.endingBow = null;
    this.callZ = 0;
    this.applyBelt();
  }

  /* ---------- 공통 도구 ---------- */

  sleep(ms) {
    const tok = this.token;
    return new Promise((resolve, reject) => {
      setTimeout(() => (tok === this.token ? resolve() : reject(new Aborted())), Math.max(0, ms));
    });
  }

  sleepUntil(perfMs) {
    return this.sleep(perfMs - performance.now());
  }

  say(text) {
    speak(text);
    this.ui.caption(text);
  }

  setPhase(phase, data = {}) {
    this.phase = phase;
    log('phase', { phase, mode: this.mode, ...data });
  }

  get stars() {
    return this.store.get('stars', 0);
  }

  applyBelt() {
    const s = this.stars;
    const belt = BELTS[beltOf(s)];
    const on = Math.min(3, starsOnBelt(s));
    setBelt(this.stage.me, belt.color, on);
    setBelt(this.stage.hoya, belt.color, on);
    this.ui.belt(beltOf(s), starsOnBelt(s));
  }

  /* ---------- 인식 결과 (인식 속도로 호출, 렌더와 별개) ---------- */

  onPose({ image, world, tMs }) {
    if (!image) {
      this.smoother.reset();
      this.analysis = null;
      this._setBody('none');
      this.motion.update(null, tMs);
    } else {
      const ts = tMs / 1000;
      const lm = this.smoother.smooth(image, 'i', ts);
      const wl = this.smoother.smooth(world, 'w', ts);
      this.analysis = analyze(lm, wl);
      this._setBody(this.analysis.body);
      this.motion.update(this.analysis.pose ? wl : null, tMs);
    }
    const a = this.analysis;
    const pose = a && a.pose ? a.pose : null;
    this.me.mirror = pose ? { pose, limbs: a.limbs } : null;

    if (this.phase === 'follow' && this.target && this.successResolve) {
      const m = pose ? matchTarget(this.target, pose, a.limbs) : null;
      const hit = this.hold.update(m, tMs);
      if (hit) this._succeed('pose', hit.size, { side: m.side, heldMs: Math.round(hit.heldMs), alt: !!m.alt });
    } else if (this.phase === 'choose' && this.choice && !this.choice.done) {
      for (const [id, h] of this.choice.holds) {
        const m = pose ? matchTarget(id, pose, a.limbs) : null;
        if (h.update(m, tMs)) {
          this._choose(id, 'pose');
          break;
        }
      }
    } else if (this.phase === 'show' && this.show && this.show.cue && !this.show.hit) {
      const m = pose ? matchTarget(this.show.cue, pose, a.limbs) : null;
      const hit = this.show.hold.update(m, tMs);
      if (hit) this._showHit('pose', hit.size);
    } else if (this.phase === 'ending-bow' && this.endingBow && !this.endingBow.done) {
      const m = pose ? matchMove('insa', pose, a.limbs) : null;
      if (this.endingBow.hold.update(m, tMs)) {
        this.endingBow.done = true;
        this.stage.effect('petals', this.stage.me, 0.8);
        sfx('sparkle');
        log('ending-bow-kid', {});
      }
    }
    if (pose) this._discover(pose, a.limbs, tMs);
  }

  _setBody(body) {
    if (body === this.body) return;
    this.body = body;
    this.bodySince = performance.now();
    log('body', { body });
  }

  /* ---------- 발견 레이어 (기획서 §5, 1회차에는 숨김) ---------- */

  _cool(kind, ms) {
    const now = performance.now();
    if (now - (this.disc.cool[kind] || -Infinity) < ms) return false;
    this.disc.cool[kind] = now;
    return true;
  }

  _discover(pose, limbs, tMs) {
    if (!this.discovery || this.mode !== 'camera') return;
    const d = this.disc;
    const now = performance.now();
    const learnPhases = this.phase === 'follow' || this.phase === 'success' || this.phase === 'choose' || this.phase === 'show';
    // ① 같은 동작을 연달아 크게: 방금 성공한 동작을 5초 안에 또 크게 하면 호야가 깜짝 놀라 따라 한다
    if (d.lastMove && now - d.lastAt < 5000 && this.phase === 'success') {
      const m = matchMove(d.lastMove, pose, limbs);
      const h = d.copyHold.update(m && m.size >= 0.6 ? m : null, tMs);
      if (h && this._cool('copy', 15000)) {
        // 박수 중이어도 끊고 깜짝 놀란다
        const move = MOVES[d.lastMove];
        this.hoya.play(clipSeq(clipSurprise(), clipDemo(move)));
        sfx('boing');
        this.stage.effect(move.fx, this.stage.hoya, 0.5, move.color);
        log('discover', { kind: 'copy', move: d.lastMove });
      }
    }
    // ② 공연 중 아무 때나 만세 기합 → 관객 파도타기 (만세가 지금 박자 동작이면 그건 그냥 공연)
    if (this.phase === 'show' && this.show && this.show.cue !== 'manse') {
      const m = matchMove('manse', pose, limbs);
      if (d.waveHold.update(m, tMs) && this._cool('wave', 6000)) {
        const loud = this._kihap();
        this.stage.audienceWave();
        if (loud) this.stage.flash(MOVES.manse.color, 0.8);
        sfx('chime');
        log('discover', { kind: 'wave', loud });
      }
    }
    // ④ 인식 외 자유 춤: 손발이 크게 움직이는데 아무 동작도 아니면 → '나'는 그대로 따라 추고 호야가 웃는다
    if (learnPhases && this.phase !== 'show') {
      if (this.motion.energy > DISCOVERY.freeDanceEnergy) {
        if (d.freeSince == null) d.freeSince = now;
        // 크게 움직이는 동안 그 순간이 배운 동작 모양이면 웃지 않는다 (동작 연습은 자유 춤이 아니다)
        const anyMove = openMoves(this.stars).some((id) => matchMove(id, pose, limbs));
        if (!anyMove && now - d.freeSince > DISCOVERY.freeDanceMs && !this.hoya.busy && this._cool('laugh', 20000)) {
          this.hoya.play(clipLaugh());
          sfx('boing');
          log('discover', { kind: 'laugh', energy: Math.round(this.motion.energy * 10) / 10 });
        }
      } else d.freeSince = null;
    }
  }

  /** 기합 소리: 최근 1.5초 마이크 음량이 문턱을 넘었나 (만세 기합 때만 듣는다) */
  _kihap() {
    if (!mic.available) return false;
    const peak = mic.peak(performance.now(), 1500);
    const loud = peak >= mic.threshold;
    log('kihap', { peak: Math.round(peak * 1000) / 1000, loud });
    return loud;
  }

  /* ---------- 렌더 프레임마다 ---------- */

  update(dt, tSec) {
    const camera = this.mode === 'camera';
    const st = this.stage;
    const atCall = this.callZ > 0.01;
    if (camera) {
      const full = this.body === 'full';
      st.matGlow = !full && this.phase !== 'ending' && !atCall && this.phase !== 'stage-select';
      st.arrow.visible = this.body === 'partial' && !atCall;
      st.showGhost = !this.meShown;
      const want = this.meShown ? (full ? 1 : 0.45) : 0;
      this.meOpacity += (want - this.meOpacity) * (1 - Math.exp(-dt * 6));
      st.me.root.visible = this.meShown;
      if (this.meShown) setOpacity(st.me, this.meOpacity);
    } else {
      st.matGlow = false;
      st.arrow.visible = false;
      st.showGhost = false;
      st.me.root.visible = this.meShown;
    }
    if (this.popT != null) {
      this.popT += dt;
      const s = Math.min(1, this.popT / 0.35);
      const over = 1 + 0.18 * Math.sin(Math.min(1, this.popT / 0.5) * Math.PI);
      st.me.root.scale.setScalar(Math.max(0.01, s * over));
      if (this.popT > 0.6) {
        st.me.root.scale.setScalar(1);
        this.popT = null;
      }
    }
    // 커튼콜: 막 앞으로 나와 서로 가까이
    const callTarget = this.curtainCall ? 1 : 0;
    this.callZ += (callTarget - this.callZ) * (1 - Math.exp(-dt * 2.5));
    st.hoya.root.position.z = 1.45 * this.callZ;
    st.hoya.root.position.x = -1.05 + 0.4 * this.callZ;
    st.me.root.position.z = 0.15 + 1.3 * this.callZ;
    st.me.root.position.x = 1.05 - 0.4 * this.callZ;
    if (this.show && this.music.running) {
      const ph = this.music.beatNow();
      this.hoya.beatPhase = ph;
      this.me.beatPhase = ph;
    }
    mic.poll(performance.now());
    this.hoya.update(dt, tSec);
    this.me.update(dt, tSec);
  }

  /* ---------- 흐름 ---------- */

  /** mode: 'camera' | 'none' */
  async run(mode) {
    this.mode = mode;
    this.token++;
    log('mode', { mode });
    try {
      const stars = this.stars;
      const first = stars === 0;
      this.discovery = !first;
      this.sessionRounds++;
      log('round', { round: this.sessionRounds, stars, first, discovery: this.discovery });
      this.applyBelt();
      await this.chooseStage();
      if (DEBUG.jumpShow && mode === 'camera') {
        // 성능 측정 전용(?debug=1&jump=show): 몸이 안 잡혀도 바로 공연
        this._popMe();
        await this.performance(FIRST_ROUND.slice());
        await this.ending();
        return;
      }
      if (mode === 'camera') await this.standby();
      else await this.fallbackIntro();
      await this.greet();
      const learned = [];
      this.roundMoves = learned;
      await this.teach('insa', { opening: true });
      if (first) {
        for (const id of FIRST_ROUND) {
          await this.teach(id);
          learned.push(id);
        }
      } else {
        for (let i = 0; i < ROUND_SIZE; i++) {
          const id = await this.offer(learned);
          await this.teach(id);
          learned.push(id);
        }
      }
      await this.performance(learned);
      await this.ending();
    } catch (e) {
      if (!(e instanceof Aborted)) {
        console.error(e);
        log('error', { message: String(e && e.message) });
      }
    }
  }

  async chooseStage() {
    const open = openStages(this.stars, this.store.get('stages', []));
    let id = 'dojang';
    if (open.length > 1) {
      this.setPhase('stage-select', { open });
      id = await this.ui.chooseStage(open);
    }
    this.themeId = id;
    this.stage.setTheme(id);
    log('stage', { id, open });
  }

  _popMe() {
    if (this.meShown) return;
    this.meShown = true;
    this.popT = 0;
    this.stage.me.root.scale.setScalar(0.01);
    sfx('pop');
    log('me-appear', {});
  }

  /** 무대 서기: 온몸이 잡힐 때까지. 안 보이면 "발자국 위에", 일부만 보이면 "뒤로 콩콩" */
  async standby() {
    this.setPhase('standby');
    let fullSince = null;
    for (;;) {
      const now = performance.now();
      if (this.body === 'full') {
        if (fullSince == null) fullSince = now;
        if (now - fullSince >= TIMING.bodyFullHold) break;
      } else fullSince = null;
      const away = now - this.bodySince;
      // 같은 안내는 8초에 한 번. 상태가 바뀌면(없음 → 일부) 1초 뒤 바로 새 안내
      const due = now - this.lastPrompt > TIMING.standPromptEvery || this.body !== this.lastPromptBody;
      if (this.body !== 'full' && due && away > 1000) {
        this.say(this.body === 'partial' ? LINES.tooClose : LINES.standOnMat);
        this.lastPrompt = now;
        this.lastPromptBody = this.body;
        log('prompt', { body: this.body });
      }
      await this.sleep(100);
    }
    this.ui.closeGuardian();
    if (!this.meShown) {
      this._popMe();
      this.stage.burst(this.stage.me.root.position.x, 0.8, 0.3, 0.4);
      await this.sleep(700);
    }
  }

  async fallbackIntro() {
    this.setPhase('no-camera');
    if (this.introDone) {
      this.ui.showMoveButtons(true);
      return;
    }
    await this.ui.waitGuardian(TIMING.guardianAutoClose);
    this._popMe();
    this.say(LINES.noCamera);
    this.ui.showMoveButtons(true);
    await this.sleep(4200);
  }

  async greet() {
    this.setPhase('greet');
    this.hoya.play(clipWave());
    if (this.introDone) {
      await this.sleep(1600);
      return;
    }
    this.introDone = true;
    const revisit = !!this.store.get('visited', false);
    this.store.set('visited', true);
    this.say(revisit ? LINES.revisit : LINES.hello);
    await this.sleep(TIMING.greet);
  }

  async demoOnce(move, slow, line) {
    if (line) this.say(line);
    this.ui.moveLabel(move.label, move.icon);
    const dur = this.hoya.play(clipDemo(move, slow));
    await this.sleep(dur * 1000 + 450);
  }

  /** 동작 하나 배우기. opening(시작 인사)은 시범 한 번 */
  async teach(id, { opening = false } = {}) {
    const move = MOVES[id];
    this.setPhase('demo', { move: id });
    await this.demoOnce(move, 1, LINES[move.line]);
    if (!opening) await this.demoOnce(move, 1, LINES.countTwo);
    if (id === 'manse') mic.listen(true);
    try {
      if (this.mode === 'camera') await this.followPose(move);
      else await this.followTap(move);
    } finally {
      if (id === 'manse') mic.listen(false);
    }
    this.ui.moveLabel(null);
  }

  /** 카메라: 모양이 HOLD_MS 유지되면 성공. 5초/10초/15초 스캐폴딩 */
  async followPose(move) {
    this.target = move.id;
    this.hold.reset();
    this.setPhase('follow', { move: move.id });
    const t0 = performance.now();
    const done = new Promise((resolve) => (this.successResolve = resolve));
    const mine = this.successResolve;
    const pending = () => this.successResolve === mine;
    const steps = [
      [TIMING.scaffoldSlower, async () => {
        log('scaffold', { move: move.id, at: 5 });
        await this.demoOnce(move, 1.6, LINES.slower);
      }],
      [TIMING.scaffoldHint, async () => {
        log('scaffold', { move: move.id, at: 10 });
        this.say(LINES[move.hint]);
      }],
      [TIMING.scaffoldTogether, async () => {
        log('scaffold', { move: move.id, at: 15 });
        this.say(LINES.together);
        const dur = this.hoya.play(clipDemo(move, 1.2));
        await this.sleep(dur * 1000);
        if (pending()) {
          this.say(LINES.togetherDone);
          this._succeed('together', 0.5, {});
        }
      }],
    ];
    let next = 0;
    const tok = this.token;
    const scaffolds = (async () => {
      while (pending() && tok === this.token) {
        if (next < steps.length && performance.now() - t0 >= steps[next][0]) {
          const fn = steps[next][1];
          next++;
          await fn();
        } else await this.sleep(100);
      }
    })().catch(() => {});
    const result = await done;
    void scaffolds;
    await this.celebrate(move, result);
  }

  _succeed(how, size, extra) {
    const resolve = this.successResolve;
    if (!resolve) return;
    const move = this.target;
    this.successResolve = null;
    this.target = null;
    let loud = false;
    if (move === 'manse' && how !== 'together') loud = this._kihap();
    const big = (how === 'pose' && size >= 0.75) || loud;
    log('success', { move, how, size: Math.round(size * 100) / 100, big, loud, ...extra });
    resolve({ how, size, big, loud });
  }

  async celebrate(move, { how, big, loud }) {
    this.setPhase('success', { move: move.id, how });
    const st = this.stage;
    const size = big ? 1 : 0.55;
    st.effect(move.fx, st.me, loud ? 1 : size, move.color);
    st.burst(st.me.root.position.x, 1.0, 0.3, size, move.color);
    sfx('sparkle');
    this.hoya.play(clipClap());
    this.disc.lastMove = move.id;
    this.disc.lastAt = performance.now();
    this.disc.copyHold.reset();
    if (how !== 'together') {
      this.successCount++;
      this.say(big ? LINES.big : this.successCount % 2 ? LINES.success1 : LINES.success2);
    }
    await this.sleep(TIMING.afterSuccess);
  }

  /** 따라 추기: 박자에 맞춰 흘러간다. 지금 동작 버튼을 누르면 성공, 다른 버튼도 '나'가 그 동작을 한다 */
  async followTap(move) {
    this.target = move.id;
    this.setPhase('follow-tap', { move: move.id });
    this.ui.setMoveButtons(this._tapSet(move.id), move.id);
    const done = new Promise((resolve) => (this.successResolve = resolve));
    const windowMs = TIMING.beat * TIMING.tapWindowBeats;
    const timeout = this.sleep(windowMs).then(() => 'timeout', () => 'aborted');
    const r = await Promise.race([done, timeout]);
    this.ui.setMoveButtons(this._tapSet(null), null);
    if (r === 'timeout') {
      this.successResolve = null;
      this.target = null;
      log('tap-timeout', { move: move.id });
      const dur = this.hoya.play(clipDemo(move, 1));
      await this.sleep(dur * 1000 + 300);
      return;
    }
    await this.sleep(Math.max(0, demoDuration(move) * 1000 - 600));
    await this.celebrate(move, r);
  }

  /** 따라 추기 버튼으로 보일 동작: 이번 판에 배운 것 + 지금 동작 */
  _tapSet(current) {
    const ids = [...(this.roundMoves || [])];
    if (current && !ids.includes(current)) ids.push(current);
    return ids;
  }

  /** 따라 추기 모드 버튼 */
  tapMove(id) {
    if (this.mode !== 'none' || !this.meShown) return;
    if (this.phase === 'choose' && this.choice && !this.choice.done) {
      this._choose(id, 'tap');
      return;
    }
    if (this.me.busy) return;
    this.me.play(clipDemo(MOVES[id]));
    log('tap', { move: id });
    if (this.phase === 'follow-tap' && this.target === id) this._succeed('tap', 0.6, {});
    else if (this.phase === 'show' && this.show && this.show.cue === id && !this.show.hit) this._showHit('tap', 0.6);
  }

  /* ---------- 2회차부터: 호야가 3개를 내밀고 아이가 몸으로 고른다 (기획서 §5) ---------- */

  _candidates(learned) {
    const open = openMoves(this.stars).filter((id) => id !== 'insa' && !learned.includes(id));
    const belt = beltOf(this.stars);
    // 지금 띠에서 새로 열린 동작은 첫 고르기에 꼭 넣는다
    const fresh = open.filter((id) => MOVES[id].belt === belt && belt > 0);
    const rest = shuffle(open.filter((id) => !fresh.includes(id)));
    return shuffle([...fresh, ...rest].slice(0, 3));
  }

  async offer(learned) {
    const cands = this._candidates(learned);
    if (cands.length === 1) return cands[0];
    this.choice = { cands, holds: new Map(cands.map((id) => [id, new HoldDetector()])), done: false };
    this.setPhase('choose', { offered: cands });
    this.ui.offer(cands);
    const chosen = new Promise((resolve) => (this.choice.resolve = resolve));
    const t0 = performance.now();
    const tok = this.token;
    // 고를 때까지 호야가 세 동작을 돌아가며 보여 준다 (말 없이, 카드가 같이 반짝)
    (async () => {
      let i = 0;
      while (this.choice && !this.choice.done && tok === this.token) {
        const id = cands[i % cands.length];
        this.ui.offerFocus(id);
        const dur = this.hoya.play(clipDemo(MOVES[id]));
        await this.sleep(dur * 1000 + 500);
        i++;
        if (performance.now() - t0 > TIMING.chooseWait && this.choice && !this.choice.done) this._choose(pick(cands), 'auto');
      }
    })().catch(() => {});
    const id = await chosen;
    this.ui.offer(null);
    return id;
  }

  _choose(id, how) {
    const c = this.choice;
    if (!c || c.done || !c.cands.includes(id)) return;
    c.done = true;
    log('choose', { move: id, how, offered: c.cands });
    this.ui.offerPicked(id);
    sfx('chime');
    this.stage.burst(this.stage.me.root.position.x, 1.4, 0.3, 0.4, MOVES[id].color);
    const r = c.resolve;
    this.choice = null;
    setTimeout(() => r(id), 900);
  }

  /* ---------- 음악 공연 ---------- */

  async performance(learned) {
    this.roundMoves = learned;
    this.setPhase('show-intro');
    this.ui.setMoveButtons([], null);
    this.say(LINES.showStart);
    await this.sleep(3400);
    // 막이 닫혔다가 조명과 함께 열린다
    this.stage.curtain(false, 0.8);
    await this.sleep(900);
    this.stage.showMode(true);
    this.stage.setFacing('show');
    this.stage.curtain(true, 1.6);
    await this.sleep(600);

    const slots = DEBUG.shortShow ? SHOW.shortSlots : SHOW.slots;
    const seq = Array.from({ length: slots }, (_, i) => learned[i % learned.length]);
    const t0 = this.music.start(this.themeId, 400);
    const spb = this.music.msPerBeat;
    this.show = { cue: null, hit: false, hold: new HoldDetector(SHOW.holdMs), hits: 0, slots };
    this.hoya.groove = 1;
    this.me.groove = this.mode === 'none' ? 1 : 0;
    // 마이크는 만세 기합을 볼 때만: 만세 마디, 또는 발견 레이어(공연 중 아무 때나 만세 → 파도타기)가 켜진 판
    mic.listen(this.discovery);
    this.setPhase('show', { stage: this.themeId, bpm: Math.round(60000 / spb), slots, seq });
    log('show-start', { t0: Math.round(t0), msPerBeat: Math.round(spb), slots });
    const baby = this.discovery && Math.random() < 0.5 ? 2 + Math.floor(Math.random() * Math.max(1, slots - 4)) : -1;
    const COUNT = [LINES.countOne, LINES.countTwo, LINES.countThree, LINES.countYap];
    try {
      for (let b = 0; b < SHOW.countIn; b++) {
        await this.sleepUntil(this.music.beatAt(b));
        this.stage.beat();
        this.music.tick();
        this.say(COUNT[b]);
        log('beat', { beat: b, count: true });
      }
      for (let s = 0; s < slots; s++) {
        const base = SHOW.countIn + s * SHOW.beatsPerSlot;
        const id = seq[s];
        const move = MOVES[id];
        for (let k = 0; k < SHOW.beatsPerSlot; k++) {
          await this.sleepUntil(this.music.beatAt(base + k));
          this.stage.beat();
          log('beat', { beat: base + k, slot: s });
          if (k === 0) {
            this.show.cue = id;
            this.show.hit = false;
            this.show.hold.reset();
            this.ui.showCue(move, this.mode === 'none');
            mic.listen(id === 'manse' || this.discovery);
            this.hoya.play(clipDemo(move));
            log('show-cue', { slot: s, move: id, beat: base });
            if (s === baby) {
              this.stage.babyJoin(true);
              log('discover', { kind: 'baby', slot: s });
            }
            if (baby >= 0 && s === baby + 3) this.stage.babyJoin(false);
          } else if (k === 4 && !this.show.hit) {
            // 놓쳐도 호야는 한 번 더 추고 그냥 지나간다
            this.hoya.play(clipDemo(move));
          } else if (k === SHOW.beatsPerSlot - 1) {
            if (!this.show.hit) log('show-miss', { slot: s, move: id });
            this.show.cue = null;
            this.ui.showCue(null);
          }
        }
      }
      await this.sleepUntil(this.music.beatAt(SHOW.countIn + slots * SHOW.beatsPerSlot));
    } finally {
      mic.listen(false);
      this.music.stop(1200);
      this.hoya.groove = 0;
      this.me.groove = 0;
      this.ui.showCue(null);
      if (baby >= 0 && this.stage.audience[0] && this.stage.audience[0].userData.dancing) this.stage.babyJoin(false);
    }
    const hits = this.show.hits;
    this.show = null;
    log('show-end', { hits, slots });
    // 공연 끝: 꽃가루 + 관객 박수
    this.setPhase('show-end');
    this.stage.confettiShower();
    this.stage.clap(true);
    sfx('chime');
    this.say(LINES.showEnd);
    this.hoya.play(clipClap(2.4));
    await this.sleep(3000);
    this.stage.clap(false);
    this.stage.showMode(false);
  }

  _showHit(how, size) {
    const sh = this.show;
    if (!sh || !sh.cue || sh.hit) return;
    sh.hit = true;
    sh.hits++;
    const move = MOVES[sh.cue];
    const loud = sh.cue === 'manse' ? this._kihap() : false;
    const flashed = this.stage.flash(move.color, loud ? 1.2 : 0.8);
    this.stage.cheer(move.color);
    this.stage.effect(move.fx, this.stage.me, loud ? 1 : Math.max(0.5, size), move.color);
    sfx('sparkle');
    log('show-hit', { move: sh.cue, how, size: Math.round(size * 100) / 100, loud, flashed, beat: Math.round(this.music.beatNow() * 10) / 10 });
  }

  /* ---------- 마무리: 막 앞 인사 → 별 → 한 번 더 / 쉬자 ---------- */

  async ending() {
    this.setPhase('ending-bow');
    this.ui.showMoveButtons(false);
    this.stage.curtain(false, 1.6);
    await this.sleep(1700);
    // 커튼콜: 막 앞으로 나와 마주 보고 인사
    this.curtainCall = true;
    this.stage.setFacing('face');
    await this.sleep(1200);
    this.endingBow = { hold: new HoldDetector(), done: false };
    this.hoya.play(clipBow(2.4));
    if (this.mode === 'none') this.me.play(clipBow(2.4));
    this.stage.effect('petals', this.stage.hoya, 0.6);
    await this.sleep(2600);
    this.endingBow = null;

    // 별 (공연 한 번에 별 하나 — 잘한 정도와 상관없음)
    this.setPhase('star');
    this.stage.setFacing('show');
    this.say(LINES.star);
    this.hoya.play(clipWave(1.6));
    await this.sleep(1600);
    this.stage.starToBelt(1.4);
    await this.sleep(1500);
    const saved = this.store.get('stages', []);
    const r = addStar(this.stars, saved);
    this.store.set('stars', r.stars);
    this.store.set('stages', r.stages);
    sfx('chime');
    log('star', { stars: r.stars, belt: r.belt, newBelt: r.newBelt, newStages: r.newStages, newMoves: r.newMoves });
    if (r.newBelt != null) {
      // 새 띠: 호야가 매 주는 연출 — 띠 색이 바뀌고 반짝
      this.applyBelt();
      setBelt(this.stage.me, BELTS[r.newBelt].color, 0);
      this.ui.belt(r.newBelt, 0, true);
      this.stage.burst(this.stage.me.root.position.x, 0.7, this.stage.me.root.position.z, 1, BELTS[r.newBelt].color);
      this.stage.burst(this.stage.hoya.root.position.x, 0.7, this.stage.hoya.root.position.z, 0.8, BELTS[r.newBelt].color);
      this.hoya.play(clipSurprise(1.2));
      this.say(LINES[BELT_LINE[r.newBelt]]);
      log('belt', { belt: r.newBelt });
      await this.sleep(3200);
    } else {
      this.applyBelt();
      this.ui.belt(beltOf(r.stars), starsOnBelt(r.stars), false, true);
      await this.sleep(1200);
    }
    if (r.newStages.length) {
      this.ui.newStage(r.newStages[0]);
      this.say(LINES.newStage);
      log('stage-open', { stages: r.newStages });
      await this.sleep(3000);
    }
    if (r.newMoves.length) {
      // §12에 새 동작 대사가 없어 그림(동작 카드)과 반짝이로만 알린다
      this.ui.newMove(r.newMoves[0]);
      sfx('sparkle');
      log('move-open', { moves: r.newMoves });
      await this.sleep(2400);
    }

    this.setPhase('ending');
    this.hoya.play(clipBow());
    if (this.mode === 'none') this.me.play(clipBow());
    this.say(LINES.ending);
    await this.sleep(2600);
    const restFirst = this.sessionRounds >= REST_FIRST_AFTER;
    log('ending-shown', { restFirst, rounds: this.sessionRounds });
    this.ui.ending({
      restFirst,
      onAgain: () => {
        stopSpeech();
        log('again', {});
        this.curtainCall = false;
        this.stage.curtain(true, 1.2);
        this.run(this.mode);
      },
      onRest: () => {
        this.say(LINES.rest);
        log('rest', {});
        this.sleep(3200).then(() => this.ui.goLobby(), () => {});
      },
    });
  }
}
