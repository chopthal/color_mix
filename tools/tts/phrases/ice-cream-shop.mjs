/**
 * ice-cream-shop 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/ice-cream-shop/js/game.js speak(text) → KidsTTS.speak. 호출 경로:
 *   built.greeting = '또 왔어!' (orderForGuest)
 *   speakOrder: free → '아무거나 좋아!' / buildOrderPhrase(order)
 *   COUNT_WORDS[n-1] + '!'   (스쿱 n = 1..8. 9번째부터는 `G.scoops.length >= 8` 제한으로 막힘)
 *   그 외 고정 문장(아래 FIXED)
 * 주문 문장 buildOrderPhrase = `${맛이름} ${ORDER_COUNT_WORDS[개수-1]}` 를 ', ' 로 잇고 ' 주세요!':
 *   - 1종 주문(makeStage1Order / 단골 / 튜토리얼): 맛 5종(rainbow 제외) × 개수 1~3        = 15
 *   - 2종 주문(makeStage2Order): 서로 다른 순서쌍 5P2=20 × (첫째,둘째 ≥1, 합 2~5 → 10쌍)  = 200
 *     (합 total=randInt(2,5), first=randInt(1,total-1), second=total-first)
 * COUNT_WORDS·ORDER_COUNT_WORDS·FLAVORS 는 game.js IIFE 내부 const — 해당 줄/블록을 텍스트로 잘라
 * node:vm 으로 실행해 읽는다(복사 없음). 스쿱 상한(8)도 소스의 `G.scoops.length >= N` 에서 읽는다.
 * 고정 문장(FIXED)은 소스 리터럴이라 여기 남기고, 바뀌면 check.mjs ②가 잡는다.
 * 받침 불일치: 조사를 붙이는 곳 없음(맛 이름 뒤는 공백+개수) → 해당 없음.
 */
import { readGameFile, evalBlock } from '../lib.mjs';

const src = readGameFile('ice-cream-shop', 'js', 'game.js');
const COUNT_WORDS = evalBlock(src, 'const COUNT_WORDS = ', ';\n', { label: 'game.js COUNT_WORDS' });
const ORDER_COUNT_WORDS = evalBlock(src, 'const ORDER_COUNT_WORDS = ', ';\n', { label: 'game.js ORDER_COUNT_WORDS' });
const FLAVORS = evalBlock(src, 'const FLAVORS = ', '\n  ];', { endKeep: '\n  ]', label: 'game.js FLAVORS' });
const maxScoops = Number((src.match(/if \(G\.scoops\.length >= (\d+)\) \{/) || [])[1]);
if (!(maxScoops > 0)) throw new Error('ice-cream-shop/game.js: 스쿱 상한(G.scoops.length >= N)을 찾지 못했습니다.');

// rainbow 는 baseFlavors() 에서 제외(game.js baseFlavors)
const BASE_FLAVORS = FLAVORS.filter((f) => f.id !== 'rainbow').map((f) => f.name);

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

const FIXED = [
  '또 왔어!',
  '아무거나 좋아!',
  '하나 빼기',
  '음, 하나 더 먹고 싶어!',
  '와, 덤이다! 고마워!',
  '오, 이 맛도 좋아!',
  '오늘 장사 끝! 다음에 또 와!',
  '우리도 시원한 물 한 잔 마시고 쉬자',
];

export default [
  ...new Set([
    ...FIXED,
    ...orderPhrases,
    ...COUNT_WORDS.slice(0, maxScoops).map((w) => w + '!'),
  ]),
];
