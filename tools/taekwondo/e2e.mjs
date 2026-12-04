/**
 * 얍! 태권 무대 E2E (Playwright, 개발 환경 = 로컬 서버 + 실제 Chromium).
 *
 *   PLAYWRIGHT_MODULE=<playwright 패키지 경로> node tools/taekwondo/e2e.mjs [--only 1,4,7] [--perf] [--headed] [--gpu]
 *   (레포에는 패키지가 없다. scratchpad 등에 `npm i playwright` 후 그 경로를 넘긴다)
 *
 * 테스트 모드(?fakePose=basic)가 건너뛰는 것: 카메라(getUserMedia 영상)·MediaPipe 로드와 인식.
 *   대신 tools/taekwondo/fixtures/basic.json(합성 관절 좌표)을 30fps로 재생하고, 어떤 clip을 틀지는 이 스크립트가
 *   window.__tkdFake.play()로 정한다. 그 뒤 필터·판정·거울·흐름·박자·저장은 실제 코드 그대로다.
 *   마이크는 테스트 모드에서도 실제 getUserMedia(Chromium 가짜 장치 = 삐 소리)로 받는다.
 *   ?show=short 는 공연을 12마디 → 4마디로 줄인다(시나리오 1·2·3·5·6·7). 4번은 실제 길이(≈ 1분).
 * 시나리오
 *   1  첫 판: 몸 잡힘(없음 → 일부 → 온몸) → 인사 + 3동작(자세) → 공연(전부 맞음) → 별 1 → 엔딩. 마이크 기합 소리 확인
 *   2  15초 무입력 → 5·10·15초 스캐폴딩 → 같이 하기 성공 (첫 동작 = 시작 인사)
 *   3  카메라 거부(실제 권한 거부) → 따라 추기 모드 첫 판 (버튼) → 공연 큰 버튼 → 엔딩
 *   4  두 번째 판 한 판 전체: 무대 고르기(벚꽃 숲) → 인사 → 몸으로 고르기 3번 → 공연 1분(박자·맞음·한 마디 일부러 놓침) → 별 저장 → 엔딩
 *   5  별 3개째: 새 띠(노란띠) + 새 무대(벚꽃 숲) + 새 동작(옆차기) 열림 (localStorage 미리 심고 시작)
 *   6  카메라 없는 모드 두 번째 판: 무대 고르기 → 카드 터치로 고르기 → 공연 큰 버튼 → 별 저장
 *   7  연속 3판 → 세 번째 엔딩에서 '쉬자' 먼저 크게. 마이크 거부 경로(동작만으로 성공)
 *   8  발견 레이어(2회차): 같은 동작 연달아 → 호야 따라 함 · 자유 춤 → 호야 웃음 · 공연 중 만세 → 관객 파도타기
 *   --perf  실제 카메라 경로(Chromium 가짜 카메라 영상 + MediaPipe)로 ?debug=1 수치: 무대 서기 + 공연 중(품질 high/medium/low)
 *   --cpu   인식 delegate CPU 강제 · --gpu   GPU 사용 플래그 · --headed 창 띄우기 (성능 측정용)
 * 판정 근거: 콘솔 `[tkd] {json}` 이벤트 + localStorage + 화면 캡처. 콘솔 오류는 0건이어야 한다.
 * 산출물: OS 임시 폴더 tkd-e2e-<시각>/ (git 밖)
 */
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = 4180;
const BASE = `http://127.0.0.1:${PORT}/games/taekwondo-dance/`;
const OUT = join(tmpdir(), `tkd-e2e-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(OUT, { recursive: true });

const onlyArg = process.argv.indexOf('--only');
const ONLY = onlyArg > 0 ? process.argv[onlyArg + 1].split(',') : ['1', '2', '3', '4', '5', '6', '7', '8'];
const PERF = process.argv.includes('--perf');

const pwPath = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(pwPath ? pathToFileURL(join(pwPath, 'index.mjs')).href : 'playwright');
const EXE = process.env.CHROMIUM_EXE || undefined;

execFileSync(process.execPath, [join(ROOT, 'tools/taekwondo/gen-fixtures.mjs')], { stdio: 'inherit' });

const server = spawn(process.execPath, [join(ROOT, 'tools/dev/https-serve.mjs'), '--http', '--port', String(PORT), '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NS = 'kidsKit.taekwondo-dance.';

async function openPage(browser, url, { permissions = [], label, seed = null }) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, permissions });
  if (seed) {
    await context.addInitScript(([ns, kv]) => {
      if (sessionStorage.getItem('tkd-seeded')) return;
      sessionStorage.setItem('tkd-seeded', '1');
      for (const [k, v] of Object.entries(kv)) localStorage.setItem(ns + k, JSON.stringify(v));
    }, [NS, seed]);
  }
  const page = await context.newPage();
  const events = [];
  const errors = [];
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.startsWith('[tkd] ')) {
      try {
        events.push(JSON.parse(text.slice(6)));
      } catch {
        /* ignore */
      }
    }
    if (msg.type() === 'error') errors.push(text);
  });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__tkd && window.__tkd.state);
  const waitEv = async (pred, timeout, what, from = 0) => {
    const end = Date.now() + timeout;
    for (;;) {
      const hit = events.slice(from).find(pred);
      if (hit) return hit;
      if (Date.now() > end) throw new Error(`timeout waiting for ${what} (${timeout}ms). last events: ${JSON.stringify(events.slice(-5))}`);
      await sleep(80);
    }
  };
  const play = (clip) => page.evaluate((c) => window.__tkdFake.play(c), clip);
  const shot = (name) => page.screenshot({ path: join(OUT, `${label}-${name}.png`) });
  const stored = () => page.evaluate((ns) => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith(ns)).map(([k, v]) => [k.slice(ns.length), JSON.parse(v)])), NS);
  return { context, page, events, errors, waitEv, play, shot, stored };
}

/**
 * 카메라(가짜 좌표) 모드 자동 조종: 따라 하기·고르기·공연 박자마다 맞는 clip 을 튼다. until(e) 이벤트에서 멈춘다.
 * missSlots: 공연에서 일부러 가만히 있을 마디. shots: { 이벤트 이름: 캡처 이름 }
 */
async function pilot(s, { until, missSlots = [], timeout = 300000, from = 0, shots = {} }) {
  let i = from;
  const end = Date.now() + timeout;
  for (;;) {
    while (i < s.events.length) {
      const e = s.events[i++];
      if (until(e)) return { e, index: i };
      if (e.ev === 'phase' && e.phase === 'follow') {
        await sleep(600);
        await s.play(e.move);
      } else if (e.ev === 'phase' && e.phase === 'choose') {
        await sleep(700);
        await s.play(e.offered[0]);
      } else if (e.ev === 'show-cue') {
        if (!missSlots.includes(e.slot)) {
          await sleep(250);
          await s.play(e.move);
        }
      } else if (e.ev === 'success' || e.ev === 'choose' || e.ev === 'show-hit' || e.ev === 'show-miss') {
        if (shots[e.ev]) {
          await sleep(200);
          await s.shot(shots[e.ev]);
          delete shots[e.ev];
        }
        await s.play('rest');
      }
    }
    if (Date.now() > end) throw new Error(`timeout in pilot. last events: ${JSON.stringify(s.events.slice(-5))}`);
    await sleep(50);
  }
}

/** 따라 추기 모드 자동 조종: 지금 동작 버튼 · 고르기 카드 · 공연 큰 버튼을 누른다 */
async function tapPilot(s, { until, timeout = 300000, from = 0 }) {
  let i = from;
  const end = Date.now() + timeout;
  for (;;) {
    while (i < s.events.length) {
      const e = s.events[i++];
      if (until(e)) return { e, index: i };
      if (e.ev === 'phase' && e.phase === 'follow-tap') {
        await sleep(400);
        await s.page.click(`.move-btn[data-move="${e.move}"]`, { force: true });
      } else if (e.ev === 'phase' && e.phase === 'choose') {
        await sleep(600);
        await s.page.click(`.offer-card[data-move="${e.offered[1]}"]`, { force: true });
      } else if (e.ev === 'show-cue') {
        await sleep(300);
        await s.page.click('.cue-btn', { force: true });
      }
    }
    if (Date.now() > end) throw new Error(`timeout in tapPilot. last events: ${JSON.stringify(s.events.slice(-5))}`);
    await sleep(50);
  }
}

async function scenario(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, verdict: 'PASS', ms: Date.now() - started, ...detail });
  } catch (e) {
    results.push({ name, verdict: /^expected:|timeout/.test(e.message) ? 'FAIL' : 'ERROR', ms: Date.now() - started, error: e.message });
  }
  console.log(JSON.stringify(results[results.length - 1]));
}

function expect(cond, msg) {
  if (!cond) throw new Error('expected: ' + msg);
}

async function endingButtons(s) {
  await sleep(500);
  return s.page.$$eval('.kk-soft-ending .kk-btn', (bs) => bs.map((b) => ({ text: b.textContent, restFirst: b.classList.contains('tkd-rest-first') })));
}

// channel 'chromium' = 완전한 Chromium(새 headless). headless shell은 getUserMedia가 NotSupportedError라 권한 거부를 시험할 수 없다.
// 가짜 카메라·마이크 장치는 늘 켜 두고, 권한은 컨텍스트마다 준다(안 주면 실제 NotAllowedError).
const GPU_ARGS = process.argv.includes('--gpu') ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : [];
const browser = await chromium.launch({
  executablePath: EXE,
  channel: EXE ? undefined : 'chromium',
  headless: !process.argv.includes('--headed'),
  args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...GPU_ARGS],
});

if (ONLY.includes('1')) {
  await scenario('1 첫 판: 몸 잡힘 → 인사+3동작 → 공연 → 별 → 엔딩 (마이크 기합)', async () => {
    const s = await openPage(browser, BASE + '?fakePose=basic&debug=1&show=short', { label: 's1', permissions: ['microphone'] });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'mode' && e.mode === 'camera', 8000, 'camera mode (fake)');
    expect(s.events.some((e) => e.ev === 'guardian-show'), 'guardian notice on first run');
    const micEv = await s.waitEv((e) => e.ev === 'mic', 3000, 'mic event');
    expect(micEv.on === true, `mic on with fake device (got ${JSON.stringify(micEv)})`);
    expect(!s.events.some((e) => e.ev === 'stage-choose'), 'first round: no stage choice (only 햇살 도장)');
    await sleep(1500);
    await s.play('partial');
    await s.waitEv((e) => e.ev === 'body' && e.body === 'partial', 3000, 'body partial');
    await s.waitEv((e) => e.ev === 'prompt' && e.body === 'partial', 4000, '뒤로 콩콩 prompt');
    await s.shot('01-partial-back');
    await s.play('rest');
    await s.waitEv((e) => e.ev === 'me-appear', 4000, 'me appears on full body');
    await s.waitEv((e) => e.ev === 'guardian-close', 1000, 'guardian closes when body is full');
    const order = [];
    for (const id of ['insa', 'manse', 'jireugi', 'apchagi']) {
      const f = await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow' && e.move === id, 25000, `follow ${id}`);
      order.push(id);
      expect(!s.events.some((e) => e.ev === 'success' && e.move === id), `no ${id} success before acting`);
      await sleep(700);
      await s.play(id);
      const ok = await s.waitEv((e) => e.ev === 'success' && e.move === id, 4000, `success ${id}`);
      expect(ok.how === 'pose', `${id} success by pose (got ${ok.how})`);
      expect(ok.t - f.t < 5000, `${id} succeeded before the 5s scaffold`);
      if (id === 'manse') expect(ok.loud === true, `manse kihap loud with fake mic (got ${JSON.stringify(ok)})`);
      await sleep(300);
      await s.shot(`02-success-${id}`);
      await s.play('rest');
    }
    const flashBurst = await s.page.evaluate(() => window.__tkd.flashBurst(10));
    expect(flashBurst <= 1, `10 flash requests at once → at most 1 flash (got ${flashBurst})`);
    const { index } = await pilot(s, { until: (e) => e.ev === 'show-start', shots: {} });
    await pilot(s, { until: (e) => e.ev === 'show-end', from: index, shots: { 'show-hit': '03-show-hit' } });
    const hits = s.events.filter((e) => e.ev === 'show-hit');
    expect(hits.length === 4, `short show: 4 hits (got ${hits.length})`);
    const star = await s.waitEv((e) => e.ev === 'star', 20000, 'star');
    await s.shot('04-star');
    await s.waitEv((e) => e.ev === 'ending-shown', 15000, 'ending');
    const buttons = await endingButtons(s);
    expect(buttons.map((b) => b.text).join('/') === '한 번 더/쉬자', `ending buttons 한 번 더/쉬자 (got ${JSON.stringify(buttons)})`);
    const stored = await s.stored();
    expect(stored.stars === 1 && star.stars === 1, `stars saved 1 (got ${JSON.stringify(stored)})`);
    expect(JSON.stringify(stored.stages) === '["dojang"]', `stages ["dojang"] (got ${JSON.stringify(stored.stages)})`);
    expect(Object.keys(stored).sort().join(',') === 'guideSeen,stages,stars,visited', `only these keys saved (got ${Object.keys(stored)})`);
    await s.shot('05-ending');
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's1-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { order, kihap: s.events.filter((e) => e.ev === 'kihap').map((e) => e.peak), showHits: hits.length, flashBurst, stored, consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('2')) {
  await scenario('2 15초 무입력 → 같이 하기 성공 (시작 인사)', async () => {
    const s = await openPage(browser, BASE + '?fakePose=basic', { label: 's2' });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'mode', 8000, 'mode');
    await s.play('rest');
    const f = await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow' && e.move === 'insa', 20000, 'follow insa');
    const at5 = await s.waitEv((e) => e.ev === 'scaffold' && e.at === 5, 8000, 'scaffold 5s');
    const at10 = await s.waitEv((e) => e.ev === 'scaffold' && e.at === 10, 8000, 'scaffold 10s');
    await s.shot('01-hint-10s');
    const at15 = await s.waitEv((e) => e.ev === 'scaffold' && e.at === 15, 8000, 'scaffold 15s');
    const ok = await s.waitEv((e) => e.ev === 'success' && e.move === 'insa', 8000, 'together success');
    await s.shot('02-together');
    expect(ok.how === 'together', `success how together (got ${ok.how})`);
    const d = (e) => e.t - f.t;
    expect(d(at5) >= 5000 && d(at5) < 5600, `5s scaffold at ${d(at5)}ms`);
    expect(d(at10) >= 10000 && d(at10) < 10600, `10s scaffold at ${d(at10)}ms`);
    expect(d(at15) >= 15000 && d(at15) < 15600, `15s scaffold at ${d(at15)}ms`);
    expect(s.events.filter((e) => e.ev === 'success').length === 1, 'only one success');
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's2-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { scaffoldMs: [d(at5), d(at10), d(at15)], successAfterMs: d(ok), consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('3')) {
  await scenario('3 카메라 거부 → 따라 추기 모드 첫 판 (버튼 → 공연 큰 버튼 → 엔딩)', async () => {
    const s = await openPage(browser, BASE + '?show=short', { label: 's3', permissions: [] });
    await s.page.click('#openBtn', { force: true });
    const unavailable = await s.waitEv((e) => e.ev === 'camera-unavailable', 8000, 'camera unavailable');
    expect(unavailable.name === 'NotAllowedError', `real permission denial (got ${unavailable.name})`);
    await s.waitEv((e) => e.ev === 'mode' && e.mode === 'none', 2000, 'mode none');
    await s.shot('01-guardian');
    await s.page.click('#guardian', { force: true });
    await s.waitEv((e) => e.ev === 'guardian-close', 2000, 'guardian close by tap');
    for (const id of ['insa', 'manse', 'jireugi', 'apchagi']) {
      await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow-tap' && e.move === id, 25000, `follow-tap ${id}`);
      await sleep(400);
      await s.page.click(`.move-btn[data-move="${id}"]`, { force: true });
      const ok = await s.waitEv((e) => e.ev === 'success' && e.move === id, 2000, `tap success ${id}`);
      expect(ok.how === 'tap', `${id} success by tap`);
      if (id === 'jireugi') await s.shot('02-tap-jireugi');
    }
    let shotDone = false;
    const { index } = await tapPilot(s, { until: (e) => e.ev === 'show-start', from: s.events.length });
    await tapPilot(s, {
      from: index,
      until: (e) => {
        if (e.ev === 'show-hit' && !shotDone) {
          shotDone = true;
          s.shot('03-show-button');
        }
        return e.ev === 'show-end';
      },
    });
    const hits = s.events.filter((e) => e.ev === 'show-hit');
    expect(hits.length === 4 && hits.every((h) => h.how === 'tap'), `4 show hits by big button (got ${JSON.stringify(hits)})`);
    await s.waitEv((e) => e.ev === 'ending-shown', 40000, 'ending');
    await sleep(500);
    await s.shot('04-ending');
    expect(!(await s.page.locator('#camwin').isVisible()), 'camera window hidden in fallback');
    expect((await s.stored()).stars === 1, 'star saved in no-camera mode');
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's3-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { cameraError: unavailable.name, showHits: hits.length, consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('4')) {
  await scenario('4 두 번째 판 한 판 전체 (무대 고르기 → 몸으로 고르기 → 공연 1분 → 별 저장 → 엔딩)', async () => {
    const seed = { guideSeen: true, visited: true, stars: 1, stages: ['dojang', 'cherry'] };
    const s = await openPage(browser, BASE + '?fakePose=basic&debug=1', { label: 's4', permissions: ['microphone'], seed });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'phase' && e.phase === 'stage-select', 6000, 'stage select');
    await sleep(400);
    await s.shot('01-stage-select');
    const cards = await s.page.$$eval('.stage-card', (bs) => bs.map((b) => b.dataset.stage));
    expect(cards.join(',') === 'dojang,cherry', `open stage cards dojang,cherry (got ${cards})`);
    await s.page.click('.stage-card[data-stage="cherry"]', { force: true });
    const st = await s.waitEv((e) => e.ev === 'stage', 3000, 'stage set');
    expect(st.id === 'cherry', `stage cherry (got ${st.id})`);
    await s.play('rest');
    await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow' && e.move === 'insa', 20000, 'opening insa');
    const MISS = 5;
    const { index } = await pilot(s, { until: (e) => e.ev === 'show-start', shots: { choose: '02-choose' } });
    const showStart = s.events[index - 1];
    await s.shot('03-show');
    const { e: showEnd } = await pilot(s, { until: (e) => e.ev === 'show-end', from: index, missSlots: [MISS], shots: { 'show-hit': '04-show-hit' } });
    const between = s.events.filter((e) => e.t >= showStart.t && e.t <= showEnd.t);
    const beats = between.filter((e) => e.ev === 'beat');
    const cues = between.filter((e) => e.ev === 'show-cue');
    const hits = between.filter((e) => e.ev === 'show-hit');
    const misses = between.filter((e) => e.ev === 'show-miss');
    const gaps = beats.slice(1).map((b, i) => b.t - beats[i].t);
    const meanGap = gaps.reduce((a, x) => a + x, 0) / gaps.length;
    const maxDev = Math.max(...gaps.map((g) => Math.abs(g - showStart.msPerBeat)));
    const choices = s.events.filter((e) => e.ev === 'choose');
    const learned = s.events.filter((e) => e.ev === 'success' && e.move !== 'insa').map((e) => e.move);
    expect(choices.length === 3 && choices.every((c) => c.how === 'pose' && c.offered.length === 3 && c.offered.includes(c.move)), `3 choices by pose from 3 offered (got ${JSON.stringify(choices)})`);
    expect(JSON.stringify(learned) === JSON.stringify(choices.map((c) => c.move)), `learned = chosen (got ${learned})`);
    expect(new Set(learned).size === 3 && !learned.includes('yeopchagi') && !learned.includes('dollyeochagi'), `3 distinct white-belt moves (got ${learned})`);
    expect(beats.length === 4 + 12 * 8, `beats 100 (got ${beats.length})`);
    expect(cues.length === 12, `12 cues (got ${cues.length})`);
    expect(misses.length === 1 && misses[0].slot === MISS, `only slot ${MISS} missed (got ${JSON.stringify(misses)})`);
    expect(hits.length === 11, `11 hits (got ${hits.length})`);
    expect(cues.some((c) => c.slot === MISS + 1), 'show continues after a miss');
    expect(Math.abs(meanGap - showStart.msPerBeat) < 25 && maxDev < 120, `beat spacing ≈ ${showStart.msPerBeat}ms (mean ${meanGap.toFixed(1)}, max dev ${maxDev})`);
    const showMs = showEnd.t - showStart.t;
    expect(showMs > 50000 && showMs < 70000, `show ≈ 1 min (got ${showMs}ms)`);
    const star = await s.waitEv((e) => e.ev === 'star', 20000, 'star');
    await s.shot('05-star');
    await s.waitEv((e) => e.ev === 'ending-shown', 15000, 'ending');
    const buttons = await endingButtons(s);
    const stored = await s.stored();
    expect(star.stars === 2 && stored.stars === 2, `stars 1 → 2 (got ${JSON.stringify(stored)})`);
    expect(JSON.stringify(stored.stages) === '["dojang","cherry"]', `stages kept (got ${JSON.stringify(stored.stages)})`);
    expect(buttons.length === 2 && !buttons[0].restFirst, `normal ending order (got ${JSON.stringify(buttons)})`);
    await s.shot('06-ending');
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's4-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { stage: st.id, choices: choices.map((c) => `${c.move}<${c.offered}>`), beats: beats.length, hits: hits.length, misses: misses.length, meanBeatMs: Math.round(meanGap * 10) / 10, maxBeatDevMs: maxDev, showMs, stored, consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('5')) {
  await scenario('5 별 3개째 → 노란띠 + 벚꽃 숲 + 옆차기 열림', async () => {
    const seed = { guideSeen: true, visited: true, stars: 2, stages: ['dojang'] };
    const s = await openPage(browser, BASE + '?fakePose=basic&show=short', { label: 's5', permissions: ['microphone'], seed });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'stage', 6000, 'stage');
    expect(!s.events.some((e) => e.ev === 'phase' && e.phase === 'stage-select'), 'one open stage → no choice');
    await s.play('rest');
    await pilot(s, { until: (e) => e.ev === 'show-end' });
    const star = await s.waitEv((e) => e.ev === 'star', 20000, 'star');
    const belt = await s.waitEv((e) => e.ev === 'belt', 5000, 'new belt');
    await sleep(600);
    await s.shot('01-new-belt');
    const open = await s.waitEv((e) => e.ev === 'stage-open', 8000, 'stage open');
    await sleep(500);
    await s.shot('02-new-stage');
    const mv = await s.waitEv((e) => e.ev === 'move-open', 8000, 'move open');
    await s.waitEv((e) => e.ev === 'ending-shown', 15000, 'ending');
    const stored = await s.stored();
    expect(star.stars === 3 && belt.belt === 1, `3rd star → yellow belt (got ${JSON.stringify(star)})`);
    expect(JSON.stringify(open.stages) === '["cherry"]' && JSON.stringify(mv.moves) === '["yeopchagi"]', `cherry + yeopchagi open (got ${JSON.stringify([open, mv])})`);
    expect(stored.stars === 3 && JSON.stringify(stored.stages) === '["dojang","cherry"]', `saved (got ${JSON.stringify(stored)})`);
    const hud = await s.page.$eval('#beltHud', (el) => ({ belt: getComputedStyle(el).getPropertyValue('--belt').trim(), filled: el.querySelectorAll('.bs.is-on').length, slots: el.querySelectorAll('.bs').length }));
    expect(hud.belt === '#ffd23f' && hud.filled === 0 && hud.slots === 3, `HUD yellow belt with 3 empty slots (got ${JSON.stringify(hud)})`);
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's5-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { star: star.stars, belt: belt.belt, newStages: open.stages, newMoves: mv.moves, hud, consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('6')) {
  await scenario('6 카메라 없는 모드 두 번째 판: 무대 고르기 → 카드 터치 고르기 → 공연 큰 버튼 → 별', async () => {
    const seed = { guideSeen: true, visited: true, stars: 4, stages: ['dojang', 'cherry'] };
    const s = await openPage(browser, BASE + '?show=short', { label: 's6', permissions: [], seed });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'mode' && e.mode === 'none', 8000, 'mode none');
    await s.waitEv((e) => e.ev === 'phase' && e.phase === 'stage-select', 6000, 'stage select');
    await s.page.click('.stage-card[data-stage="dojang"]', { force: true });
    await tapPilot(s, { until: (e) => e.ev === 'phase' && e.phase === 'choose' });
    await sleep(500);
    await s.shot('01-offer-cards');
    await tapPilot(s, { until: (e) => e.ev === 'show-end', from: s.events.findIndex((e) => e.ev === 'phase' && e.phase === 'choose') });
    const choices = s.events.filter((e) => e.ev === 'choose');
    const hits = s.events.filter((e) => e.ev === 'show-hit');
    expect(choices.length === 3 && choices.every((c) => c.how === 'tap'), `3 choices by tap (got ${JSON.stringify(choices)})`);
    expect(choices.some((c) => c.offered.includes('yeopchagi')), `yellow belt: yeopchagi offered in some choice (got ${JSON.stringify(choices.map((c) => c.offered))})`);
    expect(hits.length === 4 && hits.every((h) => h.how === 'tap'), `4 show hits by button (got ${hits.length})`);
    await s.waitEv((e) => e.ev === 'ending-shown', 40000, 'ending');
    const stored = await s.stored();
    expect(stored.stars === 5, `stars 4 → 5 (got ${stored.stars})`);
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's6-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { choices: choices.map((c) => `${c.move}<${c.offered}>`), showHits: hits.length, stars: stored.stars, consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('7')) {
  await scenario("7 연속 3판 → 세 번째 엔딩 '쉬자' 먼저 크게 · 마이크 거부여도 동작만으로 성공", async () => {
    const s = await openPage(browser, BASE + '?fakePose=basic&show=short', { label: 's7', permissions: [] });
    await s.page.click('#openBtn', { force: true });
    const micEv = await s.waitEv((e) => e.ev === 'mic', 8000, 'mic event');
    expect(micEv.on === false && micEv.error === 'NotAllowedError', `mic denied (got ${JSON.stringify(micEv)})`);
    await s.play('rest');
    const endings = [];
    let from = 0;
    for (let round = 1; round <= 3; round++) {
      const { index } = await pilot(s, { until: (e) => e.ev === 'ending-shown', from });
      const shown = s.events[index - 1];
      const buttons = await endingButtons(s);
      endings.push({ round: shown.rounds, restFirst: shown.restFirst, buttons: buttons.map((b) => `${b.text}${b.restFirst ? '(크게)' : ''}`) });
      if (round < 3) {
        await s.page.click('.kk-soft-ending .kk-btn--primary', { force: true });
        await s.waitEv((e) => e.ev === 'again', 3000, 'again', index);
        from = index;
        if (round === 2) {
          // 두 번째 판부터는 무대가 하나뿐이라 고르기 없이 바로
        }
      }
    }
    await s.shot('01-rest-first');
    const manse = s.events.find((e) => e.ev === 'success' && e.move === 'manse');
    expect(manse && manse.how === 'pose' && manse.loud === false, `manse success by pose without mic (got ${JSON.stringify(manse)})`);
    expect(endings[0].restFirst === false && endings[1].restFirst === false && endings[2].restFirst === true, `rest-first only from 3rd (got ${JSON.stringify(endings)})`);
    expect(endings[2].buttons[0] === '쉬자(크게)' && endings[2].buttons[1] === '한 번 더', `3rd ending: 쉬자 first and big (got ${endings[2].buttons})`);
    expect(endings[0].buttons[0] === '한 번 더', 'first ending: 한 번 더 first');
    await s.page.click('.kk-soft-ending .kk-btn--rest', { force: true });
    await s.waitEv((e) => e.ev === 'rest', 3000, 'rest');
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's7-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { mic: micEv, endings, consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('8')) {
  await scenario('8 발견 레이어: 따라 함 · 웃음 · 파도타기 (2회차)', async () => {
    const seed = { guideSeen: true, visited: true, stars: 1, stages: ['dojang'] };
    const s = await openPage(browser, BASE + '?fakePose=basic&show=short', { label: 's8', permissions: ['microphone'], seed });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'mode', 8000, 'mode');
    await s.play('rest');
    // ① 시작 인사 성공 뒤에도 계속 크게 인사 → 호야가 깜짝 놀라 따라 함
    await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow' && e.move === 'insa', 20000, 'follow insa');
    await sleep(600);
    await s.play('insa');
    await s.waitEv((e) => e.ev === 'success' && e.move === 'insa', 4000, 'insa success');
    const copy = await s.waitEv((e) => e.ev === 'discover' && e.kind === 'copy', 3000, 'discover copy');
    await sleep(300);
    await s.shot('01-copy');
    // ④ 고르기 중 아무 동작도 아닌 큰 움직임 → 호야 웃음
    await s.play('rest');
    await s.waitEv((e) => e.ev === 'phase' && e.phase === 'choose', 10000, 'choose');
    await s.play('freedance');
    const laugh = await s.waitEv((e) => e.ev === 'discover' && e.kind === 'laugh', 8000, 'discover laugh');
    await sleep(300);
    await s.shot('02-laugh');
    expect(!s.events.some((e) => e.ev === 'choose'), 'free dance does not pick a move');
    // ② 공연 중 만세 아닌 마디에서 만세 → 관객 파도타기
    const { index } = await pilot(s, { until: (e) => e.ev === 'show-cue' && e.move !== 'manse', from: s.events.length });
    await sleep(300);
    await s.play('manse');
    const wave = await s.waitEv((e) => e.ev === 'discover' && e.kind === 'wave', 4000, 'discover wave', index);
    await sleep(500);
    await s.shot('03-wave');
    await s.play('rest');
    await pilot(s, { until: (e) => e.ev === 'ending-shown', from: s.events.length });
    const restLaughs = s.events.filter((e) => e.ev === 'discover' && e.kind === 'laugh').length;
    expect(restLaughs === 1, `laugh only once (rest pose never laughs) (got ${restLaughs})`);
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's8-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { copy: copy.move, laughEnergy: laugh.energy, waveLoud: wave.loud, consoleErrors: s.errors.length };
  });
}

if (PERF) {
  const extra = process.argv.includes('--cpu') ? '&delegate=cpu' : '';
  const measure = async (label, url, startEv) => {
    const s = await openPage(browser, url, { label, permissions: ['camera', 'microphone'] });
    await s.page.click('#openBtn', { force: true });
    const ready = await s.waitEv((e) => e.ev === 'tracker-ready' || e.ev === 'camera-unavailable', 60000, 'tracker ready');
    expect(ready.ev === 'tracker-ready', `tracker ready (got ${JSON.stringify(ready)})`);
    if (startEv) await s.waitEv((e) => e.ev === startEv, 15000, startEv);
    const gl = await s.page.evaluate(() => {
      const c = document.createElement('canvas').getContext('webgl2');
      const ext = c && c.getExtension('WEBGL_debug_renderer_info');
      return c ? (ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER)) : 'no webgl2';
    });
    await sleep(1500);
    const samples = [];
    for (let i = 0; i < 10; i++) {
      await sleep(1000);
      samples.push(await s.page.evaluate(() => window.__tkdPerf));
    }
    await s.shot('01-debug');
    const avg = (k) => Math.round((samples.reduce((a, x) => a + (x[k] || 0), 0) / samples.length) * 10) / 10;
    const min = (k) => Math.min(...samples.map((x) => x[k] || 0));
    const phases = [...new Set(samples.map((x) => x.phase))];
    const errs = s.errors;
    await s.context.close();
    expect(errs.length === 0, `console errors 0 (got ${JSON.stringify(errs)})`);
    return { gl, delegate: ready.delegate, quality: samples[samples.length - 1].quality, phases, renderFps: avg('renderFps'), renderMin: min('renderFps'), detectFps: avg('detectFps'), detectMin: min('detectFps'), latencyMs: avg('latencyMs') };
  };
  await scenario('perf 무대 서기 (실제 카메라 경로, 품질 고정 high)', () => measure('perf-standby', BASE + '?debug=1&quality=high' + extra));
  for (const q of ['high', 'medium', 'low']) {
    await scenario(`perf 공연 중 (실제 카메라 경로, 품질 ${q})`, () => measure(`perf-show-${q}`, BASE + `?debug=1&jump=show&quality=${q}` + extra, 'show-start'));
  }
}

await browser.close();
server.kill();
writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2));
console.log(`\n산출물: ${OUT}`);
const bad = results.filter((r) => r.verdict !== 'PASS');
console.log(`PASS ${results.length - bad.length} / ${results.length}`);
process.exit(bad.length ? 1 : 0);
