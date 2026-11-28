/**
 * ice-cream-shop 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/ice-cream-shop/js/game.js speak(text) → KidsTTS.speak (game.js:102). 호출 경로:
 *   537  built.greeting = '또 왔어!' (orderForGuest, game.js:~355)
 *   551/553  speakOrder: free → '아무거나 좋아!' / buildOrderPhrase(order) (game.js:~300)
 *   592  COUNT_WORDS[n-1] + '!'   (스쿱 n = 1..8. 9번째부터는 8개 제한(game.js:573)으로 막힘)
 *   603, 630, 643, 646, 703, 729  고정 문장
 * 주문 문장 buildOrderPhrase = `${맛이름} ${ORDER_COUNT_WORDS[개수-1]}` 를 ', ' 로 잇고 ' 주세요!':
 *   - 1종 주문(makeStage1Order / 단골 / 튜토리얼): 맛 5종(rainbow 제외) × 개수 1~3        = 15
 *   - 2종 주문(makeStage2Order): 서로 다른 순서쌍 5P2=20 × (첫째,둘째 ≥1, 합 2~5 → 10쌍)  = 200
 *     (합 total=randInt(2,5), first=randInt(1,total-1), second=total-first)
 * 맛 이름·단어표는 game.js 의 IIFE 내부 상수라 복사(원문 그대로). 원본이 바뀌면 이 파일도 갱신.
 * 받침 불일치: 조사를 붙이는 곳 없음(맛 이름 뒤는 공백+개수) → 해당 없음.
 */

const COUNT_WORDS = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟'];       // game.js:9 (처음 8개만 도달 가능)
const ORDER_COUNT_WORDS = ['하나', '두 개', '세 개', '네 개', '다섯 개'];              // game.js:10
const BASE_FLAVORS = ['딸기', '초코', '바닐라', '민트', '블루베리'];                   // game.js:51-55 (rainbow 는 baseFlavors() 에서 제외)

const orderPhrases = [];
// 1종 주문 (최대 3개)
for (const f of BASE_FLAVORS) {
  for (let c = 1; c <= 3; c++) orderPhrases.push(`${f} ${ORDER_COUNT_WORDS[c - 1]} 주세요!`);
}
// 2종 주문 (서로 다른 맛 순서쌍, 개수 합 2~5, 각 ≥1)
for (const a of BASE_FLAVORS) {
  for (const b of BASE_FLAVORS) {
    if (a === b) continue;
    for (let first = 1; first <= 4; first++) {
      for (let second = 1; first + second <= 5; second++) {
        orderPhrases.push(`${a} ${ORDER_COUNT_WORDS[first - 1]}, ${b} ${ORDER_COUNT_WORDS[second - 1]} 주세요!`);
      }
    }
  }
}

export default [
  ...new Set([
    '또 왔어!',                                   // game.js:537 (greeting)
    '아무거나 좋아!',                             // game.js:551 (마지막 손님 free 주문)
    ...orderPhrases,                              // game.js:553
    ...COUNT_WORDS.map((w) => w + '!'),           // game.js:592
    '하나 빼기',                                  // game.js:603
    '음, 하나 더 먹고 싶어!',                     // game.js:630
    '와, 덤이다! 고마워!',                        // game.js:643
    '오, 이 맛도 좋아!',                          // game.js:646
    '오늘 장사 끝! 다음에 또 와!',                // game.js:703
    '우리도 시원한 물 한 잔 마시고 쉬자',         // game.js:729
  ]),
];
