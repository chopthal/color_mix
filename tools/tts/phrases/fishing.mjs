/**
 * fishing 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/fishing/index.html speakText(text) → KidsTTS.speak (index.html:1635). 호출 경로:
 *   1643, 2205  stage.speakPrompt (미션 읽기 버튼 / 스테이지 시작 500ms 후) — STAGES 5개 전부
 *   1837        고래 물분수 (theme sunset / 그 외)
 *   1854, 1871, 2008, 2233, 2511, 2420  고정 문장 (2420 은 partyMode 삼항 2갈래)
 *   2272        `우와! ${stage.name}를 멋지게 클리어했어요!` — showVictory(2253). 마지막 스테이지(5)는
 *               showAquariumPartyEnding 으로 분기(2260)되어 호출되지 않으므로 1~4단계만.
 * STAGES 는 인라인 스크립트(DOM 의존)라 복사(원문 그대로). 원본이 바뀌면 이 파일도 갱신.
 * 주의: stage.name 에 이모지('1단계 🐡')가 있어 KidsTTS normalize 후 '1단계 를 멋지게…'처럼 공백이 생긴다
 *       (런타임과 같은 키를 위해 원문 그대로 둠). 조사 '를'은 받침 없는 '1단계'·'2단계'·'3단계'·'4단계'(모두 '계'로 끝남) → 일치.
 */

const SPEAK_PROMPTS = [
  '느리고 커다란 노란색 통통 복어를 잡아보세요!',                       // index.html:1436
  '살랑살랑 주황색 줄무늬 물고기를 잡아보세요!',                         // index.html:1453
  '물결을 타는 파란색 동글이 물고기를 잡아보세요!',                      // index.html:1470
  '노을 바다의 분홍색 날개 엔젤피쉬를 잡아보세요!',                      // index.html:1487
  '신나는 밤바다 축제! 마음에 드는 물고기를 자유롭게 잡아보세요!',      // index.html:1504
];

// 마지막 스테이지(5단계)를 제외한 stage.name — index.html:1432, 1449, 1466, 1483
const CLEAR_STAGE_NAMES = ['1단계 🐡', '2단계 🐠', '3단계 🐟', '4단계 💖'];

export default [
  ...new Set([
    ...SPEAK_PROMPTS,
    '노을 바다 고래가 뿌우우-!',                                   // index.html:1837
    '뿌우우-! 아기 고래가 물분수를 뿜었어요!',                     // index.html:1837
    '폴짝! 돌고래가 인사해요!',                                    // index.html:1854
    '거북이가 천천히 인사해요!',                                   // index.html:1871
    '반짝! 황금 물고기를 잡았어요!',                               // index.html:2008
    '수족관 파티예요! 친구들이 기뻐해요!',                         // index.html:2233, 2420
    '나의 반짝반짝 수족관이에요! 화면을 눌러 맛있는 밥을 주어 보세요!', // index.html:2420
    '어서 와! 어항 친구들이 반겨요!',                              // index.html:2511
    ...CLEAR_STAGE_NAMES.map((n) => `우와! ${n}를 멋지게 클리어했어요!`), // index.html:2272
  ]),
];
