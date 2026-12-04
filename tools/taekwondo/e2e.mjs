/**
 * 얍! 태권 무대 E2E (Playwright, 개발 환경 = 로컬 서버 + 실제 Chromium).
 *
 *   PLAYWRIGHT_MODULE=<playwright 패키지 경로> node tools/taekwondo/e2e.mjs [--only 1,2,3] [--perf]
 *   (레포에는 패키지가 없다. scratchpad 등에 `npm i playwright` 후 그 경로를 넘긴다)
 *
 * 테스트 모드(?fakePose=basic)가 건너뛰는 것: 카메라(getUserMedia)·MediaPipe 로드와 인식.
 *   대신 tools/taekwondo/fixtures/basic.json(합성 관절 좌표)을 30fps로 재생하고, 어떤 clip을 틀지는 이 스크립트가
 *   window.__tkdFake.play()로 정한다. 그 뒤 필터·판정·거울·흐름은 실제 코드 그대로다.
 * 시나리오
 *   1  시작 → 몸 잡힘(없음 → 일부 → 온몸) → 3동작 성공(자세 유지) → 마무리(소프트 엔딩 '한 번 더')
 *   2  몸은 잡히지만 15초 동안 동작 없음 → 5·10·15초 스캐폴딩 → 같이 하기 성공
 *   3  카메라 거부(실제 권한 거부) → 따라 추기 모드 → 버튼 3개로 한 판 → 마무리
 *   --perf  실제 카메라 경로(Chromium 가짜 카메라 영상 + MediaPipe)로 ?debug=1 수치 측정 (사람 없는 테스트 패턴)
 *   --cpu   인식 delegate CPU 강제(?delegate=cpu) · --gpu   GPU 사용 플래그 · --headed 창 띄우기 (성능 측정용)
 * 판정 근거: 콘솔 `[tkd] {json}` 이벤트 + 화면 캡처 + localStorage. 콘솔 오류는 0건이어야 한다.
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
const ONLY = onlyArg > 0 ? process.argv[onlyArg + 1].split(',') : ['1', '2', '3'];
const PERF = process.argv.includes('--perf');

const pwPath = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(pwPath ? pathToFileURL(join(pwPath, 'index.mjs')).href : 'playwright');
const EXE = process.env.CHROMIUM_EXE || undefined;

execFileSync(process.execPath, [join(ROOT, 'tools/taekwondo/gen-fixtures.mjs')], { stdio: 'inherit' });

const server = spawn(process.execPath, [join(ROOT, 'tools/dev/https-serve.mjs'), '--http', '--port', String(PORT), '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openPage(browser, url, { permissions = [], label }) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, permissions });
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
  const t0 = Date.now();
  const waitEv = async (pred, timeout, what) => {
    const end = Date.now() + timeout;
    for (;;) {
      const hit = events.find(pred);
      if (hit) return hit;
      if (Date.now() > end) throw new Error(`timeout waiting for ${what} (${timeout}ms). last events: ${JSON.stringify(events.slice(-5))}`);
      await sleep(80);
    }
  };
  const shot = (name) => page.screenshot({ path: join(OUT, `${label}-${name}.png`) });
  return { context, page, events, errors, waitEv, shot, t0 };
}

async function scenario(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, verdict: 'PASS', ms: Date.now() - started, ...detail });
  } catch (e) {
    results.push({ name, verdict: e.name === 'AssertionError' || /timeout|expected/i.test(e.message) ? 'FAIL' : 'ERROR', ms: Date.now() - started, error: e.message });
  }
  console.log(JSON.stringify(results[results.length - 1]));
}

function expect(cond, msg) {
  if (!cond) throw new Error('expected: ' + msg);
}

// channel 'chromium' = 완전한 Chromium(새 headless). headless shell은 getUserMedia가 NotSupportedError라 권한 거부를 시험할 수 없다.
// 가짜 카메라 장치는 늘 켜 두고, 권한은 컨텍스트마다 준다(3번은 안 줌 → 실제 NotAllowedError).
const GPU_ARGS = process.argv.includes('--gpu') ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : [];
const browser = await chromium.launch({
  executablePath: EXE,
  channel: EXE ? undefined : 'chromium',
  headless: !process.argv.includes('--headed'),
  args: ['--use-fake-device-for-media-stream', ...GPU_ARGS],
});

if (ONLY.includes('1')) {
  await scenario('1 fakePose 한 판 (3동작 자세 성공 → 마무리)', async () => {
    const s = await openPage(browser, BASE + '?fakePose=basic&debug=1', { label: 's1' });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'mode' && e.mode === 'camera', 8000, 'camera mode (fake)');
    expect(s.events.some((e) => e.ev === 'guardian-show'), 'guardian notice on first run');
    await s.shot('01-standby-absent');
    await sleep(1500);
    await s.page.evaluate(() => window.__tkdFake.play('partial'));
    await s.waitEv((e) => e.ev === 'body' && e.body === 'partial', 3000, 'body partial');
    await s.waitEv((e) => e.ev === 'prompt' && e.body === 'partial', 4000, '뒤로 콩콩 prompt');
    await s.shot('02-partial-back');
    await s.page.evaluate(() => window.__tkdFake.play('rest'));
    await s.waitEv((e) => e.ev === 'me-appear', 4000, 'me appears on full body');
    await s.waitEv((e) => e.ev === 'guardian-close', 1000, 'guardian closes when body is full');
    for (const id of ['manse', 'jireugi', 'apchagi']) {
      const f = await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow' && e.move === id, 20000, `follow ${id}`);
      expect(!s.events.some((e) => e.ev === 'success' && e.move === id), `no ${id} success before acting`);
      await sleep(700);
      await s.page.evaluate((clip) => window.__tkdFake.play(clip), id);
      const ok = await s.waitEv((e) => e.ev === 'success' && e.move === id, 4000, `success ${id}`);
      expect(ok.how === 'pose', `${id} success by pose (got ${ok.how})`);
      expect(ok.t - f.t < 5000, `${id} succeeded before the 5s scaffold`);
      await sleep(250);
      await s.shot(`03-success-${id}`);
      await s.page.evaluate(() => window.__tkdFake.play('rest'));
    }
    await s.waitEv((e) => e.ev === 'ending-shown', 12000, 'ending');
    await sleep(500);
    const again = await s.page.locator('.kk-soft-ending .kk-btn--primary').textContent();
    const rest = await s.page.locator('.kk-soft-ending .kk-btn--rest').textContent();
    expect(again === '한 번 더' && rest === '쉬자', `ending buttons 한 번 더/쉬자 (got ${again}/${rest})`);
    const stored = await s.page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.includes('taekwondo'))));
    await s.shot('04-ending');
    const successes = s.events.filter((e) => e.ev === 'success').map((e) => `${e.move}:${e.how}${e.big ? ':big' : ''}`);
    expect(successes.length === 3, `exactly 3 successes (got ${successes})`);
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's1-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { successes, stored, consoleErrors: s.errors.length };
  });
}

if (ONLY.includes('2')) {
  await scenario('2 fakePose 15초 무입력 → 같이 하기 성공', async () => {
    const s = await openPage(browser, BASE + '?fakePose=basic', { label: 's2' });
    await s.page.click('#openBtn', { force: true });
    await s.waitEv((e) => e.ev === 'mode', 8000, 'mode');
    await s.page.evaluate(() => window.__tkdFake.play('rest'));
    const f = await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow' && e.move === 'manse', 20000, 'follow manse');
    const at5 = await s.waitEv((e) => e.ev === 'scaffold' && e.at === 5, 8000, 'scaffold 5s');
    const at10 = await s.waitEv((e) => e.ev === 'scaffold' && e.at === 10, 8000, 'scaffold 10s');
    await s.shot('01-hint-10s');
    const at15 = await s.waitEv((e) => e.ev === 'scaffold' && e.at === 15, 8000, 'scaffold 15s');
    const ok = await s.waitEv((e) => e.ev === 'success' && e.move === 'manse', 8000, 'together success');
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
  await scenario('3 카메라 거부 → 따라 추기 모드 한 판', async () => {
    const s = await openPage(browser, BASE, { label: 's3', permissions: [] });
    await s.page.click('#openBtn', { force: true });
    const unavailable = await s.waitEv((e) => e.ev === 'camera-unavailable', 8000, 'camera unavailable');
    expect(unavailable.name === 'NotAllowedError', `real permission denial (got ${unavailable.name})`);
    await s.waitEv((e) => e.ev === 'mode' && e.mode === 'none', 2000, 'mode none');
    await s.shot('01-guardian');
    await s.page.click('#guardian', { force: true });
    await s.waitEv((e) => e.ev === 'guardian-close', 2000, 'guardian close by tap');
    for (const id of ['manse', 'jireugi', 'apchagi']) {
      await s.waitEv((e) => e.ev === 'phase' && e.phase === 'follow-tap' && e.move === id, 25000, `follow-tap ${id}`);
      await sleep(400);
      await s.page.click(`.move-btn[data-move="${id}"]`, { force: true });
      const ok = await s.waitEv((e) => e.ev === 'success' && e.move === id, 2000, `tap success ${id}`);
      expect(ok.how === 'tap', `${id} success by tap`);
      if (id === 'jireugi') await s.shot('02-tap-jireugi');
    }
    await s.waitEv((e) => e.ev === 'ending-shown', 15000, 'ending');
    await sleep(500);
    await s.shot('03-ending');
    expect(!(await s.page.locator('#camwin').isVisible()), 'camera window hidden in fallback');
    expect(s.errors.length === 0, `console errors 0 (got ${JSON.stringify(s.errors)})`);
    writeFileSync(join(OUT, 's3-events.json'), JSON.stringify(s.events, null, 1));
    await s.context.close();
    return { cameraError: unavailable.name, consoleErrors: s.errors.length };
  });
}

if (PERF) {
  await scenario('perf 실제 카메라 경로 (가짜 카메라 + MediaPipe) ?debug=1', async () => {
    const extra = process.argv.includes('--cpu') ? '&delegate=cpu' : '';
    const s = await openPage(browser, BASE + '?debug=1' + extra, { label: 'perf', permissions: ['camera'] });
    await s.page.click('#openBtn', { force: true });
    const ready = await s.waitEv((e) => e.ev === 'tracker-ready' || e.ev === 'camera-unavailable', 60000, 'tracker ready');
    const gl = await s.page.evaluate(() => {
      const c = document.createElement('canvas').getContext('webgl2');
      const ext = c && c.getExtension('WEBGL_debug_renderer_info');
      return c ? (ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER)) : 'no webgl2';
    });
    expect(ready.ev === 'tracker-ready', `tracker ready (got ${JSON.stringify(ready)})`);
    const samples = [];
    for (let i = 0; i < 10; i++) {
      await sleep(1000);
      samples.push(await s.page.evaluate(() => window.__tkdPerf));
    }
    await s.shot('01-debug');
    const avg = (k) => Math.round((samples.reduce((a, x) => a + (x[k] || 0), 0) / samples.length) * 10) / 10;
    await s.context.close();
    return { gl, delegate: ready.delegate, loadMs: ready.t, renderFps: avg('renderFps'), detectFps: avg('detectFps'), latencyMs: avg('latencyMs'), consoleErrors: s.errors };
  });
}

await browser.close();
server.kill();
writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2));
console.log(`\n산출물: ${OUT}`);
const bad = results.filter((r) => r.verdict !== 'PASS');
console.log(`PASS ${results.length - bad.length} / ${results.length}`);
process.exit(bad.length ? 1 : 0);
