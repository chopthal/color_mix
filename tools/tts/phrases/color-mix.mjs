/**
 * color-mix 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/color-mix/index.html 에서 KidsTTS로 가는 발화 경로는 2개뿐:
 *   speakColorName(name)  → speakText(spokenColorName(name)) → KidsTTS.speak
 *   speakText("...")      → KidsTTS.speak   (고정 문장 — check.mjs ②가 잡음)
 * speakColorName 의 name 은 color-btn 의 data-name 이며 출처는 3곳:
 *   1) 기본 물감 버튼 12개(HTML 정적, data-name)
 *   2) 섞어 만든 물감 = colorPalette 에서 RGB 최근접 이름
 *   3) 저장 복원(hydratePaint) — 위 2)가 저장된 값이라 새 이름 없음
 * 이름 데이터는 index.html 에서 직접 읽는다(복사 없음): data-name 은 정규식, colorPalette·spokenColorName 은
 * 해당 블록을 잘라 node:vm 으로 실행. 경계 문자열이 바뀌면 lib.mjs 가 명확한 오류를 낸다.
 */
import { readGameFile, evalBlock } from '../lib.mjs';

const src = readGameFile('color-mix', 'index.html');

// ① 기본 물감 버튼 data-name (#paintButtons 안의 .color-btn)
const BASE_PAINT_NAMES = [...src.matchAll(/<button[^>]*class="color-btn[^"]*"[^>]*data-name="([^"]+)"/g)].map((m) => m[1]);
if (!BASE_PAINT_NAMES.length) throw new Error('color-mix/index.html: .color-btn data-name 을 찾지 못했습니다.');

// ② colorPalette 의 name — 섞인 색 이름
const PALETTE_NAMES = evalBlock(src, 'const colorPalette = ', '\n    ];', { endKeep: '\n    ]', label: 'index.html colorPalette' }).map((c) => c.name);

// 같은 이름 규칙: 원본 spokenColorName 함수를 그대로 실행
const spokenColorName = evalBlock(src, 'function spokenColorName(name) ', '\n    }', { endKeep: '\n    }', includeStart: true, label: 'index.html spokenColorName' });

// ③ speakText 직접 호출 문장 (소스 리터럴 — 바뀌면 check.mjs ②가 잡음)
const FIXED_LINES = ['또 섞어 볼까?'];

// 같은 문장(예: 빨강)은 한 번만 — 최종 발화 문자열 기준 중복 제거
export default [
  ...new Set([
    ...BASE_PAINT_NAMES.map(spokenColorName),
    ...PALETTE_NAMES.map(spokenColorName),
    ...FIXED_LINES,
  ]),
];
