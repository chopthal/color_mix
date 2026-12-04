/**
 * 관절 좌표 공급원.
 *   CameraSource — 전면 카메라 + MediaPipe Pose Landmarker (vendor/mediapipe, 로컬 파일만).
 *                  인식은 렌더 루프와 따로 돈다: 새 비디오 프레임이 올 때만(requestVideoFrameCallback,
 *                  없으면 33ms 타이머) detectForVideo 한 번, 결과는 최신 것 하나만 넘긴다.
 *                  GPU delegate 먼저, 실패하면 CPU.
 *   FakeSource   — 테스트 모드(?fakePose=<이름>). 카메라·MediaPipe를 아예 켜지 않고
 *                  tools/taekwondo/fixtures/<이름>.json 의 clip(합성 관절 좌표)을 30fps로 재생한다.
 *                  어떤 clip을 틀지는 바깥(E2E 스크립트)이 window.__tkdFake.play(name)으로 정한다.
 * 둘 다 onResult({ image, world, tMs }) 를 부른다 (사람이 없으면 image/world = null).
 * 영상은 기기 안에서 인식에만 쓰고 저장·전송하지 않는다.
 */

const MP_BASE = new URL('../vendor/mediapipe/', import.meta.url);

class RateMeter {
  constructor() {
    this.stamps = [];
  }
  tick(t) {
    this.stamps.push(t);
    while (this.stamps.length && t - this.stamps[0] > 1000) this.stamps.shift();
  }
  get fps() {
    return this.stamps.length;
  }
}

export class CameraSource {
  constructor(video, onResult, { preferCpu = false } = {}) {
    this.preferCpu = preferCpu;
    this.video = video;
    this.onResult = onResult;
    this.kind = 'camera';
    this.rate = new RateMeter();
    this.latency = 0;
    this.delegate = null;
    this.running = false;
  }

  /** 사용자 제스처 안에서 바로 부른다 (iOS Safari 권한 창). 실패하면 throw */
  requestStream() {
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) return Promise.reject(Object.assign(new Error('getUserMedia unsupported'), { name: 'NotSupportedError' }));
    return md.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
    });
  }

  async start(stream) {
    this.stream = stream;
    const v = this.video;
    v.srcObject = stream;
    v.muted = true;
    v.playsInline = true;
    await v.play();
    const vision = await import(new URL('vision_bundle.mjs', MP_BASE).href);
    const fileset = await vision.FilesetResolver.forVisionTasks(new URL('wasm', MP_BASE).href);
    const make = (delegate) =>
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: new URL('pose_landmarker_lite.task', MP_BASE).href, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    try {
      if (this.preferCpu) throw new Error('CPU requested (?delegate=cpu)');
      this.landmarker = await make('GPU');
      this.delegate = 'GPU';
    } catch (e) {
      console.warn('[tkd] GPU delegate failed, using CPU', e && e.message);
      this.landmarker = await make('CPU');
      this.delegate = 'CPU';
    }
    this.running = true;
    this.lastVideoTime = -1;
    this._schedule();
  }

  _schedule() {
    if (!this.running) return;
    const v = this.video;
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => this._tick());
    else setTimeout(() => this._tick(), 33);
  }

  _tick() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      const t0 = performance.now();
      let res = null;
      try {
        res = this.landmarker.detectForVideo(v, t0);
      } catch (e) {
        console.warn('[tkd] detect failed', e && e.message);
      }
      const t1 = performance.now();
      this.latency = this.latency ? this.latency * 0.85 + (t1 - t0) * 0.15 : t1 - t0;
      this.rate.tick(t1);
      const has = res && res.landmarks && res.landmarks.length;
      this.onResult({ image: has ? res.landmarks[0] : null, world: has ? res.worldLandmarks[0] : null, tMs: t1 });
    }
    this._schedule();
  }

  stop() {
    this.running = false;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.landmarker) this.landmarker.close();
  }
}

export class FakeSource {
  constructor(name, onResult) {
    this.name = name;
    this.onResult = onResult;
    this.kind = 'fake';
    this.rate = new RateMeter();
    this.latency = 0;
    this.delegate = 'fake';
    this.clip = 'absent';
  }

  async start() {
    const url = new URL(`../../../tools/taekwondo/fixtures/${this.name}.json`, import.meta.url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fixture ${this.name}: HTTP ${res.status}`);
    this.data = await res.json();
    this.frame = 0;
    const step = 1000 / (this.data.fps || 30);
    this.timer = setInterval(() => this._tick(), step);
    window.__tkdFake = {
      clips: Object.keys(this.data.clips),
      play: (clip) => {
        if (!this.data.clips[clip]) throw new Error(`unknown clip ${clip}`);
        this.clip = clip;
        this.frame = 0;
        console.info('[tkd] ' + JSON.stringify({ ev: 'fake-clip', clip }));
      },
      get clip() {
        return this._src.clip;
      },
      _src: this,
    };
  }

  _tick() {
    const frames = this.data.clips[this.clip];
    const f = frames[this.frame % frames.length];
    this.frame++;
    const t = performance.now();
    this.rate.tick(t);
    this.onResult({ image: f ? f.landmarks : null, world: f ? f.worldLandmarks : null, tMs: t });
  }

  stop() {
    clearInterval(this.timer);
  }
}
