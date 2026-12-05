/**
 * 설정: URL 디버그 플래그 · 품질 단계 · 진행 시간.
 *   ?debug=1            화면 fps · 인식 fps · 인식 지연(ms) · 판정 중인 각도 값 · 품질 단계 표시 (기본 숨김)
 *   ?delegate=cpu       인식 delegate 강제 (기본: GPU 먼저, 실패하면 CPU) — 기기별 속도 비교용
 *   ?quality=high|medium|low  품질 단계 고정 (기본: high에서 시작, 렌더가 느리면 스스로 한 단계씩 낮춤)
 *   ?mic=0              마이크를 아예 요청하지 않음 (iPad에서 마이크가 켜지면 소리가 작아지는지 비교용)
 * 테스트 모드 (E2E 전용):
 *   ?fakePose=<이름>     카메라·MediaPipe 대신 tools/taekwondo/fixtures/<이름>.json 재생 (js/tracker.js)
 *   ?show=short         공연을 4마디로 줄인다 (기존 시나리오 시간 단축. 박자·판정 코드는 그대로)
 *   ?jump=show          (debug=1 일 때만) 무대 서기·배우기를 건너뛰고 바로 공연 — 공연 중 fps 측정용
 */
const q = new URLSearchParams(location.search);
const fake = q.get('fakePose');
const qual = q.get('quality');

export const DEBUG = {
  on: q.get('debug') === '1',
  fakePose: fake && /^[a-z0-9-]{1,40}$/.test(fake) ? fake : null,
  delegate: q.get('delegate') === 'cpu' ? 'CPU' : 'GPU',
  quality: qual === 'high' || qual === 'medium' || qual === 'low' ? qual : null,
  mic: q.get('mic') !== '0',
  shortShow: q.get('show') === 'short',
  jumpShow: q.get('debug') === '1' && q.get('jump') === 'show',
};

/**
 * 품질 단계 (기획서 §7-A 성능 예산: 느린 기기에서는 그림자·관객 수부터 줄인다).
 *   pixelRatio 상한 · 그림자 · 관객 수 · 무대 장식 · 반짝이 입자 수 · 무대 조명(색 스포트) 수
 */
export const QUALITY = {
  high: { pixelRatio: 2, shadows: true, shadowMap: 1024, audience: 10, decor: 1, particles: 1, spots: 3 },
  medium: { pixelRatio: 1.5, shadows: true, shadowMap: 512, audience: 6, decor: 0.6, particles: 0.7, spots: 3 },
  low: { pixelRatio: 1, shadows: false, shadowMap: 512, audience: 4, decor: 0.3, particles: 0.5, spots: 2 },
};
export const QUALITY_ORDER = ['high', 'medium', 'low'];
/** 자동 낮춤: 렌더 fps가 이 아래로 이 시간 이어지면 한 단계 낮춘다 (태블릿 목표 30fps) */
export const AUTO_QUALITY = { minFps: 28, holdMs: 4000, warmupMs: 5000 };

/** 진행 시간(ms). 스캐폴딩은 기획서 §3-1 (타이머는 화면에 안 보인다) */
export const TIMING = {
  scaffoldSlower: 5000,
  scaffoldHint: 10000,
  scaffoldTogether: 15000,
  bodyFullHold: 500,
  standPromptEvery: 8000,
  greet: 3600,
  afterSuccess: 2400,
  /** 따라 추기 모드: 박자 하나 · 따라 하기 창(박자 수) */
  beat: 600,
  tapWindowBeats: 10,
  /** 따라 추기 모드 보호자 안내: 손대지 않으면 이 시간 뒤 닫힘 */
  guardianAutoClose: 10000,
  /** 2회차부터 동작 고르기: 이 시간 안에 안 고르면 호야가 하나 고른다 */
  chooseWait: 12000,
};

/** 공연 (기획서 §3 장면 3, ≈ 1분) */
export const SHOW = {
  /** 동작 한 마디의 박자 수: 1박 호야 신호 → 나머지 박자 동안 같이 */
  beatsPerSlot: 8,
  /** 마디 수 (박자 100 기준 8박 × 12마디 ≈ 58초) */
  slots: 12,
  shortSlots: 4,
  /** 공연 중 판정 유지 시간 (배우기보다 짧게) */
  holdMs: 300,
  /** 시작 구령 박자 수 (하나·둘·셋·얍) */
  countIn: 4,
};

/**
 * 발견 레이어 (기획서 §5). freeDanceEnergy: 손목·발목 속도(어깨 폭/초, 필터 뒤 평균).
 * 합성 좌표 기준 가만히 서 있기 ≈ 1.0(노이즈), 자유 춤 clip ≈ 2.1 — 출처: tools/taekwondo fixture 측정. 실제 몸·iPad 값은 사람 확인 필요
 */
export const DISCOVERY = { freeDanceEnergy: 1.6, freeDanceMs: 1500 };

/** 연속 몇 판부터 엔딩에서 '쉬자'를 먼저 크게 (기획서 §6) */
export const REST_FIRST_AFTER = 3;
