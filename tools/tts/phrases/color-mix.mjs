/**
 * color-mix 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/color-mix/index.html 에서 KidsTTS로 가는 발화 경로는 2개뿐:
 *   speakColorName(name)  → speakText(spokenColorName(name)) → KidsTTS.speak   (index.html:776, 816)
 *   speakText("...")      → KidsTTS.speak                                       (index.html:1342)
 * speakColorName 의 name 은 color-btn 의 data-name 이며 출처는 3곳:
 *   1) 기본 물감 버튼 12개(HTML 정적)                       index.html:601~645
 *   2) 섞어 만든 물감 = colorPalette 에서 RGB 최근접 이름     index.html:700~736, 1044
 *   3) 저장 복원(hydratePaint) — 위 2)가 저장된 값이라 새 이름 없음 (이름 없으면 "색"은 손상 데이터뿐이라 제외)
 * 아래 이름 문자열은 원본 그대로 복사(수정 금지)하고, spokenColorName 도 동일하게 적용한다.
 * 원본 데이터가 바뀌면 이 파일도 같이 갱신하고 `node tools/tts/generate.mjs --only color-mix` 재실행.
 */

// index.html:764-766 spokenColorName 과 동일
function spokenColorName(name) {
  return name.replace(/\s*\(([^)]+)\)\s*/g, ', $1');
}

// ① 기본 물감 버튼 data-name (index.html)
const BASE_PAINT_NAMES = [
  '빨강',     // index.html:601
  '주황',     // index.html:605
  '노랑',     // index.html:609
  '연두',     // index.html:613
  '초록',     // index.html:617
  '청록',     // index.html:621
  '파랑',     // index.html:625
  '남색',     // index.html:629
  '보라',     // index.html:633
  '자주',     // index.html:637
  '하얀색',   // index.html:641
  '까만색',   // index.html:645
];

// ② colorPalette 의 name (index.html:699-737) — 섞인 색 이름
const PALETTE_NAMES = [
  '빨강',                 // index.html:700
  '노랑',                 // index.html:701
  '파랑',                 // index.html:702
  '초록',                 // index.html:703
  '주황',                 // index.html:704
  '보라',                 // index.html:705
  '분홍',                 // index.html:706
  '연분홍 (벚꽃색)',      // index.html:707
  '진분홍 (진달래색)',    // index.html:708
  '하늘색',               // index.html:709
  '바다색',               // index.html:710
  '남색',                 // index.html:711
  '개나리색',             // index.html:712
  '연두색 (새싹색)',      // index.html:713
  '청록색',               // index.html:714
  '살구색',               // index.html:715
  '자두색',               // index.html:716
  '하얀색',               // index.html:717
  '까만색',               // index.html:718
  '갈색',                 // index.html:719
  '밤색 (초콜릿색)',      // index.html:720
  '회색',                 // index.html:721
  '연회색',               // index.html:722
  '카키색',               // index.html:723
  '자주색',               // index.html:724
  '레몬색',               // index.html:725
  '귤색',                 // index.html:726
  '당근색',               // index.html:727
  '금색',                 // index.html:728
  '크림색',               // index.html:729
  '베이지색',             // index.html:730
  '민트색',               // index.html:731
  '잔디색',               // index.html:732
  '연보라 (라벤더색)',    // index.html:733
  '포도색',               // index.html:734
  '장미색',               // index.html:735
  '황토색',               // index.html:736
];

// ③ speakText 직접 호출 문장
const FIXED_LINES = [
  '또 섞어 볼까?',        // index.html:1342 (soft ending "또 할래" 후)
];

// 같은 문장(예: 빨강)은 한 번만 — 최종 발화 문자열 기준 중복 제거
export default [
  ...new Set([
    ...BASE_PAINT_NAMES.map(spokenColorName),
    ...PALETTE_NAMES.map(spokenColorName),
    ...FIXED_LINES,
  ]),
];
