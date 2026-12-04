/**
 * 설정: URL 디버그 플래그 · 진행 시간.
 *   ?debug=1          화면 fps · 인식 fps · 인식 지연(ms) · 판정 중인 각도 값 표시 (기본 숨김)
 *   ?delegate=cpu     인식 delegate 강제 (기본: GPU 먼저, 실패하면 CPU) — 기기별 속도 비교용
 *   ?fakePose=<이름>   테스트 모드 — 카메라·MediaPipe 대신 tools/taekwondo/fixtures/<이름>.json 재생 (js/tracker.js)
 */
const q = new URLSearchParams(location.search);
const fake = q.get('fakePose');

export const DEBUG = {
  on: q.get('debug') === '1',
  fakePose: fake && /^[a-z0-9-]{1,40}$/.test(fake) ? fake : null,
  delegate: q.get('delegate') === 'cpu' ? 'CPU' : 'GPU',
};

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
};
