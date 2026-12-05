/**
 * taekwondo-dance 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — js/audio.js speak(text) → KidsTTS.speak. 호출 지점은 js/game.js say(text) → speak(text),
 * 인자는 전부 LINES.* 상수(js/lines.js `export const LINES`, 확정 원고 §12). lines.js 는 순수 모듈이라 그대로 import 한다.
 * §12 대사 전부(동작 8개 시범·힌트, 구령, 공연, 별, 띠 5개, 새 무대)가 LINES 에 있다.
 * 화면 글자만인 것(무대·띠·동작 이름, 버튼, 보호자 안내)은 말하지 않아 넣지 않는다.
 * 받침 불일치: 시범·새 띠 대사는 이름을 넣은 완성 문장으로 둬서 조사 조합 없음.
 */
import { LINES } from '../../../games/taekwondo-dance/js/lines.js';

export default [...new Set(Object.values(LINES).filter((v) => typeof v === 'string'))];
