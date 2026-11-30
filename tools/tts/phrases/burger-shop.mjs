/**
 * burger-shop 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — js/audio.js speak(text) → KidsTTS.speak.
 * 호출 지점(js/game.js)은 전부 인자가 LINES.* 상수(js/config.js `export const LINES`):
 *   say(key) → LINES[key] (revisit/match/special/like/sauce/yum), LINES.order/setOrder/tall/photo/ending/again/rest.
 * config.js 는 최상위에서 location 을 읽어 node import 불가 → LINES 블록만 evalBlock 으로 읽는다.
 * hintAdd/hintFlip 은 현재 말풍선 전용이지만 같은 표에 있어 함께 생성(추가 비용 2문장).
 * 받침 불일치: 조사를 붙이는 곳 없음(고정 문구) → 해당 없음.
 */
import { readGameFile, evalBlock } from '../lib.mjs';

const LINES = evalBlock(readGameFile('burger-shop', 'js', 'config.js'), 'export const LINES = ', '\n};', {
  endKeep: '\n}',
  label: 'burger-shop LINES',
});

export default [...new Set(Object.values(LINES).filter((v) => typeof v === 'string'))];
