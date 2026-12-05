/**
 * 얍! 태권 무대 — 진입점.
 * 렌더 루프(requestAnimationFrame)와 인식(tracker.js, 비디오 프레임마다)은 따로 돈다.
 * 디버그: ?debug=1 · 품질: ?quality= · 테스트 모드: ?fakePose=basic (config.js, tracker.js 참고)
 */
import { Stage } from './stage.js';
import { Game, log } from './game.js';
import { CameraSource, FakeSource } from './tracker.js';
import { DEBUG, QUALITY_ORDER, AUTO_QUALITY } from './config.js';
import { MOVES } from './moves.js';
import { GUARDIAN, BUTTONS, LINES, STAGE_NAMES } from './lines.js';
import { BELTS } from './progress.js';
import { describeChecks } from './judge.js';
import { LM } from './pose.js';
import { unlockAudio, mic } from './audio.js';
import { Music } from './music.js';

const KK = window.KidsKit;
const store = KK ? KK.store('taekwondo-dance') : { get: (k, d) => d, set() {} };
const $ = (id) => document.getElementById(id);

let quality = DEBUG.quality || 'high';
const stage = new Stage($('scene'), quality);
const music = new Music();

const STAGE_ICON = { dojang: '☀️', cherry: '🌸', beach: '🌊', night: '🌙' };

function moveCard(id, cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.dataset.move = id;
  b.innerHTML = `<span class="mb-ico" aria-hidden="true">${MOVES[id].icon}</span><span>${MOVES[id].label}</span>`;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    game.tapMove(id);
  });
  return b;
}

/* ---------- 화면 UI ---------- */

let captionTimer = 0;
let toastTimer = 0;
const ui = {
  caption(text) {
    const el = $('caption');
    el.textContent = text;
    el.classList.add('is-on');
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => el.classList.remove('is-on'), Math.max(2200, text.length * 160));
  },
  moveLabel(label, icon) {
    const el = $('moveLabel');
    el.textContent = label ? `${icon ? icon + ' ' : ''}${label}` : '';
    el.classList.toggle('is-on', !!label);
  },
  showMoveButtons(on) {
    $('moveBtns').classList.toggle('is-on', on);
  },
  /** 따라 추기 버튼: ids 를 보이고 target 을 강조 */
  setMoveButtons(ids, target) {
    const box = $('moveBtns');
    box.textContent = '';
    for (const id of ids) {
      const b = moveCard(id, 'move-btn');
      b.classList.toggle('is-target', id === target);
      box.appendChild(b);
    }
  },
  closeGuardian() {
    const g = $('guardian');
    if (!g.classList.contains('is-on')) return;
    g.classList.remove('is-on');
    log('guardian-close', {});
    if (ui._guardianResolve) ui._guardianResolve();
  },
  waitGuardian(autoMs) {
    const g = $('guardian');
    if (!g.classList.contains('is-on')) return Promise.resolve();
    return new Promise((resolve) => {
      ui._guardianResolve = resolve;
      setTimeout(() => ui.closeGuardian(), autoMs);
    });
  },
  /** 열린 무대 중 고르기 (큰 카드 터치). 반환: 무대 id */
  chooseStage(open) {
    const box = $('stageCards');
    box.textContent = '';
    $('stageSelect').classList.add('is-on');
    return new Promise((resolve) => {
      for (const id of open) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `stage-card stage-${id}`;
        b.dataset.stage = id;
        b.innerHTML = `<span class="sc-ico" aria-hidden="true">${STAGE_ICON[id]}</span><span>${STAGE_NAMES[id]}</span>`;
        b.addEventListener('click', () => {
          $('stageSelect').classList.remove('is-on');
          log('stage-choose', { id });
          resolve(id);
        });
        box.appendChild(b);
      }
    });
  },
  /** 띠 표시: 띠 색 + 별 칸(빈 동그라미). 검은띠부터는 별만 쌓인다 */
  belt(idx, starsOn, isNew = false, pulse = false) {
    const el = $('beltHud');
    el.style.setProperty('--belt', BELTS[idx].css);
    el.classList.toggle('is-black', idx === BELTS.length - 1);
    const slots = $('beltStars');
    slots.textContent = '';
    const n = idx === BELTS.length - 1 ? Math.max(3, Math.min(starsOn, 12)) : 3;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span');
      s.className = i < starsOn ? 'bs is-on' : 'bs';
      s.textContent = i < starsOn ? '★' : '';
      slots.appendChild(s);
    }
    el.classList.add('is-on');
    if (isNew || pulse) {
      el.classList.remove('is-pop');
      void el.offsetWidth;
      el.classList.add('is-pop');
    }
  },
  offer(cands) {
    const box = $('offer');
    box.textContent = '';
    box.classList.toggle('is-on', !!cands);
    if (!cands) return;
    for (const id of cands) box.appendChild(moveCard(id, 'offer-card'));
  },
  offerFocus(id) {
    for (const b of document.querySelectorAll('.offer-card')) b.classList.toggle('is-focus', b.dataset.move === id);
  },
  offerPicked(id) {
    for (const b of document.querySelectorAll('.offer-card')) {
      b.classList.toggle('is-picked', b.dataset.move === id);
      b.classList.toggle('is-dim', b.dataset.move !== id);
    }
  },
  /** 공연 박자 동작: 카메라 모드는 동작 이름표, 따라 추기 모드는 큰 버튼 */
  showCue(move, bigButton = false) {
    const box = $('cue');
    box.textContent = '';
    box.classList.toggle('is-on', !!move);
    ui.moveLabel(move && !bigButton ? move.label : null, move && move.icon);
    if (move && bigButton) box.appendChild(moveCard(move.id, 'cue-btn'));
  },
  newStage(id) {
    toast(`<span class="t-ico">${STAGE_ICON[id]}</span><span>${STAGE_NAMES[id]}</span>`);
  },
  newMove(id) {
    toast(`<span class="t-ico">${MOVES[id].icon}</span><span>${MOVES[id].label}</span>`);
  },
  ending({ onAgain, onRest, restFirst }) {
    const overlay = KK.softEnding({ title: LINES.ending, emoji: '🥋', onAgain, onRest });
    // 확정 원고 §12 버튼 이름 (KidsKit 기본 '또 할래' 대신)
    const again = overlay && overlay.querySelector('.kk-btn--primary');
    if (again) again.textContent = BUTTONS.again;
    const rest = overlay && overlay.querySelector('.kk-btn--rest');
    if (rest) rest.textContent = BUTTONS.rest;
    // 연속 여러 판이면 '쉬자'를 먼저 크게 (기획서 §6)
    if (restFirst && again && rest) {
      rest.parentNode.insertBefore(rest, again);
      rest.classList.add('tkd-rest-first');
      again.classList.add('tkd-again-small');
    }
  },
  goLobby() {
    location.href = '../../index.html';
  },
};

function toast(html) {
  const el = $('toast');
  el.innerHTML = html;
  el.classList.remove('is-on');
  void el.offsetWidth;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2800);
}

const game = new Game({ stage, ui, store, music });

/* ---------- 카메라 창 (비추기만, 저장·전송 없음) ---------- */

const video = $('camVideo');
const skel = $('camSkel');
const skelCtx = skel.getContext('2d');
const BONES = [
  ['shoulderL', 'shoulderR'], ['shoulderL', 'elbowL'], ['elbowL', 'wristL'], ['shoulderR', 'elbowR'], ['elbowR', 'wristR'],
  ['shoulderL', 'hipL'], ['shoulderR', 'hipR'], ['hipL', 'hipR'], ['hipL', 'kneeL'], ['kneeL', 'ankleL'], ['hipR', 'kneeR'], ['kneeR', 'ankleR'],
];
let lastImage = null;
function drawSkeleton() {
  const w = skel.width;
  const h = skel.height;
  skelCtx.clearRect(0, 0, w, h);
  if (!lastImage || !(DEBUG.on || source?.kind === 'fake')) return;
  skelCtx.strokeStyle = '#7fe0c4';
  skelCtx.lineWidth = 3;
  skelCtx.lineCap = 'round';
  for (const [a, b] of BONES) {
    const p = lastImage[LM[a]];
    const q = lastImage[LM[b]];
    if (!p || !q) continue;
    skelCtx.beginPath();
    skelCtx.moveTo(p.x * w, p.y * h);
    skelCtx.lineTo(q.x * w, q.y * h);
    skelCtx.stroke();
  }
}

/* ---------- 시작: 무대 열기 = 오디오 해제 + 카메라·마이크 권한 요청 (창 한 번) ---------- */

let source = null;
const onResult = (r) => {
  lastImage = r.image;
  game.onPose(r);
};

$('openLabel').textContent = BUTTONS.open;
$('guardianText').textContent = GUARDIAN;

/**
 * 카메라와 마이크를 한 번에 요청한다 (권한 창 한 번). 마이크가 없거나 막혀 함께 실패하면 카메라만 한 번 더 요청한다.
 * 반환: Promise<{ stream, micOk }>
 */
function requestMedia() {
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) return Promise.reject(Object.assign(new Error('getUserMedia unsupported'), { name: 'NotSupportedError' }));
  const video = { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } };
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  if (!DEBUG.mic) return md.getUserMedia({ video, audio: false }).then((stream) => ({ stream, micOk: false, micError: 'off' }));
  return md.getUserMedia({ video, audio }).then(
    (stream) => ({ stream, micOk: true }),
    (e) => md.getUserMedia({ video, audio: false }).then((stream) => ({ stream, micOk: false, micError: e && e.name })),
  );
}

$('openBtn').addEventListener('click', () => {
  // 권한 요청은 제스처 안에서 바로 (iOS Safari)
  let mediaP = null;
  let micP = null;
  if (DEBUG.fakePose) {
    source = new FakeSource(DEBUG.fakePose, onResult);
    // 테스트 모드: 카메라는 켜지 않고, 마이크만 (Playwright 가짜 장치)
    if (DEBUG.mic && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) micP = navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  } else {
    source = new CameraSource(video, onResult, { preferCpu: DEBUG.delegate === 'CPU' });
    mediaP = requestMedia();
    mediaP.catch(() => {});
  }
  if (micP) micP.catch(() => {});
  unlockAudio();
  try {
    if (window.KidsTTS && window.KidsTTS.unlock) window.KidsTTS.unlock();
  } catch (e) {
    /* noop */
  }
  $('start').classList.remove('is-on');
  if (!store.get('guideSeen', false)) {
    $('guardian').classList.add('is-on');
    store.set('guideSeen', true);
    log('guardian-show', {});
  }
  begin(mediaP, micP);
});

$('guardian').addEventListener('pointerdown', () => ui.closeGuardian());

async function begin(mediaP, micP) {
  let mode = 'camera';
  try {
    if (source.kind === 'fake') {
      await source.start();
      if (micP) {
        try {
          const s = await micP;
          log('mic', { on: mic.attach(s) });
        } catch (e) {
          log('mic', { on: false, error: e && e.name });
        }
      } else log('mic', { on: false, error: 'off' });
    } else {
      const { stream, micOk, micError } = await mediaP;
      $('camwin').classList.add('is-on');
      log('camera-granted', {});
      log('mic', micOk ? { on: mic.attach(stream) } : { on: false, error: micError });
      await source.start(new MediaStream(stream.getVideoTracks()));
      log('tracker-ready', { delegate: source.delegate });
    }
    if (source.kind === 'fake') $('camwin').classList.add('is-on', 'is-fake');
  } catch (e) {
    log('camera-unavailable', { name: e && e.name, message: String(e && e.message) });
    if (source && source.stop) source.stop();
    $('camwin').classList.remove('is-on');
    source = null;
    mode = 'none';
  }
  game.run(mode);
}

/* ---------- 소리 버튼 ---------- */

const soundBtn = $('soundBtn');
function syncSound() {
  const m = KK ? KK.sound.isMuted() : false;
  soundBtn.classList.toggle('is-muted', m);
  soundBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
}
soundBtn.addEventListener('click', () => {
  if (KK) KK.sound.toggleMute();
  syncSound();
});
syncSound();

/* ---------- 디버그 표시 ---------- */

const dbg = $('debug');
if (DEBUG.on) dbg.classList.add('is-on');
let frames = [];
function updateDebug(now) {
  const renderFps = frames.length;
  const f = (x) => (x == null || !Number.isFinite(x) ? '–' : Math.round(x));
  const lines = [
    `render ${renderFps} fps  quality ${quality}`,
    `detect ${source ? source.rate.fps : 0} fps  ${source ? source.delegate || '…' : 'no camera'}`,
    `latency ${source ? source.latency.toFixed(1) : '–'} ms  mic ${mic.available ? (mic.listening ? 'listening' : 'idle') : 'off'}`,
    `body ${game.body}  phase ${game.phase}${game.target ? ' ' + game.target : ''}`,
  ];
  const a = game.analysis;
  if (a && a.pose) {
    lines.push(`bow ${f(a.pose.bow)} turn ${f(a.pose.turn)}`);
    for (const l of ['armL', 'armR', 'legL', 'legR']) {
      const p = a.pose[l];
      lines.push(`${l} r${f(p.raise)} f${f(p.fwd)} b${f(p.bend)}${a.limbs[l] ? '' : ' (x)'}`);
    }
    const t = game.target || (game.show && game.show.cue);
    if (t) {
      for (const c of describeChecks(t, a.pose)) {
        lines.push(`✓ ${c.name} ${f(c.value)} / mirror ${f(c.mirrorValue)}  [${f(c.min)}..${f(c.max)}]`);
      }
    }
  }
  dbg.textContent = lines.join('\n');
  window.__tkdPerf = { renderFps, detectFps: source ? source.rate.fps : 0, latencyMs: source ? source.latency : null, delegate: source ? source.delegate : null, quality, phase: game.phase, t: now };
}

/* ---------- 품질 자동 낮춤 (?quality= 로 고정하면 끔) ---------- */

const startAt = performance.now();
let slowSince = null;
function autoQuality(now) {
  if (DEBUG.quality || now - startAt < AUTO_QUALITY.warmupMs || document.hidden) return;
  if (frames.length < AUTO_QUALITY.minFps) {
    if (slowSince == null) slowSince = now;
    if (now - slowSince > AUTO_QUALITY.holdMs) {
      const i = QUALITY_ORDER.indexOf(quality);
      if (i < QUALITY_ORDER.length - 1) {
        const from = quality;
        quality = QUALITY_ORDER[i + 1];
        stage.setQuality(quality);
        log('quality', { from, to: quality, fps: frames.length });
      }
      slowSince = null;
    }
  } else slowSince = null;
}

/* ---------- 렌더 루프 ---------- */

let last = performance.now();
let lastDbg = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frames.push(now);
  while (frames.length && now - frames[0] > 1000) frames.shift();
  game.update(dt, now / 1000);
  stage.update(dt, now / 1000);
  stage.render();
  if (now - lastDbg > 250) {
    lastDbg = now;
    drawSkeleton();
    updateDebug(now);
    autoQuality(now);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.addEventListener('resize', () => stage.resize());
window.__tkd = {
  state: () => ({ phase: game.phase, mode: game.mode, body: game.body, target: game.target, meShown: game.meShown, quality, flashes: stage.flashCount }),
};
if (DEBUG.fakePose) {
  // 테스트 모드 전용: 번쩍임 간격 장치 확인 — 한꺼번에 n번 요청하면 실제로 몇 번 번쩍였나
  window.__tkd.flashBurst = (n) => {
    const before = stage.flashCount;
    for (let i = 0; i < n; i++) stage.flash(0xffffff, 1);
    return stage.flashCount - before;
  };
}
log('boot', { debug: DEBUG.on, fakePose: DEBUG.fakePose, quality });
