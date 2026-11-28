/**
 * drive-trip 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — js/ui.js:38 say(text) → this.speak(text) (ui.js:51, 70) → KidsTTS.speak.
 * ui.say 호출 22곳(js/main.js:175~825)은 전부 인자가 LINES.* 상수(js/config.js:139):
 *   LINES.go[dest] / LINES.arrived[dest] (main.js:193, 607 — dest = sea/zoo/grandma/park 4곳 전부),
 *   LINES[w.line] (main.js:763 — WEATHERS 의 line 값: rain / sunset),
 *   그 외는 LINES.key/start/red/selfStop/magicStop/crossing/green/slowCar/yielded/arrive/firstMeet/pick/train/trainBye/tunnel/wash/stamp.
 * LINES 는 순수 ESM 데이터라 그대로 import 한다. 단 LINES.endingTitle('도착!')은 말이 아니라
 * softEnding 제목(main.js:827)이라 제외한다 (KidsKit.softEnding 은 KidsTTS 를 부르지 않음).
 * 받침 불일치: 조사를 붙이는 곳 없음(고정 문구) → 해당 없음.
 */
import { LINES } from '../../../games/drive-trip/js/config.js';

const { endingTitle, ...spoken } = LINES; // eslint-disable-line no-unused-vars

export default [
  ...new Set(
    Object.values(spoken).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v))),
  ),
];
