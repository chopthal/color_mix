/**
 * 확정 원고 (docs/games/taekwondo-dance.md §12, 2026-12-04 사용자 승인). 그대로 옮기기만 한다.
 * 브라우저·node(tools/tts/phrases, 테스트) 둘 다 import 하므로 DOM·location 을 쓰지 않는다.
 */

export const NAMES = {
  game: '얍! 태권 무대',
  tiger: '호야',
};

/** 보호자 안내 (화면 글자, 첫 실행 때 한 번) */
export const GUARDIAN = '태블릿을 가로로 세워 주세요. 아이가 두 걸음 뒤에 서면 온몸이 보여요. 주변을 넓게 비워 주세요. 카메라 영상은 저장하지 않아요.';

/** 버튼 */
export const BUTTONS = {
  open: '무대 열기',
  again: '한 번 더',
  rest: '쉬자',
};

/** 호야 대사 (음성 + 자막). 시범 대사는 "잘 봐! ○○, 하나!"의 ○○에 동작 자막을 넣은 완성 문장 */
export const LINES = {
  standOnMat: '발자국 위에 서 볼까?',
  tooClose: '뒤로 콩콩, 두 걸음!',
  hello: '안녕! 나는 호야야. 같이 태권 춤 추자!',
  revisit: '또 왔구나! 오늘도 같이 춤추자.',
  demoManse: '잘 봐! 만세 기합, 하나!',
  demoJireugi: '잘 봐! 지르기, 하나!',
  demoApchagi: '잘 봐! 앞차기, 하나!',
  countTwo: '둘!',
  success1: '얍! 멋지다!',
  success2: '우와, 똑같아!',
  big: '와, 엄청 크다!',
  slower: '한 번 더 천천히 볼까?',
  hintManse: '두 팔 번쩍! 이얍 해 볼까?',
  hintJireugi: '주먹을 앞으로 쭉 뻗어 볼까?',
  hintApchagi: '무릎을 콩 들어 볼까?',
  together: '우리 같이 해 보자! 하나, 둘!',
  togetherDone: '잘했어!',
  noCamera: '카메라 없이도 놀 수 있어. 음악에 맞춰 같이 춰 보자!',
  ending: '오늘 태권 공연 끝! 고마워.',
  rest: '물 한 모금 마시고 푹 쉬자. 또 만나!',
};
