/**
 * taekwondo-dance 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — js/audio.js speak(text) → KidsTTS.speak. 호출 지점은 js/game.js say(text) → speak(text),
 * 인자는 전부 LINES.* 상수(js/lines.js `export const LINES`, 확정 원고 §12). lines.js 는 순수 모듈이라 그대로 import 한다.
 * 슬라이스에 안 쓰는 대사(공연·띠·무대·나머지 동작 힌트)는 아직 lines.js 에 없어 여기에도 없다.
 * 받침 불일치: 시범 대사는 동작 이름을 넣은 완성 문장으로 둬서 조사 조합 없음.
 */
import { LINES } from '../../../games/taekwondo-dance/js/lines.js';

export default [...new Set(Object.values(LINES).filter((v) => typeof v === 'string'))];
