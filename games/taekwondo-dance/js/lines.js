/**
 * 확정 원고 (docs/games/taekwondo-dance.md §12, 2026-12-04 사용자 승인). 그대로 옮기기만 한다.
 * 브라우저·node(tools/tts/phrases, 테스트) 둘 다 import 하므로 DOM·location 을 쓰지 않는다.
 * "○○"·"띠 이름만 바뀜" 문장은 조사 조합 없이 하나하나 완성 문장으로 둔다.
 */

export const NAMES = {
  game: '얍! 태권 무대',
  tiger: '호야',
};

/** 무대 이름 (화면 글자) */
export const STAGE_NAMES = {
  dojang: '햇살 도장',
  cherry: '벚꽃 숲',
  beach: '파도 바닷가',
  night: '별빛 밤하늘',
};

/** 띠 이름 (화면 글자). 순서 = 띠 순서 */
export const BELT_NAMES = ['흰띠', '노란띠', '초록띠', '파란띠', '빨간띠', '검은띠'];

/** 동작 자막 */
export const MOVE_LABELS = {
  insa: '인사',
  jireugi: '지르기',
  makgi: '올려막기',
  apchagi: '앞차기',
  juchum: '주춤서기',
  manse: '만세 기합',
  yeopchagi: '옆차기',
  dollyeochagi: '돌려차기',
};

/** 보호자 안내 (화면 글자, 첫 실행 때 한 번) */
export const GUARDIAN = '태블릿을 가로로 세워 주세요. 아이가 두 걸음 뒤에 서면 온몸이 보여요. 주변을 넓게 비워 주세요. 카메라 영상은 저장하지 않아요.';

/** 버튼 */
export const BUTTONS = {
  open: '무대 열기',
  again: '한 번 더',
  rest: '쉬자',
};

/** 호야 대사 (음성 + 자막) */
export const LINES = {
  standOnMat: '발자국 위에 서 볼까?',
  tooClose: '뒤로 콩콩, 두 걸음!',
  hello: '안녕! 나는 호야야. 같이 태권 춤 추자!',
  revisit: '또 왔구나! 오늘도 같이 춤추자.',
  demoInsa: '잘 봐! 인사, 하나!',
  demoJireugi: '잘 봐! 지르기, 하나!',
  demoMakgi: '잘 봐! 올려막기, 하나!',
  demoApchagi: '잘 봐! 앞차기, 하나!',
  demoJuchum: '잘 봐! 주춤서기, 하나!',
  demoManse: '잘 봐! 만세 기합, 하나!',
  demoYeopchagi: '잘 봐! 옆차기, 하나!',
  demoDollyeochagi: '잘 봐! 돌려차기, 하나!',
  countOne: '하나!',
  countTwo: '둘!',
  countThree: '셋!',
  countYap: '얍!',
  success1: '얍! 멋지다!',
  success2: '우와, 똑같아!',
  big: '와, 엄청 크다!',
  slower: '한 번 더 천천히 볼까?',
  hintJireugi: '주먹을 앞으로 쭉 뻗어 볼까?',
  hintMakgi: '팔을 머리 위로 쭉 올려 볼까?',
  hintApchagi: '무릎을 콩 들어 볼까?',
  hintInsa: '허리를 꾸벅 숙여 볼까?',
  hintJuchum: '다리를 넓게 벌리고 살짝 앉아 볼까?',
  hintManse: '두 팔 번쩍! 이얍 해 볼까?',
  hintYeopchagi: '다리를 옆으로 살짝 들어 볼까?',
  hintDollyeochagi: '다리를 들고 빙그르 돌아 볼까?',
  together: '우리 같이 해 보자! 하나, 둘!',
  togetherDone: '잘했어!',
  showStart: '이제 무대에서 춤출 시간! 음악에 맞춰 보자.',
  showEnd: '와아, 멋진 공연이었어!',
  star: '띠에 별을 달아 줄게.',
  beltYellow: '짜잔! 이제 노란띠야!',
  beltGreen: '짜잔! 이제 초록띠야!',
  beltBlue: '짜잔! 이제 파란띠야!',
  beltRed: '짜잔! 이제 빨간띠야!',
  beltBlack: '짜잔! 이제 검은띠야!',
  newStage: '새 무대가 열렸어!',
  noCamera: '카메라 없이도 놀 수 있어. 음악에 맞춰 같이 춰 보자!',
  ending: '오늘 태권 공연 끝! 고마워.',
  rest: '물 한 모금 마시고 푹 쉬자. 또 만나!',
};

/** 새 띠 대사: 띠 순번(1 = 노란띠 … 5 = 검은띠) → LINES 키 */
export const BELT_LINE = [null, 'beltYellow', 'beltGreen', 'beltBlue', 'beltRed', 'beltBlack'];
