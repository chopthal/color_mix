/**
 * 한 판 흐름 (슬라이스): 무대 서기 → 호야 인사 → 동작 3개(시범 두 번 → 따라 하기 → 성공) → 마무리.
 * 카메라 모드(실제 카메라 또는 ?fakePose 재생)와 따라 추기 모드(카메라 거부·미지원)를 같은 흐름으로 돈다.
 * 판정 이벤트는 콘솔에 `[tkd] {json}` 한 줄로 남긴다 (E2E 판정 근거).
 */
import { MOVES, REST, SLICE_ORDER, mirrorPose, lerpPose, demoPoseAt, demoDuration, LIMBS } from './moves.js';
import { analyze, LandmarkSmoother } from './pose.js';
import { matchMove, HoldDetector } from './judge.js';
import { applyPose, setOpacity } from './rig.js';
import { LINES } from './lines.js';
import { TIMING } from './config.js';
import { speak, sfx, stopSpeech } from './audio.js';

export function log(ev, data = {}) {
  console.info('[tkd] ' + JSON.stringify({ ev, t: Math.round(performance.now()), ...data }));
}

class Aborted extends Error {}

const clone = (p) => lerpPose(p, p, 0);

/* ---------- 캐릭터 동작(clip) — 자세는 아이 기준 좌우, 화면에는 mirrorPose로 ---------- */

function clipDemo(move, slow = 1) {
  return { dur: demoDuration(move, slow), at: (t) => demoPoseAt(move, t, slow) };
}

function clipWave(dur = 2.2) {
  return {
    dur,
    at: (t) => {
      const p = clone(REST);
      const k = Math.min(1, t / 0.3, (dur - t) / 0.3);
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
      const k = Math.min(1, t / 0.25, (dur - t) / 0.25);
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
      const k = Math.min(1, t / 0.5, (dur - t) / 0.5);
      p.bow = 38 * Math.max(0, k);
      return p;
    },
  };
}

/** 캐릭터 하나의 자세 구동: clip 재생 / 거울(추적) / 쉬기 + 부드러운 보간 */
class Driver {
  constructor(rig) {
    this.rig = rig;
    this.pose = clone(REST);
    this.clip = null;
    this.mirror = null; // { pose, limbs } — 아이의 자세(아이 기준 좌우)
  }
  play(clip) {
    this.clip = { ...clip, t: 0 };
    return clip.dur;
  }
  update(dt, tSec) {
    let target;
    let rate = 14;
    const rates = {};
    if (this.clip) {
      this.clip.t += dt;
      target = mirrorPose(this.clip.at(this.clip.t));
      if (this.clip.t >= this.clip.dur) this.clip = null;
    } else if (this.mirror) {
      // 거울: 아이의 오른팔 → 화면에서 같은 쪽(= 마주 보는 '나'의 왼팔). 안 잡힌 관절은 쉬는 자세로 천천히
      const shown = mirrorPose(this.mirror.pose);
      const vis = { armL: this.mirror.limbs.armR, armR: this.mirror.limbs.armL, legL: this.mirror.limbs.legR, legR: this.mirror.limbs.legL };
      target = clone(REST);
      for (const l of LIMBS) {
        if (vis[l]) {
          target[l] = { ...shown[l] };
          rates[l] = 18;
        } else rates[l] = 4;
      }
      target.bow = Math.max(-10, Math.min(60, shown.bow || 0));
    } else {
      // 추적이 끊긴 '나'는 쉬는 자세로 천천히 돌아간다
      if (this.slowRest) rate = 4;
      target = clone(REST);
      const breathe = Math.sin(tSec * 2.2);
      target.armL.raise += 3 * breathe;
      target.armR.raise += 3 * breathe;
    }
    const k = (r) => 1 - Math.exp(-dt * r);
    this.pose.bow += (target.bow - this.pose.bow) * k(rate);
    for (const l of LIMBS) {
      const kk = k(rates[l] || rate);
      for (const key of ['raise', 'fwd', 'bend']) this.pose[l][key] += (target[l][key] - this.pose[l][key]) * kk;
    }
    applyPose(this.rig, this.pose);
  }
}

export class Game {
  constructor({ stage, ui, store }) {
    this.stage = stage;
    this.ui = ui;
    this.store = store;
    this.hoya = new Driver(stage.hoya);
    this.me = new Driver(stage.me);
    this.me.slowRest = true;
    this.mode = null; // 'camera' | 'none'
    this.phase = 'idle';
    this.token = 0;
    this.smoother = new LandmarkSmoother();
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
  }

  /* ---------- 공통 도구 ---------- */

  sleep(ms) {
    const tok = this.token;
    return new Promise((resolve, reject) => {
      setTimeout(() => (tok === this.token ? resolve() : reject(new Aborted())), ms);
    });
  }

  say(text) {
    speak(text);
    this.ui.caption(text);
  }

  setPhase(phase, data = {}) {
    this.phase = phase;
    log('phase', { phase, mode: this.mode, ...data });
  }

  /* ---------- 인식 결과 (인식 속도로 호출, 렌더와 별개) ---------- */

  onPose({ image, world, tMs }) {
    if (!image) {
      this.smoother.reset();
      this.analysis = null;
      this._setBody('none');
    } else {
      const ts = tMs / 1000;
      const lm = this.smoother.smooth(image, 'i', ts);
      const wl = this.smoother.smooth(world, 'w', ts);
      this.analysis = analyze(lm, wl);
      this._setBody(this.analysis.body);
    }
    const a = this.analysis;
    this.me.mirror = a && a.pose ? { pose: a.pose, limbs: a.limbs } : null;

    if (this.phase === 'follow' && this.target && this.successResolve) {
      const m = a && a.pose ? matchMove(this.target, a.pose, a.limbs) : null;
      const hit = this.hold.update(m, tMs);
      if (hit) this._succeed('pose', hit.size, { side: m.side, heldMs: Math.round(hit.heldMs) });
    }
  }

  _setBody(body) {
    if (body === this.body) return;
    this.body = body;
    this.bodySince = performance.now();
    log('body', { body });
  }

  /* ---------- 렌더 프레임마다 ---------- */

  update(dt, tSec) {
    const camera = this.mode === 'camera';
    const st = this.stage;
    if (camera) {
      const full = this.body === 'full';
      st.matGlow = !full && this.phase !== 'ending';
      st.arrow.visible = this.body === 'partial';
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
      if (mode === 'camera') await this.standby();
      else await this.fallbackIntro();
      await this.greet();
      for (const id of SLICE_ORDER) await this.teach(id);
      await this.ending();
    } catch (e) {
      if (!(e instanceof Aborted)) {
        console.error(e);
        log('error', { message: String(e && e.message) });
      }
    }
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
    this._popMe();
    this.stage.burst(this.stage.me.root.position.x, 0.8, 0.3, 0.4);
    await this.sleep(700);
  }

  async fallbackIntro() {
    this.setPhase('no-camera');
    await this.ui.waitGuardian(TIMING.guardianAutoClose);
    this._popMe();
    this.say(LINES.noCamera);
    this.ui.showMoveButtons(true);
    await this.sleep(4200);
  }

  async greet() {
    this.setPhase('greet');
    const revisit = !!this.store.get('visited', false);
    this.store.set('visited', true);
    this.hoya.play(clipWave());
    this.say(revisit ? LINES.revisit : LINES.hello);
    await this.sleep(TIMING.greet);
  }

  async demoOnce(move, slow, line) {
    if (line) this.say(line);
    this.ui.moveLabel(move.label);
    const dur = this.hoya.play(clipDemo(move, slow));
    await this.sleep(dur * 1000 + 450);
  }

  async teach(id) {
    const move = MOVES[id];
    this.setPhase('demo', { move: id });
    await this.demoOnce(move, 1, LINES[move.line]);
    await this.demoOnce(move, 1, LINES.countTwo);
    if (this.mode === 'camera') await this.followPose(move);
    else await this.followTap(move);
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
    const big = how === 'pose' && size >= 0.75;
    log('success', { move, how, size: Math.round(size * 100) / 100, big, ...extra });
    resolve({ how, size, big });
  }

  async celebrate(move, { how, big }) {
    this.setPhase('success', { move: move.id, how });
    const st = this.stage;
    st.burst(st.me.root.position.x, 1.0, 0.3, big ? 1 : 0.55);
    sfx('sparkle');
    this.hoya.play(clipClap());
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
    this.ui.highlightMove(move.id);
    const done = new Promise((resolve) => (this.successResolve = resolve));
    const windowMs = TIMING.beat * TIMING.tapWindowBeats;
    const timeout = this.sleep(windowMs).then(() => 'timeout', () => 'aborted');
    const r = await Promise.race([done, timeout]);
    this.ui.highlightMove(null);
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

  /** 따라 추기 모드 버튼 */
  tapMove(id) {
    if (this.mode !== 'none' || !this.meShown) return;
    if (this.me.clip) return;
    this.me.play(clipDemo(MOVES[id]));
    log('tap', { move: id });
    if (this.phase === 'follow-tap' && this.target === id) this._succeed('tap', 0.6, {});
  }

  async ending() {
    this.setPhase('ending');
    this.ui.showMoveButtons(false);
    this.hoya.play(clipBow());
    if (this.mode === 'none') this.me.play(clipBow());
    this.say(LINES.ending);
    await this.sleep(2600);
    log('ending-shown', {});
    this.ui.ending({
      onAgain: () => {
        stopSpeech();
        log('again', {});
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
