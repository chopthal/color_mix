/**
 * 뚝딱 버거 가게 — 설정 SSOT (배치·색·카메라·렌더 품질·게임 진행·확정 대사).
 * 단위: 미터 느낌의 장면 단위. 가게 앞벽(주문 창 벽) 안쪽 면이 z = WALL_Z, 사장(카메라)은 +z 쪽에서 -z(거리)를 본다.
 */

const q = new URLSearchParams(location.search);
const num = (k, d) => (Number.isFinite(parseFloat(q.get(k))) ? parseFloat(q.get(k)) : d);

/** 디버그: ?shot=1 → idle 애니메이션 시각 고정(?t=초) · ?speed=2 → 게임 진행 배속(E2E) */
export const DEBUG = {
  shot: q.get('shot') === '1',
  t: num('t', 1.6),
  speed: Math.max(0.25, Math.min(8, num('speed', 1))),
  /** ?seed=N → 손님 순서·메뉴·발견(아기·비밀 메뉴)이 결정적 (E2E) */
  seed: q.has('seed') ? Math.floor(num('seed', 1)) : null,
  /** ?cust=rabbit,penguin → 손님 순서 강제 · ?baby=1 · ?secret=1 → 발견 레이어 강제(스크린샷용) */
  cust: q.get('cust') ? q.get('cust').split(',') : null,
  baby: q.get('baby'),
  secret: q.get('secret'),
};

/** sRGB hex. 따뜻하고 저자극(과포화·형광 금지) */
export const PAL = {
  line: 0x3d2b1f,
  tile: 0xf4ecdc,
  paint: 0xfbf1e1,
  trim: 0x86c4b0,
  trimDeep: 0x6fae9a,
  wood: 0xe0aa6a,
  woodDark: 0xb98048,
  cabinet: 0x9fd2c0,
  grill: 0xe8836b,
  grillDeep: 0xcf6c57,
  steel: 0xcfd2d6,
  charcoal: 0x4b4347,
  ceramic: 0xfaf6ef,
  cream: 0xfff3dc,
  awningA: 0xec8a73,
  awningB: 0xfff3e0,
  skyTop: 0x8ec9f0,
  skyHorizon: 0xfdebd2,
  sidewalk: 0xeedfc6,
  curb: 0xe2d2b8,
  road: 0xb9b3b0,
  grass: 0xaed68d,
  trunk: 0xa06d47,
  leafA: 0x8fcb73,
  leafB: 0x77b862,
  houses: [0xf7c9a3, 0xf6dd9e, 0xc8e4d0, 0xf3bcb6, 0xd9cfec, 0xfbe3c4],
  // 음식
  bunTop: 0xc97a32,
  bunSide: 0xe3a556,
  bunBand: 0xf1cd8e,
  bunUnder: 0xf4dcae,
  bunCrumb: 0xf7e4bb,
  sesame: 0xfbf0d6,
  cheese: 0xf6b440,
  lettuceIn: 0xd8e78e,
  lettuceOut: 0x7dba50,
  tomatoSkin: 0xd9493b,
  tomatoFlesh: 0xec6b55,
  tomatoJelly: 0xf6a27a,
  ketchup: 0xd9483e,
  mustard: 0xf2bf3a,
  shutterA: 0x9fd2c0,
  shutterB: 0x86c4b0,
  cork: 0xd9a86c,
};

/** 재료통 색 구분(테두리·라벨). 내용물 색과 같은 계열, 저채도 파스텔보다 한 단계 진하게 */
export const BIN_COLOR = {
  bun: 0xeaa548,
  patty: 0xc9785a,
  cheese: 0xf3c13a,
  lettuce: 0x7cc35a,
  tomato: 0xe8604f,
  rainbow: 0xb48be0,
};

export const LAYOUT = {
  counterY: 0.92,
  wallZ: -1.2,
  wallT: 0.16,
  room: { halfW: 2.3, back: 3.4, h: 2.6 },
  window: { x0: -1.0, x1: 1.0, y0: 1.06, y1: 1.9, r: 0.17 },
  upperY: 2.02,
  ledgeTop: 1.075,
  outsideY: 0.45,
  grill: { x: -0.6, z: -0.8 },
  board: { x: 0.1, z: -0.76 },
  tray: { x: 0.1, z: -1.05 },
  /** 손님 앞 선반 위 쟁반 자리 */
  serve: { x: -0.08, z: -1.47 },
  /** 재료통: 넓은 화면 = 앞줄 한 줄 / 세로 화면 = 두 줄 (통이 크게 보이게) */
  bins: {
    wide: {
      patty: [-0.62, -0.3],
      bun: [-0.28, -0.3],
      cheese: [0.06, -0.3],
      lettuce: [0.4, -0.3],
      tomato: [0.74, -0.3],
      rainbow: [1.08, -0.3],
    },
    tall: {
      patty: [-0.21, -0.43],
      bun: [0.09, -0.43],
      cheese: [0.39, -0.43],
      lettuce: [-0.06, -0.15],
      tomato: [0.24, -0.15],
      rainbow: [0.54, -0.15],
    },
  },
  bottles: {
    wide: { ketchup: [0.56, -0.8], mustard: [0.72, -0.86] },
    tall: { ketchup: [0.42, -0.74], mustard: [0.44, -0.94] },
  },
  customer: { x: -0.08, z: -1.93, y: 0.55, enterX: -2.7, exitX: 2.8 },
  /** 아기 동반: 손님 옆 */
  baby: { dx: 0.5, dz: -0.1 },
  /** 엔딩: 오늘 온 손님들이 창밖에 한 줄로 서서 손 흔듦 */
  crowd: { z: -2.6, y: 0.64, x0: -0.95, x1: 0.95, dz: 0.12, dy: 0, shutter: 0.66 },
  /** 세로 화면: 카메라가 창 왼쪽 + 사진 벽을 보므로 손님들이 앞뒤 두 줄로 모여 선다(잘림 방지) */
  crowdTall: { x0: -0.88, x1: 0.3, dz: 0.22, dy: 0.18, shutter: 0.82 },
  /** 세트: 튀김기 · 음료 기계 · 컵 (카운터 오른쪽) */
  fryer: { x: 1.12, z: -0.84 },
  drink: { x: 1.6, z: -0.98 },
  cups: { x: 1.88, z: -0.74 },
  bubble: {
    w: 0.42,
    wide: { x: 0.5, y: 1.6, z: -1.08 },
    tall: { x: -0.24, y: 1.77, z: -1.08 }, // 세로 화면: 머리 위 → 손님이 화면 폭을 넓게 씀
  },
  gallery: { x: -1.62, y: 1.5, w: 0.86, h: 0.65 },
};

/** 화면비 판정: 이 값보다 좁으면 세로 배치(재료통 두 줄) */
export const TALL_ASPECT = 0.9;

/**
 * 장면별 카메라. eye = 기준 눈 위치, look = 이 장면에서 꼭 보여야 할 대상 이름(main.js가 점 집합으로 변환).
 * pitchShare: 내려보기 각 중 회전으로 처리할 비율(나머지는 렌즈 시프트) · maxVFov 초과 시 dolly 방향으로 물러남.
 */
const SHOT_BASE = {
  pitchShare: 0.62,
  margin: 0.04,
  slackUp: [0.55, 0.6], // [세로, 가로] 0.5 = 가운데, 1 = 남는 여백을 모두 위로
  maxVFov: 58,
  dolly: [0, 0.2, 1],
  dollyStep: 0.08,
  maxDollySteps: 18,
};
export const CAMERA = {
  near: 0.05,
  far: 90,
  ease: 1.1, // 장면 이동 시간(초)
  shots: {
    overview: { ...SHOT_BASE, eye: [0, 1.52, 0.62], maxVFov: 62, look: ['window', 'grill', 'board', 'bins', 'customerHead'] },
    /** 가게 열기 화면: 사진 벽(재방문 훅)이 반드시 보이게. 세로 화면은 창 왼쪽 + 사진 벽 */
    start: { ...SHOT_BASE, eye: [-0.45, 1.55, 0.7], eyeTall: [-0.95, 1.5, 0.55], pitchShare: 0.5, slackUp: [0.75, 0.66], maxVFov: 62, look: ['gallery', 'window', 'sill'], lookTall: ['gallery', 'windowLeft'] },
    ending: { ...SHOT_BASE, eye: [-0.45, 1.5, 0.75], eyeTall: [-0.8, 1.5, 0.7], pitchShare: 0.45, slackUp: [0.55, 0.7], maxVFov: 64, look: ['gallery', 'window'], lookTall: ['gallery', 'windowMid'] },
    fries: { ...SHOT_BASE, eye: [0.85, 1.7, 0.25], eyeTall: [1.05, 1.95, -0.05], pitchShare: 0.85, slackUp: [0.6, 0.6], look: ['fryer', 'bagSpot', 'tray', 'customerHead'], lookTall: ['fryer', 'bagSpot'] },
    drink: { ...SHOT_BASE, eye: [1.2, 1.62, 0.3], eyeTall: [1.62, 1.85, 0.0], pitchShare: 0.8, slackUp: [0.6, 0.6], look: ['drink', 'cups', 'tray'], lookTall: ['drink', 'cups'] },
    order: { ...SHOT_BASE, eye: [0, 1.5, 0.4], pitchShare: 0.5, slackUp: [0.5, 0.25], look: ['customerUpper', 'bubble', 'sill', 'windowTop'] },
    grill: { ...SHOT_BASE, eye: [-0.5, 1.88, 0.12], eyeTall: [-0.42, 2.05, -0.1], pitchShare: 0.9, slackUp: [0.8, 0.6], look: ['grillTop', 'binPatty'], lookTall: ['grillTop', 'binPatty', 'customerHead'] },
    build: { ...SHOT_BASE, eye: [0.06, 1.62, 0.5], eyeTall: [0.1, 2.0, 0.42], pitchShare: 0.7, margin: 0.06, slackUp: [0.8, 0.75], look: ['stackZone', 'bins', 'bottles'], lookTall: ['stackZone', 'bins', 'bottles', 'customerHead'] },
    sauce: { ...SHOT_BASE, eye: [0.1, 1.62, -0.12], pitchShare: 0.92, margin: 0.1, look: ['stackTight'] },
    serve: { ...SHOT_BASE, eye: [0, 1.5, 0.3], pitchShare: 0.55, margin: 0.07, slackUp: [0.5, 0.4], look: ['tray', 'serveSpot', 'customerUpper'] },
    eat: { ...SHOT_BASE, eye: [-0.05, 1.45, 0.05], pitchShare: 0.45, slackUp: [0.5, 0.3], look: ['customerUpper', 'serveSpot', 'bubble', 'windowTop'] },
    wall: { ...SHOT_BASE, eye: [-0.8, 1.5, 0.45], pitchShare: 0.45, look: ['gallery', 'windowLeft'] },
  },
};

export const RENDER = {
  toneMapping: 'aces',
  exposure: 1.05,
  envIntensity: 0.62,
  envSize: 64,
};

export const PERF = {
  pixelRatioMax: 2,
  shadowMapSize: 1024,
};

/* ---------- 게임 진행 ---------- */

/**
 * 손님 6종 (customer.js 리그 공용 파라미터). docs/games/burger-shop.md §8-A 표 그대로.
 * likes: 넣으면 더 크게 기뻐함(강요 없음) — 재료 이름 | 'sauce'(소스 그림) | 'patty2'(패티 2장) | 'tall'(왕버거)
 * eat: 먹는 버릇 · walk: [걸음 속도, 통통 높이, 좌우 흔들, 이동 시간 배율]
 */
export const CUSTOMERS = {
  bear: {
    fur: 0xc58b56, muzzle: 0xf6e3c6, belly: 0xf1d6b0, earIn: 0xf1b0a4, cheek: 0xf4a09c, nose: 0x3a2722,
    bib: 0xfff7ea, bibTrim: 0x6dbcae, ears: 'round', muzzleScale: 1, face: 'bear',
    likes: 'cheese', eat: 'bigBite', walk: [9, 0.035, 0.06, 1],
  },
  rabbit: {
    fur: 0xf3ebe4, muzzle: 0xffffff, belly: 0xfffaf6, earIn: 0xf6b3bb, cheek: 0xf7a0aa, nose: 0xe57f90,
    bib: 0xfff0f4, bibTrim: 0xf08fa6, ears: 'long', muzzleScale: 0.8, face: 'bunny',
    likes: 'lettuce', eat: 'nibble', walk: [12, 0.065, 0.04, 0.9],
  },
  penguin: {
    fur: 0x45526e, muzzle: 0xffffff, belly: 0xfbfaf4, earIn: 0x45526e, cheek: 0xf7a3a8, nose: 0xf4a640,
    bib: 0xfff2bf, bibTrim: 0xf2a93b, ears: 'none', muzzleScale: 1, face: 'beak', flippers: true, feet: 0xf4a640,
    likes: 'tomato', eat: 'flapHop', walk: [7, 0.015, 0.22, 1.15],
  },
  cat: {
    fur: 0xf0ad62, muzzle: 0xfff4e4, belly: 0xfff0dc, earIn: 0xf6b0a8, cheek: 0xf6a19a, nose: 0xe98d8a,
    bib: 0xeaf2ff, bibTrim: 0x86a9e4, ears: 'pointy', muzzleScale: 0.78, face: 'cat', stripes: 0xc46f2a, tail: 'cat',
    likes: 'sauce', eat: 'purr', walk: [9, 0.03, 0.05, 1],
  },
  dog: {
    fur: 0xf6e6cc, muzzle: 0xffffff, belly: 0xfff8ec, earIn: 0xb07a52, cheek: 0xf4a09c, nose: 0x3a2722,
    bib: 0xfff0d6, bibTrim: 0xec8a73, ears: 'floppy', earColor: 0xb98256, muzzleScale: 1.12, face: 'dog', tail: 'dog', spot: 0xc79466,
    likes: 'patty2', eat: 'wagLick', walk: [10, 0.04, 0.06, 0.95],
  },
  elephant: {
    fur: 0xaab6d0, muzzle: 0xbcc6dc, belly: 0xc6cfe2, earIn: 0xf2b6c0, cheek: 0xf6a8b3, nose: 0x5d5a6e,
    bib: 0xfff7ea, bibTrim: 0xf3c13a, ears: 'fan', muzzleScale: 0.9, face: 'trunk',
    likes: 'tall', eat: 'trunk', walk: [5.5, 0.055, 0.08, 1.3],
  },
};
export const SPECIES = ['bear', 'rabbit', 'penguin', 'cat', 'dog', 'elephant'];

/** 한 판 = 손님 5명. 메뉴 단계(§3-2): 1~2번 빵·패티·빵 / 3~4번 + 치즈·양상추·토마토 중 1~2개 / 5번 세트 */
export const ROUND = { customers: 5, setIndex: 4, babyChance: 0.1, secretChance: 0.1, secretFrom: 2 };
export const TOPPINGS = ['cheese', 'lettuce', 'tomato'];

/** 왕버거 = 패티 3장 넘게(4장 이상) */
export const TALL_PATTIES = 4;

/** 재료 → 재료통 */
export const SOURCE_OF = {
  bunBottom: 'bun',
  bunTop: 'bun',
  rbunBottom: 'rainbow',
  rbunTop: 'rainbow',
  patty: 'patty',
  cheese: 'cheese',
  lettuce: 'lettuce',
  tomato: 'tomato',
};

export const TIMING = {
  cookSide: 3.0, // 한 면 익는 시간
  quickCook: 0.9, // 조립 중 추가 패티: 한 면
  flipHintTts: 5, // 뒤집기 대기 후 TTS
  hintCard: 8, // 무입력 → 카드 다음 칸 통통
  hintBin: 15, // 무입력 → 재료통 반짝 + TTS
  hintRepeat: 15, // 힌트 반복 주기
  fly: 0.46, // 재료 날아가는 시간
  fry: 2.6, // 튀김 보글보글
  pour: 2.2, // 음료가 가득 차는 데 누르고 있는 시간(합계)
};

/** 사진 벽 (재방문 훅) */
export const PHOTOS = { max: 12, w: 200, h: 150, quality: 0.72, key: 'photos' };

/** 확정 대사 (docs/games/burger-shop.md §8-B) — 창작·변경 금지, 기계적 반영만 */
export const LINES = {
  order: '안녕하세요! 이거 주세요!',
  setOrder: '버거랑 감자튀김이랑 주스 주세요!',
  revisit: '사장님, 또 만났네요!',
  hintAdd: '이걸 넣어 볼까?',
  hintFlip: '뒤집어 볼까?',
  match: '와, 딱 내가 원한 버거야!',
  special: '우와, 특별 버거다! 맛있겠다!',
  like: '내가 좋아하는 거다!',
  tall: '우와, 엄청 높다!',
  sauce: '그림이 그려져 있네! 히히.',
  yum: '냠냠, 정말 맛있어요! 고마워요, 사장님!',
  photo: '찰칵!',
  ending: '오늘 장사 끝! 사장님, 수고했어요.',
  again: '또 가게 열자!',
  rest: '우리도 물 한 잔 마시고 쉬자.',
};
