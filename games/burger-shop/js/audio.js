/**
 * 소리: CC0 녹음 샘플(audio/*.m4a, Kenney — audio/CREDITS.md) + 합성음 + KidsKit.sound 프리셋 + TTS.
 *  - 녹음: 쟁반 밀기 · 카메라 찰칵 · 셔터 걸쇠 · 소금 흔들기 · 종이 봉투 · 컵 놓기 · 발소리 · 코끼리 쿵
 *  - 합성(필터·엔벨로프): 지글지글 루프 · 튀김 보글보글 루프 · 음료 차오름 루프 · 셔터 드르륵 · 톡·뽁·휙 등 짧은 UI음
 * 샘플은 같은 출처(로컬)에서만 받는다(런타임 외부 요청 0). 아직 안 왔거나 실패하면 합성음으로 대신한다.
 * 음소거는 KidsKit.sound.isMuted() 하나를 따른다(소리 버튼과 연동).
 */

const KK = window.KidsKit;
const SAMPLE_URL = new URL('../audio/', import.meta.url);
const SAMPLES = ['slide', 'camera', 'latch', 'salt', 'bag', 'cup', 'step', 'step2', 'thump'];

let ctx = null;
let master = null;
let noiseBuf = null;
const loops = {};
const buffers = {};

function muted() {
  return !!(KK && KK.sound.isMuted());
}

/** 첫 사용자 제스처("가게 열기")에서 호출 */
export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      // 부드러운 리미터: 여러 소리가 겹쳐도 귀 따갑지 않게
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      master.connect(comp).connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      loadSamples();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch (e) {
    ctx = null;
  }
}

function loadSamples() {
  for (const name of SAMPLES) {
    fetch(new URL(name + '.m4a', SAMPLE_URL))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
      .then((buf) => (buffers[name] = buf))
      .catch(() => {
        /* 합성음으로 대체 */
      });
  }
}

function ready() {
  return ctx && !muted();
}

/** 녹음 샘플 재생. 없으면 false */
function sample(name, { gain = 0.8, rate = 1, delay = 0 } = {}) {
  const b = buffers[name];
  if (!b) return false;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(master);
  src.start(ctx.currentTime + delay);
  return true;
}

function env(g, t0, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

function tone(type, f0, f1, dur, peak = 0.2, delay = 0) {
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  env(g, t0, 0.006, peak, dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur, { type = 'bandpass', f0 = 1200, f1 = f0, q = 1, peak = 0.2, attack = 0.005, delay = 0 } = {}) {
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t0);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  const g = ctx.createGain();
  env(g, t0, attack, peak, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0, Math.random() * 1.5);
  src.stop(t0 + attack + dur + 0.05);
  return { f, g };
}

const SFX = {
  /** 재료 착지: 말랑한 톡 */
  tok() {
    tone('sine', 420, 190, 0.11, 0.32);
    noise(0.03, { f0: 2400, q: 0.8, peak: 0.06 });
  },
  /** 뽁 (통에서 꺼냄) */
  pop() {
    tone('sine', 300, 880, 0.07, 0.22);
  },
  /** 휙 (날아감) */
  whoosh() {
    noise(0.26, { f0: 500, f1: 2600, q: 0.9, peak: 0.07, attack: 0.08 });
  },
  /** 아무것도 아닌 곳을 만져도 작은 반응 */
  tick() {
    tone('triangle', 980, 760, 0.05, 0.08);
  },
  /** 지금은 쓸 수 없는 통: 고무공 통 */
  boing() {
    tone('sine', 220, 330, 0.16, 0.16);
  },
  /** 치익 (생패티가 그릴에 닿음): 고역 노이즈 + 짧은 튐 */
  sss() {
    noise(0.75, { type: 'highpass', f0: 4200, f1: 2600, q: 0.6, peak: 0.16, attack: 0.008 });
    noise(0.12, { type: 'bandpass', f0: 6000, q: 2, peak: 0.08, delay: 0.05 });
  },
  /** 뒤집기 */
  flip() {
    noise(0.22, { f0: 700, f1: 2200, q: 1.2, peak: 0.09, attack: 0.04 });
    tone('sine', 360, 160, 0.12, 0.26, 0.3);
  },
  /** 셔터 드르륵 (골판 셔터가 굴러감: 띠 노이즈 + 26Hz 떨림) → 끝에 걸쇠(녹음) */
  shutter() {
    const dur = 1.0;
    const { g } = noise(dur, { f0: 700, f1: 1300, q: 1.6, peak: 0.13, attack: 0.06 });
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 24;
    lg.gain.value = 0.09;
    lfo.connect(lg).connect(g.gain);
    lfo.start();
    lfo.stop(ctx.currentTime + dur + 0.1);
    noise(dur * 0.9, { type: 'lowpass', f0: 260, f1: 180, q: 0.7, peak: 0.08, attack: 0.1 });
    if (!sample('latch', { gain: 0.5, delay: dur * 0.95 })) tone('sine', 220, 140, 0.08, 0.15, dur);
  },
  /** 카메라 찰칵 (녹음 기계음 + 짧은 셔터 노이즈) */
  click() {
    if (!sample('camera', { gain: 0.9 })) {
      noise(0.03, { type: 'highpass', f0: 2500, q: 0.7, peak: 0.35 });
      noise(0.05, { type: 'bandpass', f0: 1600, q: 1.5, peak: 0.3, delay: 0.09 });
    }
    tone('square', 1800, 1200, 0.02, 0.04, 0.09);
  },
  /** 냠 (한입) */
  chomp() {
    noise(0.12, { type: 'lowpass', f0: 900, f1: 300, q: 1, peak: 0.3, attack: 0.01 });
    tone('sine', 180, 120, 0.1, 0.15, 0.02);
  },
  /** 오물오물 (토끼) */
  nibble() {
    noise(0.05, { type: 'bandpass', f0: 1800, q: 2, peak: 0.14 });
  },
  /** 소스 쭉 */
  squeeze() {
    noise(0.16, { type: 'lowpass', f0: 700, f1: 420, q: 4, peak: 0.12, attack: 0.02 });
  },
  /** 쟁반 밀기 (녹음) */
  slide() {
    if (!sample('slide', { gain: 0.9 })) noise(0.5, { f0: 380, f1: 900, q: 0.8, peak: 0.12, attack: 0.04 });
  },
  /** 발소리 (녹음, 살짝 높게 = 작은 발) */
  step() {
    if (!sample(Math.random() < 0.5 ? 'step' : 'step2', { gain: 0.35, rate: 1.25 + Math.random() * 0.15 })) tone('sine', 150, 90, 0.07, 0.12);
  },
  /** 코끼리 쿵 (낮게) */
  thump() {
    if (!sample('thump', { gain: 0.45, rate: 0.85 })) tone('sine', 110, 60, 0.12, 0.2);
  },
  /** 셔터 플래시 (반짝) */
  flash() {
    tone('sine', 1760, 2400, 0.18, 0.08);
  },
  /** 퐁당 (바구니가 통에 들어감): 낮은 뽀글 + 물방울 */
  plop() {
    tone('sine', 520, 160, 0.16, 0.28);
    tone('sine', 900, 380, 0.08, 0.1, 0.06);
    noise(0.3, { type: 'lowpass', f0: 1400, f1: 500, q: 2, peak: 0.08, attack: 0.02 });
  },
  /** 톡 올라옴 */
  ding() {
    tone('sine', 880, 1320, 0.12, 0.18);
    tone('sine', 1320, 1760, 0.16, 0.12, 0.09);
  },
  /** 소금 흔들기 (녹음) */
  salt() {
    if (!sample('salt', { gain: 0.55, rate: 1.4 })) noise(0.25, { type: 'highpass', f0: 5000, q: 0.5, peak: 0.1 });
  },
  /** 종이 봉투 (녹음) */
  bag() {
    if (!sample('bag', { gain: 0.6 })) noise(0.3, { type: 'bandpass', f0: 2600, q: 0.8, peak: 0.1 });
  },
  /** 컵 놓기 (녹음) */
  cup() {
    if (!sample('cup', { gain: 0.55, rate: 1.2 })) tone('triangle', 640, 420, 0.06, 0.12);
  },
  /** 뚜껑 톡 */
  lid() {
    tone('sine', 700, 1100, 0.06, 0.18);
  },
  /** 골골 (고양이): 낮은 떨림 */
  purr() {
    const { g } = noise(0.9, { type: 'lowpass', f0: 220, f1: 180, q: 1.2, peak: 0.16, attack: 0.08 });
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 24;
    lg.gain.value = 0.1;
    lfo.connect(lg).connect(g.gain);
    lfo.start();
    lfo.stop(ctx.currentTime + 1);
  },
  /** 슈룹 (음료 마시기) */
  slurp() {
    noise(0.35, { type: 'bandpass', f0: 600, f1: 1400, q: 3, peak: 0.12, attack: 0.03 });
  },
};

const KIT = { sparkle: 1, chime: 1 };

export function sfx(name) {
  if (muted()) return;
  if (KIT[name]) {
    try {
      KK.sound.play(name);
    } catch (e) {
      /* noop */
    }
    return;
  }
  if (!ready() || !SFX[name]) return;
  try {
    SFX[name]();
  } catch (e) {
    /* 소리 실패는 무시 */
  }
}

/* ---------- 루프 (지글 · 보글 · 졸졸) : 미리 구운 버퍼를 반복, 세기만 조절 ---------- */

function makeLoop(name, build, filters) {
  const len = Math.floor(ctx.sampleRate * 2);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  build(b.getChannelData(0), ctx.sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.loop = true;
  let node = src;
  for (const f of filters) {
    const bq = ctx.createBiquadFilter();
    bq.type = f[0];
    bq.frequency.value = f[1];
    if (f[2]) bq.Q.value = f[2];
    node.connect(bq);
    node = bq;
  }
  const g = ctx.createGain();
  g.gain.value = 0;
  node.connect(g).connect(master);
  src.start();
  loops[name] = { g, level: 0 };
  return loops[name];
}

/** 지글: 고역 쉬익 + 드문드문 튀는 소리(크랙클) */
function buildSizzle(d) {
  const len = d.length;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    lp += (w - lp) * 0.6;
    d[i] = (w - lp) * 0.3;
  }
  for (let k = 0; k < 220; k++) {
    const at = Math.floor(Math.random() * (len - 600));
    const amp = 0.3 + Math.random() * 0.8;
    const dec = 20 + Math.random() * 60;
    for (let j = 0; j < 500; j++) d[at + j] += (Math.random() * 2 - 1) * amp * Math.exp(-j / dec);
  }
}

/** 보글: 낮은 거품 '뽀록' (짧은 사인 처프)들이 불규칙하게 */
function buildBubble(d, sr) {
  const len = d.length;
  for (let k = 0; k < 90; k++) {
    const at = Math.floor(Math.random() * (len - sr * 0.06));
    const f0 = 260 + Math.random() * 520;
    const dur = Math.floor(sr * (0.025 + Math.random() * 0.03));
    const amp = 0.25 + Math.random() * 0.35;
    let ph = 0;
    for (let j = 0; j < dur; j++) {
      const t = j / dur;
      ph += (2 * Math.PI * f0 * (1 + t * 0.9)) / sr;
      d[at + j] += Math.sin(ph) * amp * Math.sin(Math.PI * t) * (1 - t);
    }
  }
  for (let i = 0; i < len; i++) d[i] += (Math.random() * 2 - 1) * 0.02;
}

/** 졸졸: 물줄기 노이즈 (공명은 필터로, 차오를수록 음높이↑) */
function buildPour(d) {
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    lp += (w - lp) * 0.3;
    d[i] = lp * 0.9 + w * 0.08;
  }
}

function setLoop(name, level, scale, build, filters) {
  if (!ctx) return;
  try {
    const L = loops[name] || makeLoop(name, build, filters);
    const target = muted() ? 0 : Math.max(0, Math.min(1, level)) * scale;
    if (Math.abs(target - L.level) > 0.002) {
      L.g.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      L.level = target;
    }
    return L;
  } catch (e) {
    return null;
  }
}

/** 지글지글 루프: level 0~1 (매 프레임 호출 가능) */
export function sizzleLevel(level) {
  setLoop('sizzle', level, 0.17, buildSizzle, [['highpass', 2000], ['lowpass', 9500]]);
}

/** 튀김 보글보글 루프 */
export function fryLevel(level) {
  setLoop('fry', level, 0.35, buildBubble, [['lowpass', 2400], ['highpass', 140]]);
}

/** 음료 차오름 루프: level 0/1, fill 0~1 → 공명 음높이가 올라감(컵이 차는 소리) */
export function pourLevel(level, fill = 0) {
  setLoop('pour', level, 0.22, buildPour, [['bandpass', 650, 5], ['lowpass', 3000]]);
  // 컵이 차오를수록 높아지는 '꿀렁' 톤 (10단계)
  if (!ctx || !loops.pour || muted()) return;
  const step = Math.floor(fill * 10);
  if (level > 0 && step !== pourStep) {
    pourStep = step;
    try {
      tone('sine', 300 + fill * 700, 340 + fill * 760, 0.09, 0.07);
    } catch (e) {
      /* noop */
    }
  }
  if (level <= 0) pourStep = -1;
}
let pourStep = -1;

/** 모든 루프 끄기 (장면 전환·엔딩) */
export function stopLoops() {
  sizzleLevel(0);
  if (loops.fry) fryLevel(0);
  if (loops.pour) pourLevel(0);
}

/* ---------- TTS: 공통 KidsTTS (docs/tts.md — 사전 생성 음성, 없으면 Web Speech 폴백) ---------- */

/** 말하기. TTS가 없거나 실패해도 게임은 말풍선 그림만으로 진행된다 */
export function speak(text) {
  if (!window.KidsTTS || muted()) return;
  const ua = navigator.userActivation;
  if (ua && !ua.hasBeenActive) return;
  try {
    window.KidsTTS.speak(text);
  } catch (e) {
    /* noop */
  }
}

export function stopSpeech() {
  try {
    if (window.KidsTTS) window.KidsTTS.cancel();
  } catch (e) {
    /* noop */
  }
}

/** 대사 길이에 맞춘 말풍선 유지 시간(초, 배속 전) */
export function lineDuration(text) {
  return Math.max(1.7, text.length * 0.14 + 0.9);
}
