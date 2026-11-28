/**
 * dino-hide-seek 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/dino-hide-seek/game-core.js speak(text) → KidsTTS.speak (game-core.js:237).
 * 데이터(SPECIES·ACC_LABEL)는 game-data.js(클래식 스크립트, window.DINO)를 node:vm 으로 실행해 읽는다.
 * 호출 경로 (줄은 game-core.js):
 *   468   d.name + '가 반겨 줘요!' / '친구들이 반겨 줘요!'  (재방문 환영. friend 없으면 후자)
 *   773   d.name + '! 까꿍!'
 *   837, 849, 940, 1044, 1101, 1164, 1198, 1233, 1257, 1471, 1503, 1564, 1594  고정 문장
 *   970-973  d.name + (고정 틀)  — 틀의 조사(를/와)는 코드 그대로
 *   1063  d.name + ', 냠냠! 잘 먹었어요!'
 *   1299  ACC_LABEL[k] + '! 아주 잘 어울려요!'  (k = hat/ribbon/crown)
 *   1407  d.name + '. ' + (facts[h-1] | '아직 만나지 못한 친구예요.')  (h = 하트 0~3)
 *   1416, 1556  d.facts[i]
 *   1245  finishCareStep message — 호출 3곳(1164, 1198, 1233)의 고정 문장
 * 받침 불일치(교정은 별도 결정): 468 '가'(받침 이름→'이'), 970 '를'(받침→'을'),
 *   972 '와'(받침→'과'). 예: 벨로시(없음)·티노 등 모음 끝은 맞고, 받침으로 끝나는 이름이 걸림.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'games', 'dino-hide-seek');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(ROOT, 'game-data.js'), 'utf8'), sandbox, { filename: 'game-data.js' });
const { SPECIES, ACC_LABEL } = sandbox.window.DINO;

const FIXED = [
  '우와! 다 찾았어요!',                                    // game-core.js:837
  '해가 떠서 낮이 되었어요!',                              // game-core.js:849
  '달이 떠서 밤이 되었어요!',                              // game-core.js:849
  '숨바꼭질에서 먼저 만나요!',                             // game-core.js:940, 1594
  '이건 내 먹이가 아니야.',                                // game-core.js:1044
  '반짝반짝! 아주 깨끗해졌어요!',                          // game-core.js:1101
  '우와! 공을 다 찾았어요! 신나!',                         // game-core.js:1164 → 1245
  '공 주고받기 재미있어요!',                               // game-core.js:1198 → 1245
  '와! 시원하게 터뜨렸어요!',                              // game-core.js:1233 → 1245
  '우와! 우리 친구가 되었어요. 어떤 장식을 해 줄까요?',    // game-core.js:1257
  '숨바꼭질에서 먼저 친구를 만나요!',                      // game-core.js:1471, 1503
  '고마워! 정말 신나!',                                    // game-core.js:1564
  '친구들이 반겨 줘요!',                                   // game-core.js:468 (friend 없을 때)
];

const out = [...FIXED];
for (const d of SPECIES) {
  out.push(d.name + '가 반겨 줘요!');                         // game-core.js:468
  out.push(d.name + '! 까꿍!');                               // game-core.js:773
  out.push(d.name + '! 만나서 반가워. 무엇을 먹을까요?');     // game-core.js:970
  out.push(d.name + '를 씻겨 줄까요?');                       // game-core.js:971
  out.push(d.name + '와 같이 놀아요!');                       // game-core.js:972
  out.push(d.name + '와 다시 만나서 반가워요!');              // game-core.js:973
  out.push(d.name + ', 냠냠! 잘 먹었어요!');                  // game-core.js:1063
  out.push(d.name + '. ' + '아직 만나지 못한 친구예요.');     // game-core.js:1407 (h = 0)
  for (const f of d.facts) {
    out.push(d.name + '. ' + f);                              // game-core.js:1407 (h > 0)
    out.push(f);                                              // game-core.js:1416, 1556
  }
}
for (const k of Object.keys(ACC_LABEL)) out.push(ACC_LABEL[k] + '! 아주 잘 어울려요!'); // game-core.js:1299

export default [...new Set(out)];
