/**
 * fishing 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/fishing/index.html speakText(text) → KidsTTS.speak. 호출 경로:
 *   stage.speakPrompt (미션 읽기 버튼 / 스테이지 시작 500ms 후) — STAGES 5개 전부
 *   고래 물분수 (theme sunset / 그 외), 고정 문장들(아래 목록; partyMode 삼항 2갈래 포함)
 *   `우와! ${stage.name}를 멋지게 클리어했어요!` — showVictory. 마지막 스테이지(5)는
 *               showAquariumPartyEnding 으로 분기되어 호출되지 않으므로 1~4단계만(STAGES.slice(0, -1)).
 * STAGES 는 index.html 인라인 스크립트의 const 블록 — 텍스트로 잘라 node:vm 으로 실행해 읽는다(복사 없음).
 * 블록 경계('const STAGES = ' ~ '\n    ];')가 바뀌면 lib.mjs 가 명확한 오류를 낸다.
 * 코드 안 고정 문장(아래 FIXED)은 소스 리터럴이라 여기 남기고, 바뀌면 check.mjs ②가 잡는다.
 * 주의: stage.name 에 이모지('1단계 🐡')가 있어 KidsTTS normalize 후 '1단계 를 멋지게…'처럼 공백이 생긴다
 *       (런타임과 같은 키를 위해 원문 그대로). 조사 '를'은 받침 없는 '…단계'(모두 '계'로 끝남) → 일치.
 */
import { readGameFile, evalBlock } from '../lib.mjs';

const STAGES = evalBlock(readGameFile('fishing', 'index.html'), 'const STAGES = ', '\n    ];', {
  endKeep: '\n    ]',
  label: 'fishing/index.html STAGES',
});

const FIXED = [
  '노을 바다 고래가 뿌우우-!',
  '뿌우우-! 아기 고래가 물분수를 뿜었어요!',
  '폴짝! 돌고래가 인사해요!',
  '거북이가 천천히 인사해요!',
  '반짝! 황금 물고기를 잡았어요!',
  '수족관 파티예요! 친구들이 기뻐해요!',
  '나의 반짝반짝 수족관이에요! 화면을 눌러 맛있는 밥을 주어 보세요!',
  '어서 와! 어항 친구들이 반겨요!',
];

export default [
  ...new Set([
    ...STAGES.map((s) => s.speakPrompt),
    ...FIXED,
    ...STAGES.slice(0, -1).map((s) => `우와! ${s.name}를 멋지게 클리어했어요!`),
  ]),
];
