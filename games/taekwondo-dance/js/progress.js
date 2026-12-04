/**
 * 띠 별 쌓기 (기획서 §7). 순수 모듈 — 브라우저·node 테스트 공용.
 *   공연 한 번에 별 하나. 별 3개마다 다음 띠 (흰 → 노랑 → 초록 → 파랑 → 빨강 → 검정 → 이후 별만).
 *   잘한 정도와 상관없고 내려가지 않는다.
 * 열림 순서 (2026-12-05 본편 워커 결정, 기획서 §3-2·§5 범위 안):
 *   흰띠   — 인사·지르기·올려막기·앞차기·주춤서기·만세 기합 · 햇살 도장
 *   노란띠 — + 옆차기 · + 벚꽃 숲
 *   초록띠 — + 돌려차기 · + 파도 바닷가
 *   파란띠 — + 별빛 밤하늘
 *   빨간띠·검은띠 — 새로 열리는 것 없음 (별만)
 * 저장(KidsKit.store 'taekwondo-dance'): stars(누적 별 수) · stages(열린 무대 id 목록). 영상·좌표는 저장하지 않는다.
 */
import { MOVES, MOVE_IDS } from './moves.js';

export const STARS_PER_BELT = 3;

export const BELTS = [
  { id: 'white', color: 0xffffff, css: '#ffffff' },
  { id: 'yellow', color: 0xffd23f, css: '#ffd23f' },
  { id: 'green', color: 0x4fb84a, css: '#4fb84a' },
  { id: 'blue', color: 0x3d7fd9, css: '#3d7fd9' },
  { id: 'red', color: 0xd94040, css: '#d94040' },
  { id: 'black', color: 0x2a2a30, css: '#2a2a30' },
];
const TOP = BELTS.length - 1;

/** 무대: 열리는 띠 순번 */
export const STAGES = [
  { id: 'dojang', belt: 0 },
  { id: 'cherry', belt: 1 },
  { id: 'beach', belt: 2 },
  { id: 'night', belt: 3 },
];

const clampStars = (s) => (Number.isFinite(s) && s > 0 ? Math.floor(s) : 0);

export function beltOf(stars) {
  return Math.min(TOP, Math.floor(clampStars(stars) / STARS_PER_BELT));
}

/** 지금 띠에 달린 별 수. 검은띠부터는 그 뒤로 쌓인 별 전부 */
export function starsOnBelt(stars) {
  const s = clampStars(stars);
  const b = beltOf(s);
  return b < TOP ? s % STARS_PER_BELT : s - TOP * STARS_PER_BELT;
}

export function openMoves(stars) {
  const b = beltOf(stars);
  return MOVE_IDS.filter((id) => MOVES[id].belt <= b);
}

/** 띠로 열린 무대 + 저장된 무대 (저장값이 이상해도 띠로 열린 것은 늘 열려 있다) */
export function openStages(stars, saved = []) {
  const b = beltOf(stars);
  const ids = new Set(STAGES.filter((s) => s.belt <= b).map((s) => s.id));
  if (Array.isArray(saved)) for (const id of saved) if (STAGES.some((s) => s.id === id)) ids.add(id);
  return STAGES.map((s) => s.id).filter((id) => ids.has(id));
}

/**
 * 별 하나 달기. 반환: { stars, belt, newBelt: 순번|null, newStages: [], newMoves: [] }
 */
export function addStar(stars, saved = []) {
  const before = clampStars(stars);
  const after = before + 1;
  const b0 = beltOf(before);
  const b1 = beltOf(after);
  const stages0 = openStages(before, saved);
  const stages1 = openStages(after, saved);
  const moves0 = new Set(openMoves(before));
  return {
    stars: after,
    belt: b1,
    newBelt: b1 > b0 ? b1 : null,
    stages: stages1,
    newStages: stages1.filter((id) => !stages0.includes(id)),
    newMoves: openMoves(after).filter((id) => !moves0.has(id)),
  };
}
