/**
 * 호야 시범 프레임 띠 (눈으로 보는 확인용): 동작마다 시범을 0.1초 간격으로 찍어 한 장(contact sheet PNG)으로 만든다.
 *
 *   PLAYWRIGHT_MODULE=<playwright 패키지 경로> node tools/taekwondo/demo-frames.mjs [--out <폴더>] [--only jireugi,apchagi] [--slow 1.6]
 *
 * 게임 화면을 띄우지 않는다: 로컬 서버에 시험 페이지 하나를 Playwright route 로 끼워 넣고(레포에 파일 없음),
 * 게임과 같은 rig.js(호야)·moves.js(키프레임)·game.js(Driver·clipDemo, 자세 보간)를 불러 1/60초씩 고정 간격으로 돌린다.
 * 건너뛰는 것: 무대·조명·효과·음성·흐름 — 호야 자세만 본다. 칸마다 왼쪽 = 게임과 같은 3/4 방향(정면 카메라), 오른쪽 = 옆모습.
 * 산출물은 git 밖에 둔다 (기본: OS 임시 폴더 tkd-demo-frames/).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = 4181;
const BASE = `http://127.0.0.1:${PORT}/games/taekwondo-dance/`;
const arg = (name, d) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : d;
};
const OUT = arg('--out', join(tmpdir(), 'tkd-demo-frames'));
const ONLY = arg('--only', '');
const SLOW = Number(arg('--slow', '1'));
mkdirSync(OUT, { recursive: true });

const pwPath = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(pwPath ? pathToFileURL(join(pwPath, 'index.mjs')).href : 'playwright');

const PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">
<script type="module">
import * as THREE from './vendor/three.module.min.js';
import { buildChibi, setBelt } from './js/rig.js';
import { MOVES, MOVE_IDS } from './js/moves.js';
import { Driver, clipDemo } from './js/game.js';

const CW = 230, CH = 270, COLS = 8, STEP = 0.1, FACING = 0.6;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(CW, CH);
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3efe6);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2, 4, 5);
scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 40), new THREE.MeshStandardMaterial({ color: 0xd8cbb0 }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
const rig = buildChibi('hoya');
setBelt(rig, 0xffffff, 0);
scene.add(rig.root);
const front = new THREE.PerspectiveCamera(28, CW / CH, 0.1, 50);
front.position.set(0, 0.95, 3.3);
front.lookAt(0, 0.72, 0);
const side = new THREE.PerspectiveCamera(28, CW / CH, 0.1, 50);
side.position.set(3.3, 0.95, 0);
side.lookAt(0, 0.72, 0);

function snap(t, cam, facing) {
  rig.root.rotation.y = facing;
  renderer.render(scene, cam);
  return renderer.domElement;
}

window.sheet = (id, slow) => {
  const move = MOVES[id];
  const drv = new Driver(rig);
  for (let i = 0; i < 30; i++) drv.update(1 / 60, i / 60);
  const dur = drv.play(clipDemo(move, slow));
  const total = dur + 0.3;
  const n = Math.floor(total / STEP + 1e-6) + 1;
  const rows = Math.ceil(n / COLS);
  const out = document.createElement('canvas');
  out.width = COLS * CW * 2;
  out.height = rows * CH + 40;
  const g = out.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, out.width, out.height);
  g.fillStyle = '#222';
  g.font = 'bold 24px sans-serif';
  g.fillText(id + (slow !== 1 ? ' (천천히 ×' + slow + ')' : '') + ' — 0.1초 간격 · 칸 왼쪽 = 게임 방향, 오른쪽 = 옆모습 · 시범 ' + dur.toFixed(2) + '초', 12, 28);
  let t = 0;
  for (let k = 0; k < n; k++) {
    const target = k * STEP;
    while (t < target - 1e-9) {
      drv.update(1 / 60, t);
      t += 1 / 60;
    }
    const x = (k % COLS) * CW * 2;
    const y = 40 + Math.floor(k / COLS) * CH;
    g.drawImage(snap(t, front, FACING), x, y);
    g.drawImage(snap(t, side, 0), x + CW, y);
    g.strokeStyle = '#bbb';
    g.strokeRect(x + 0.5, y + 0.5, CW * 2 - 1, CH - 1);
    g.fillStyle = '#222';
    g.font = '18px sans-serif';
    g.fillText(target.toFixed(1) + 's', x + 6, y + 20);
  }
  return out.toDataURL('image/png');
};
window.ids = MOVE_IDS;
window.ready = true;
</script>`;

const server = spawn(process.execPath, [join(ROOT, 'tools/dev/https-serve.mjs'), '--http', '--port', String(PORT), '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const page = await browser.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route(BASE + '__demo-frames.html', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGE }));
  await page.goto(BASE + '__demo-frames.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
  const ids = ONLY ? ONLY.split(',') : await page.evaluate(() => window.ids);
  for (const id of ids) {
    const url = await page.evaluate(([i, s]) => window.sheet(i, s), [id, SLOW]);
    const file = join(OUT, `${id}${SLOW !== 1 ? '-slow' : ''}.png`);
    writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log(file);
  }
} finally {
  await browser.close();
  server.kill();
}
if (errors.length) {
  console.error('console errors:\n' + errors.join('\n'));
  process.exit(1);
}
