/**
 * brick-garage 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — js/sound.js:62 BrickSound.speak(text) → KidsTTS.speak. 호출처:
 *   app.js:1783, 1912  bgVoiceFor(vehicle.id)   (도감 카드/상세의 🔊 — 대상은 bgRoster() 전체 = BG_FEATURED + BG_GENERATED)
 *   wash.js:26, 141, 151, 162  세차 단계 고정 문장
 * bgVoiceFor(js/voices.js): BG_VOICES[id] 가 있으면 그 문장, 없으면 `${icon} ${name}! 멋진 특장차예요!`
 *   (이모지는 KidsTTS normalize 가 지움 — 원문 그대로 둠), 차량을 못 찾으면 '특장차가 반짝반짝 인사해요!'
 *   (roster 에서는 도달 불가라 제외).
 * data.js / roster.js / voices.js(클래식 스크립트, 최상위 const·function)를 node:vm 한 컨텍스트에서
 * 순서대로 실행해 bgRoster()·bgVoiceFor 를 그대로 호출한다(복사 없음).
 * 받침 불일치: 조사를 붙이는 곳 없음 → 해당 없음.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const JS = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'games', 'brick-garage', 'js');
const ctx = vm.createContext({});
for (const f of ['data', 'roster', 'voices']) {
  vm.runInContext(readFileSync(join(JS, `${f}.js`), 'utf8'), ctx, { filename: `${f}.js` });
}
const voices = vm.runInContext('bgRoster().map((v) => bgVoiceFor(v.id))', ctx);

export default [
  ...new Set([
    ...voices,                                                      // app.js:1783, 1912
    '차에 묻은 흙을 깨끗이 씻어볼까? 거품을 콕콕 눌러줘!',          // wash.js:26
    '거품이 뽀글뽀글! 이제 물로 씻어볼까?',                         // wash.js:141
    '우와, 깨끗해졌어요! 타이어에 바람을 넣어줘!',                  // wash.js:151
    '반짝반짝! 세차 끝! 차고로 가요!',                              // wash.js:162
  ]),
];
