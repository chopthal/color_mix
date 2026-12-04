/**
 * 얍! 태권 무대 — 기술 슬라이스 진입점.
 * 렌더 루프(requestAnimationFrame)와 인식(tracker.js, 비디오 프레임마다)은 따로 돈다.
 * 디버그: ?debug=1 · 테스트 모드: ?fakePose=basic (config.js, tracker.js 참고)
 */
import { Stage } from './stage.js';
import { Game, log } from './game.js';
import { CameraSource, FakeSource } from './tracker.js';
import { DEBUG } from './config.js';
import { MOVES, SLICE_ORDER } from './moves.js';
import { GUARDIAN, BUTTONS, LINES } from './lines.js';
import { describeChecks } from './judge.js';
import { LM } from './pose.js';

const KK = window.KidsKit;
const store = KK ? KK.store('taekwondo-dance') : { get: (k, d) => d, set() {} };
const $ = (id) => document.getElementById(id);

const stage = new Stage($('scene'));

/* ---------- 화면 UI ---------- */

let captionTimer = 0;
const ui = {
  caption(text) {
    const el = $('caption');
    el.textContent = text;
    el.classList.add('is-on');
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => el.classList.remove('is-on'), Math.max(2200, text.length * 160));
  },
  moveLabel(label) {
    const el = $('moveLabel');
    el.textContent = label || '';
    el.classList.toggle('is-on', !!label);
  },
  showMoveButtons(on) {
    $('moveBtns').classList.toggle('is-on', on);
  },
  highlightMove(id) {
    for (const b of document.querySelectorAll('.move-btn')) b.classList.toggle('is-target', b.dataset.move === id);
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
  ending({ onAgain, onRest }) {
    const overlay = KK.softEnding({ title: LINES.ending, emoji: '🥋', onAgain, onRest });
    // 확정 원고 §12 버튼 이름 (KidsKit 기본 '또 할래' 대신)
    const again = overlay && overlay.querySelector('.kk-btn--primary');
    if (again) again.textContent = BUTTONS.again;
    const rest = overlay && overlay.querySelector('.kk-btn--rest');
    if (rest) rest.textContent = BUTTONS.rest;
  },
  goLobby() {
    location.href = '../../index.html';
  },
};

const game = new Game({ stage, ui, store });

/* 따라 추기 모드 동작 버튼 (동작 자막 = 확정 원고 §12) */
const ICON = { manse: '🙌', jireugi: '👊', apchagi: '🦵' };
for (const id of SLICE_ORDER) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'move-btn';
  b.dataset.move = id;
  b.innerHTML = `<span class="mb-ico" aria-hidden="true">${ICON[id]}</span><span>${MOVES[id].label}</span>`;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    game.tapMove(id);
  });
  $('moveBtns').appendChild(b);
}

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

/* ---------- 시작: 무대 열기 = 오디오 해제 + 카메라 권한 요청 ---------- */

let source = null;
const onResult = (r) => {
  lastImage = r.image;
  game.onPose(r);
};

$('openLabel').textContent = BUTTONS.open;
$('guardianText').textContent = GUARDIAN;

$('openBtn').addEventListener('click', () => {
  // 권한 요청은 제스처 안에서 바로 (iOS Safari)
  let streamP = null;
  if (DEBUG.fakePose) source = new FakeSource(DEBUG.fakePose, onResult);
  else {
    source = new CameraSource(video, onResult, { preferCpu: DEBUG.delegate === 'CPU' });
    streamP = source.requestStream();
    streamP.catch(() => {});
  }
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
  begin(streamP);
});

$('guardian').addEventListener('pointerdown', () => ui.closeGuardian());

async function begin(streamP) {
  let mode = 'camera';
  try {
    if (source.kind === 'fake') {
      await source.start();
    } else {
      const stream = await streamP;
      $('camwin').classList.add('is-on');
      log('camera-granted', {});
      await source.start(stream);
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
    `render ${renderFps} fps`,
    `detect ${source ? source.rate.fps : 0} fps  ${source ? source.delegate || '…' : 'no camera'}`,
    `latency ${source ? source.latency.toFixed(1) : '–'} ms`,
    `body ${game.body}  phase ${game.phase}${game.target ? ' ' + game.target : ''}`,
  ];
  const a = game.analysis;
  if (a && a.pose) {
    for (const l of ['armL', 'armR', 'legL', 'legR']) {
      const p = a.pose[l];
      lines.push(`${l} r${f(p.raise)} f${f(p.fwd)} b${f(p.bend)}${a.limbs[l] ? '' : ' (x)'}`);
    }
    if (game.target) {
      for (const c of describeChecks(game.target, a.pose)) {
        lines.push(`✓ ${c.name} ${f(c.value)} / mirror ${f(c.mirrorValue)}  [${f(c.min)}..${f(c.max)}]`);
      }
    }
  }
  dbg.textContent = lines.join('\n');
  window.__tkdPerf = { renderFps, detectFps: source ? source.rate.fps : 0, latencyMs: source ? source.latency : null, delegate: source ? source.delegate : null, t: now };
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
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.addEventListener('resize', () => stage.resize());
window.__tkd = {
  state: () => ({ phase: game.phase, mode: game.mode, body: game.body, target: game.target, meShown: game.meShown }),
};
log('boot', { debug: DEBUG.on, fakePose: DEBUG.fakePose });
