/**
 * E2E용 가짜 관절 좌표(fixture) 생성: node tools/taekwondo/gen-fixtures.mjs
 * 동작 정의(moves.js) → synth.mjs(정방향 계산) + seed 고정 노이즈 → tools/taekwondo/fixtures/basic.json
 * 게임은 ?fakePose=basic 이면 카메라·MediaPipe 대신 이 파일의 clip을 재생한다 (js/tracker.js FakeSource).
 * 결과 파일은 git에 올리지 않는다(.gitignore). 같은 seed면 같은 파일이 나온다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOVES, MOVE_IDS, REST, peakPose } from '../../games/taekwondo-dance/js/moves.js';
import { rng, frameFor } from './synth.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT_DIR = join(HERE, 'fixtures');
const SEED = 20261205;
const FRAMES = 24;
const FPS = 30;

const rand = rng(SEED);
const clip = (pose, opts = {}) => Array.from({ length: FRAMES }, () => frameFor(pose, { rand, ...opts }));

const clips = {
  absent: Array.from({ length: FRAMES }, () => null),
  partial: clip(REST, { distance: 0.9 }),
  rest: clip(REST),
};
for (const id of MOVE_IDS) clips[id] = clip(peakPose(MOVES[id]));
// 자유 춤 (발견 레이어): 아무 동작도 아닌 큰 움직임 — 손발을 크게 흔든다
clips.freedance = Array.from({ length: FRAMES * 2 }, (_, i) => {
  const ph = (i / (FRAMES * 2)) * Math.PI * 4;
  const p = JSON.parse(JSON.stringify(REST));
  p.armL = { raise: 60 + 40 * Math.sin(ph), fwd: 30, bend: 40 };
  p.armR = { raise: 60 - 40 * Math.sin(ph), fwd: 30, bend: 40 };
  p.legL = { raise: 4 + 12 * Math.max(0, Math.sin(ph)), fwd: 0, bend: 10 };
  return frameFor(p, { rand });
});

const body = JSON.stringify({
  generator: 'tools/taekwondo/gen-fixtures.mjs',
  seed: SEED,
  fps: FPS,
  clips,
});
mkdirSync(OUT_DIR, { recursive: true });
const file = join(OUT_DIR, 'basic.json');
writeFileSync(file, body);
const hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
console.log(`fixtures/basic.json: ${Object.keys(clips).join(', ')} × ${FRAMES} frames, ${(body.length / 1024).toFixed(0)} KB, sha256 ${hash}`);
