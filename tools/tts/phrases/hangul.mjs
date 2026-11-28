/**
 * hangul 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — games/hangul/index.html speakText(text) → KidsTTS.speak (index.html:1070). 호출 6곳:
 *   1314  '오늘 이 글자 친구는 ' + name + '야! 반가워!'   name = HANGUL_COURSES[글자].name (14개)
 *   1344  '또 그려 볼까?'
 *   1351  '글자 친구랑 잘 놀았어! 또 할래, 아니면 쉴까?'
 *   1467, 1776  step.prompt   (코스 14 × 4단계)
 *   1747  step.speak          (코스 14 × 4단계)
 * HANGUL_COURSES(index.html:862~)는 인라인 스크립트 안의 const 라 해당 블록을 텍스트로 잘라
 * node:vm 으로 실행해 읽는다(복사 없음). 블록 경계 문자열이 바뀌면 이 파일도 확인할 것.
 * 받침 불일치: 코드가 조사를 붙이는 곳은 1314 '야'(이름 뒤) 뿐 — '기역·니은·…·히읗' 모두 받침 이름이라
 *   '이야'가 맞는데 '야'로 나간다(예: '오늘 이 글자 친구는 기역야!'). 교정은 별도 결정.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const src = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'games', 'hangul', 'index.html'), 'utf8');
const start = src.indexOf('const HANGUL_COURSES = {');
const end = src.indexOf('\n    };', start);
if (start < 0 || end < 0) throw new Error('hangul/index.html: HANGUL_COURSES 블록을 찾지 못했습니다.');
const COURSES = vm.runInNewContext('(' + src.slice(start + 'const HANGUL_COURSES = '.length, end + 6) + ')');

const out = [
  '또 그려 볼까?',                                      // index.html:1344
  '글자 친구랑 잘 놀았어! 또 할래, 아니면 쉴까?',        // index.html:1351
];
for (const course of Object.values(COURSES)) {
  out.push('오늘 이 글자 친구는 ' + course.name + '야! 반가워!'); // index.html:1314
  for (const step of course.steps) {
    out.push(step.prompt);                              // index.html:1467, 1776
    out.push(step.speak);                               // index.html:1747
  }
}

export default [...new Set(out)];
