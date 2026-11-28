/**
 * color-coloring 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/color-coloring/js/app.js speak(text) → KidsTTS.speak. 호출 5곳:
 *   obj.name + ' 색칠하자!'                       물체 선택 시 (물체 = js/art-*.js 의 A.obj)
 *   (obj.sound ? sound + ' ' : '') + name + ' 완성!'  색칠 완성 시
 *   '낮 무대!' / '밤 무대!' / '무지개 무대!'         테마 전환 (고정 — check.mjs ②가 잡음)
 *   mixed.name + ' 색!'                            섞은 색 적용 (mixed.name = NAME_PALETTE 최근접 이름)
 *   '정답이야! ' + m.label + ' 색을 만들었어요!'     미션 성공 (MISSIONS)
 * 물체 데이터는 art-*.js(클래식 스크립트, window.CC_ART)를 node:vm 으로 실행해 읽는다.
 * NAME_PALETTE / MISSIONS 는 app.js IIFE 내부 var — 해당 배열 블록을 텍스트로 잘라 vm 으로 읽는다(복사 없음).
 * 받침 불일치(교정은 별도 결정): '<이름> 색칠하자!' 는 조사 없음 → 해당 없음.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join } from 'node:path';
import { GAMES_DIR, readGameFile, evalBlock } from '../lib.mjs';

const JS = join(GAMES_DIR, 'color-coloring', 'js');
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const f of ['art-core', 'art-vehicle', 'art-dino', 'art-animal', 'art-food', 'art-fantasy']) {
  vm.runInContext(readFileSync(join(JS, `${f}.js`), 'utf8'), sandbox, { filename: `${f}.js` });
}
const OBJECTS = sandbox.window.CC_ART.OBJECTS; // { id, name, sound }

const app = readGameFile('color-coloring', 'js', 'app.js');
// NAME_PALETTE: [[이름, hex], …] — `.map(` 직전까지가 배열 리터럴
const MIX_NAMES = evalBlock(app, 'var NAME_PALETTE = ', '\n  ].map(', { endKeep: '\n  ]', label: 'app.js NAME_PALETTE' }).map((p) => p[0]);
const MISSION_LABELS = evalBlock(app, 'var MISSIONS = ', '\n  ];', { endKeep: '\n  ]', label: 'app.js MISSIONS' }).map((m) => m.label);

export default [
  ...new Set([
    ...OBJECTS.map((o) => o.name + ' 색칠하자!'),
    ...OBJECTS.map((o) => (o.sound ? o.sound + ' ' : '') + o.name + ' 완성!'),
    '낮 무대!', '밤 무대!', '무지개 무대!',
    ...MIX_NAMES.map((n) => n + ' 색!'),
    ...MISSION_LABELS.map((l) => '정답이야! ' + l + ' 색을 만들었어요!'),
  ]),
];
