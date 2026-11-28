/**
 * color-coloring 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/color-coloring/js/app.js speak(text) → KidsTTS.speak (app.js:413). 호출 5곳:
 *   app.js:623   obj.name + ' 색칠하자!'                       물체 선택 시 (물체 = js/art-*.js 의 A.obj)
 *   app.js:858   (obj.sound ? sound + ' ' : '') + name + ' 완성!'  색칠 완성 시
 *   app.js:1001  '낮 무대!' / '밤 무대!' / '무지개 무대!'         테마 전환
 *   app.js:1403  mixed.name + ' 색!'                            섞은 색 적용 (mixed.name = NAME_PALETTE 최근접 이름, app.js:176-186)
 *   app.js:1456  '정답이야! ' + m.label + ' 색을 만들었어요!'     미션 성공 (MISSIONS, app.js:338-349)
 * 물체 데이터는 art-*.js(클래식 스크립트, window.CC_ART)를 node:vm 으로 실행해 읽는다.
 * NAME_PALETTE / MISSIONS 는 app.js 의 IIFE 내부라 복사(원문 그대로). 원본이 바뀌면 이 파일도 갱신.
 * 받침 불일치(교정은 별도 결정): '<이름> 색칠하자!' 는 조사 없음 → 해당 없음.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const JS = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'games', 'color-coloring', 'js');
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const f of ['art-core', 'art-vehicle', 'art-dino', 'art-animal', 'art-food', 'art-fantasy']) {
  vm.runInContext(readFileSync(join(JS, `${f}.js`), 'utf8'), sandbox, { filename: `${f}.js` });
}
const OBJECTS = sandbox.window.CC_ART.OBJECTS; // { id, name, sound }

// app.js:176-186 NAME_PALETTE 이름 (원문 그대로)
const MIX_NAMES = [
  '빨강', '주황', '노랑',            // app.js:177
  '연두', '초록', '청록',            // app.js:178
  '파랑', '남색', '보라',            // app.js:179
  '자주', '분홍', '하늘색',          // app.js:180
  '하얀색', '까만색', '회색',        // app.js:181
  '갈색', '밤색', '살구색',          // app.js:182
  '민트색', '라벤더색', '개나리색',  // app.js:183
  '카키색', '크림색', '자두색',      // app.js:184
  '장미색', '연회색', '황토색',      // app.js:185
  '초콜릿색', '하늘빛', '진분홍',    // app.js:186
];

// app.js:338-349 MISSIONS 의 label
const MISSION_LABELS = ['주황', '초록', '보라', '분홍', '하늘색', '연두', '갈색', '회색', '청록', '자주'];

export default [
  ...new Set([
    ...OBJECTS.map((o) => o.name + ' 색칠하자!'),                                  // app.js:623
    ...OBJECTS.map((o) => (o.sound ? o.sound + ' ' : '') + o.name + ' 완성!'),     // app.js:858
    '낮 무대!', '밤 무대!', '무지개 무대!',                                         // app.js:1001
    ...MIX_NAMES.map((n) => n + ' 색!'),                                           // app.js:1403
    ...MISSION_LABELS.map((l) => '정답이야! ' + l + ' 색을 만들었어요!'),          // app.js:1456
  ]),
];
