/**
 * 소리: 음성은 공통 KidsTTS(사전 생성 음성 없으면 Web Speech 폴백), 효과음은 KidsKit.sound 프리셋,
 * 공연 음악(music.js)과 마이크 음량은 이 파일의 AudioContext 하나를 쓴다.
 * 음소거는 KidsKit.sound.isMuted() 하나를 따른다(소리 버튼과 연동).
 */
const KK = window.KidsKit;

export function muted() {
  return !!(KK && KK.sound.isMuted());
}

export function speak(text) {
  if (!window.KidsTTS || muted()) return;
  try {
    window.KidsTTS.speak(text);
  } catch (e) {
    /* noop: 자막만으로도 진행된다 */
  }
}

export function stopSpeech() {
  try {
    if (window.KidsTTS) window.KidsTTS.cancel();
  } catch (e) {
    /* noop */
  }
}

export function sfx(preset) {
  if (!KK || muted()) return;
  try {
    KK.sound.play(preset);
  } catch (e) {
    /* noop */
  }
}

/* ---------- AudioContext (음악·마이크) ---------- */

let ctx = null;

/** 사용자 제스처 안에서 부른다 (iOS Safari 오디오 해제) */
export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

export function audioCtx() {
  return ctx;
}

/* ---------- 마이크 음량 (기합 소리) ----------
 * 만세 기합을 판정할 때만 듣는다: 그 밖에는 트랙을 꺼 둔다(track.enabled = false).
 * 음량(RMS)만 재고 소리를 녹음·저장·전송하지 않는다. 분석기는 스피커에 연결하지 않는다.
 */
export const mic = {
  track: null,
  analyser: null,
  buf: null,
  history: [],
  listening: false,
  /** 기합으로 칠 음량 (RMS 0~1) */
  threshold: 0.06,

  attach(stream) {
    const c = ctx;
    const track = stream && stream.getAudioTracks()[0];
    if (!c || !track) return false;
    try {
      const src = c.createMediaStreamSource(new MediaStream([track]));
      const an = c.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      this.analyser = an;
      this.buf = new Float32Array(an.fftSize);
      this.track = track;
      track.enabled = false;
      return true;
    } catch (e) {
      console.warn('[tkd] mic attach failed', e && e.message);
      return false;
    }
  },

  get available() {
    return !!this.analyser;
  },

  listen(on) {
    if (!this.track) return;
    this.listening = !!on;
    this.track.enabled = !!on;
    if (!on) this.history.length = 0;
  },

  /** 렌더 프레임마다: 듣는 중일 때만 음량을 잰다 */
  poll(nowMs) {
    if (!this.listening || !this.analyser) return;
    this.analyser.getFloatTimeDomainData(this.buf);
    let s = 0;
    for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(s / this.buf.length);
    this.history.push([nowMs, rms]);
    while (this.history.length && nowMs - this.history[0][0] > 2000) this.history.shift();
  },

  /** 최근 ms 동안 가장 큰 음량 */
  peak(nowMs, ms = 1500) {
    let m = 0;
    for (const [t, v] of this.history) if (nowMs - t <= ms && v > m) m = v;
    return m;
  },

  stop() {
    if (this.track) this.track.stop();
    this.track = null;
    this.analyser = null;
    this.listening = false;
  },
};
