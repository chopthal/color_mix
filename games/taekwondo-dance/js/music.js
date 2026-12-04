/**
 * 공연 음악: WebAudio로 박자 단위 합성 (기획서 §7-A 사운드 — 박자를 코드가 알아서 공연 동작과 정확히 맞는다).
 * 무대마다 다른 곡(빠르기·음계·악기·북 패턴). 외부 음원 파일 없음 → 라이선스 걱정 없음.
 *
 * 박자 시계: start() 때 AudioContext 시각과 performance.now() 시각을 한 번 맞춰 두고,
 * 게임은 beatAt(n)(performance.now 기준 ms)으로 박자를 기다린다. AudioContext가 없거나 멈춰 있어도 시계는 돈다(소리만 없음).
 */
import { audioCtx, muted } from './audio.js';

/** 음계 (반음 간격) */
const MAJOR_PENTA = [0, 2, 4, 7, 9];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/**
 * 곡: melody = 4마디 × 8분음표 8칸 (음계 칸 번호, null = 쉼, 음계 길이를 넘으면 한 옥타브 위)
 *      bass  = 마디마다 근음(음계 칸) · drums = 한 마디 8칸 [k]ick [s]nare [h]at [-]쉼
 */
export const SONGS = {
  dojang: {
    bpm: 100,
    root: 60,
    scale: MAJOR_PENTA,
    lead: 'square',
    melody: [
      0, null, 2, null, 4, 3, 4, null,
      5, null, 4, 2, 3, null, null, null,
      4, null, 3, 2, 3, null, 4, 5,
      7, null, 5, null, 4, null, null, null,
    ],
    bass: [0, 3, 4, 0],
    drums: 'k-h-shk-hks-h-sh',
  },
  cherry: {
    bpm: 92,
    root: 65,
    scale: MAJOR,
    lead: 'flute',
    melody: [
      4, null, 3, 2, 1, null, 2, null,
      4, null, 5, 4, 2, null, null, null,
      2, 3, 4, null, 6, null, 5, 4,
      3, null, 1, null, 0, null, null, null,
    ],
    bass: [0, 3, 1, 4],
    drums: 'k---s-h-k-h-s-h-',
  },
  beach: {
    bpm: 108,
    root: 67,
    scale: MAJOR_PENTA,
    lead: 'marimba',
    melody: [
      0, 2, 4, 2, 5, 4, 2, null,
      3, 4, 5, 4, 3, 2, 0, null,
      0, 2, 4, 5, 7, 5, 4, 2,
      3, null, 2, null, 0, null, null, null,
    ],
    bass: [0, 2, 3, 0],
    drums: 'k-hhs-hhk-hhs-hh',
  },
  night: {
    bpm: 88,
    root: 57,
    scale: [0, 3, 5, 7, 10],
    lead: 'bell',
    melody: [
      4, null, null, 3, 2, null, 3, null,
      5, null, 4, null, 2, null, null, null,
      2, null, 3, 4, 5, null, 7, null,
      6, null, 5, null, 4, null, null, null,
    ],
    bass: [0, 3, 2, 0],
    drums: 'k---h---s---h-h-',
  },
};

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function noteMidi(song, idx) {
  const n = song.scale.length;
  const oct = Math.floor(idx / n);
  return song.root + song.scale[((idx % n) + n) % n] + 12 * oct;
}

export class Music {
  constructor() {
    this.ctx = null;
    this.running = false;
    this.timer = 0;
  }

  /** stageId 곡을 지금부터 leadMs 뒤 0번 박자로 시작. 반환: 0번 박자의 performance.now 시각 */
  start(stageId, leadMs = 300) {
    this.stop();
    this.song = SONGS[stageId] || SONGS.dojang;
    this.spb = 60 / this.song.bpm;
    this.t0Perf = performance.now() + leadMs;
    this.ctx = audioCtx();
    this.running = true;
    if (this.ctx) {
      const c = this.ctx;
      if (c.state === 'suspended') c.resume().catch(() => {});
      this.t0Ctx = c.currentTime + leadMs / 1000;
      this.master = c.createGain();
      this.master.gain.value = muted() ? 0 : 0.22;
      this.master.connect(c.destination);
      if (!this.noise) {
        const len = Math.floor(c.sampleRate * 0.4);
        this.noise = c.createBuffer(1, len, c.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      this.step = 0; // 8분음표 칸
      this.timer = setInterval(() => this._pump(), 25);
      this._pump();
    }
    return this.t0Perf;
  }

  get msPerBeat() {
    return this.spb * 1000;
  }

  /** n번 박자의 performance.now 시각 */
  beatAt(n) {
    return this.t0Perf + n * this.spb * 1000;
  }

  /** 지금이 몇 번째 박자인지 (소수) */
  beatNow() {
    return (performance.now() - this.t0Perf) / (this.spb * 1000);
  }

  stop(fadeMs = 0) {
    this.running = false;
    clearInterval(this.timer);
    this.timer = 0;
    if (this.master && this.ctx) {
      const g = this.master.gain;
      const t = this.ctx.currentTime;
      try {
        g.cancelScheduledValues(t);
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(0, t + Math.max(0.02, fadeMs / 1000));
      } catch (e) {
        /* noop */
      }
      const m = this.master;
      setTimeout(() => m.disconnect(), fadeMs + 200);
      this.master = null;
    }
  }

  _pump() {
    if (!this.running || !this.ctx || !this.master) return;
    const c = this.ctx;
    this.master.gain.value = muted() ? 0 : 0.22;
    const eighth = this.spb / 2;
    for (;;) {
      const t = this.t0Ctx + this.step * eighth;
      if (t > c.currentTime + 0.15) break;
      if (t >= c.currentTime - 0.02) this._playStep(this.step, t, eighth);
      this.step++;
    }
  }

  _playStep(step, t, eighth) {
    const s = this.song;
    const bar = Math.floor(step / 8) % 4;
    const i = step % 32;
    // 북 (16칸 패턴을 8분음표마다 한 칸씩 → 두 마디에 한 바퀴)
    const d = s.drums[step % s.drums.length];
    if (d === 'k') this._kick(t);
    else if (d === 's') this._snare(t);
    else if (d === 'h') this._hat(t);
    // 베이스: 박마다
    if (step % 2 === 0) this._bass(midiHz(noteMidi(s, s.bass[bar]) - 24), t, eighth * 1.6);
    // 멜로디
    const n = s.melody[i];
    if (n != null) {
      let len = eighth;
      for (let k = i + 1; k < 32 && s.melody[k] == null && len < eighth * 3; k++) len += eighth;
      this._lead(s.lead, midiHz(noteMidi(s, n)), t, len * 0.9);
    }
  }

  _env(t, peak, attack, dur) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master);
    return g;
  }

  _osc(type, freq, t, dur, dest) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  _lead(kind, f, t, dur) {
    if (kind === 'square') {
      const g = this._env(t, 0.18, 0.01, dur);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2200;
      lp.connect(g);
      this._osc('square', f, t, dur, lp);
    } else if (kind === 'flute') {
      const g = this._env(t, 0.32, 0.05, dur + 0.1);
      const o = this._osc('sine', f, t, dur + 0.1, g);
      const lfo = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      lfo.frequency.value = 5.5;
      lg.gain.value = f * 0.008;
      lfo.connect(lg);
      lg.connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.15);
      this._osc('triangle', f * 2, t, dur, this._env(t, 0.04, 0.05, dur));
    } else if (kind === 'marimba') {
      const g = this._env(t, 0.36, 0.005, 0.35);
      this._osc('sine', f, t, 0.35, g);
      this._osc('sine', f * 4, t, 0.08, this._env(t, 0.08, 0.002, 0.08));
    } else {
      // bell: 사인 + 비정수 배음, 길게 울림
      this._osc('sine', f, t, 1.2, this._env(t, 0.28, 0.005, 1.2));
      this._osc('sine', f * 2.76, t, 0.5, this._env(t, 0.06, 0.003, 0.5));
    }
  }

  _bass(f, t, dur) {
    this._osc('triangle', f, t, dur, this._env(t, 0.3, 0.01, dur));
  }

  _kick(t) {
    const g = this._env(t, 0.5, 0.004, 0.18);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.14);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.2);
  }

  _noise(t, dur, type, freq, peak) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    src.connect(f);
    f.connect(this._env(t, peak, 0.003, dur));
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  _snare(t) {
    this._noise(t, 0.16, 'bandpass', 1800, 0.22);
  }

  _hat(t) {
    this._noise(t, 0.05, 'highpass', 7000, 0.08);
  }

  /** 구령 박자의 딱 소리 */
  tick(t = null) {
    if (!this.ctx || !this.master) return;
    const tt = t == null ? this.ctx.currentTime : t;
    this._osc('square', 1320, tt, 0.05, this._env(tt, 0.12, 0.002, 0.05));
  }
}
