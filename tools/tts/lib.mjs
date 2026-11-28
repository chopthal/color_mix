/**
 * tools/tts 공통 모듈 (generate.mjs · check.mjs · phrases/*.mjs 가 공유). Node 22+, 의존 0.
 *  - 경로 상수, tts.js 를 vm 으로 실행해 KidsTTS.textKey/normalize 가져오기(재구현 X)
 *  - phrases 목록 로드·키 충돌 검사, 게임 소스에서 데이터 블록 잘라 vm 실행(phrases 가 복사 대신 사용)
 */
import { readdir, readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ROOT = join(HERE, '..', '..');
// TTS_PHRASES_DIR·TTS_VOICE_DIR 는 테스트(fetch 모킹)·스크래치 시연 전용 오버라이드.
export const PHRASES_DIR = process.env.TTS_PHRASES_DIR || join(HERE, 'phrases');
export const GAMES_DIR = process.env.TTS_GAMES_DIR || join(ROOT, 'games');
export const TTS_JS = join(GAMES_DIR, '_shared', 'tts.js');
export const VOICE_DIR = process.env.TTS_VOICE_DIR || join(GAMES_DIR, '_shared', 'voice');
export const MANIFEST = join(VOICE_DIR, 'manifest.js');

/** 치명 오류 — 메시지 출력 후 종료(exit 1). */
export function die(msg) {
  console.error(msg);
  process.exit(1);
}

/* ───────── tts.js 에서 textKey / normalize (vm) ───────── */
/** 반환: textKey(text) -> string — tts.js 의 KidsTTS.textKey 그대로(normalize 는 비공개라 노출 안 됨). */
export async function loadTextKey() {
  const code = await readFile(TTS_JS, 'utf8');
  const win = {};
  const sandbox = {
    window: win,
    document: { addEventListener() {}, removeEventListener() {} }, // currentScript 없음 → 음성 비활성
    navigator: { userAgent: 'node', platform: '', maxTouchPoints: 0 },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'tts.js' });
  const fn = win.KidsTTS && win.KidsTTS.textKey;
  if (typeof fn !== 'function') die('tts.js에서 KidsTTS.textKey를 찾지 못했습니다.');
  return (text) => String(fn(text));
}

// check.mjs 부분문자열 비교 전용 근사 정규화(이모지→공백, 공백 정리). 키 계산에는 쓰지 않는다.
export function looseNormalize(raw) {
  return String(raw == null ? '' : raw)
    .replace(/[\p{Extended_Pictographic}‍︎️]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ───────── 문장 목록 ───────── */
// 키와 같은 기준의 정규화 문자열(공백·줄바꿈 정리). 키 계산 자체는 tts.js 만 쓴다.
export function normalizeForKey(raw) {
  return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
}

/** 반환: { games: {game → [{key,text}]}, byKey: Map(key → 정규화 문장) }. 키 충돌은 die. */
export async function loadPhrases(textKey, { warn = true } = {}) {
  const files = (await readdir(PHRASES_DIR)).filter((f) => f.endsWith('.mjs')).sort();
  const games = {};
  const byKey = new Map();
  for (const f of files) {
    const game = basename(f, '.mjs');
    const list = (await import(pathToFileURL(join(PHRASES_DIR, f)).href)).default;
    if (!Array.isArray(list)) die(`${f}: export default 가 배열이 아닙니다.`);
    const seen = new Set();
    games[game] = [];
    for (const raw of list) {
      const norm = normalizeForKey(raw);
      const key = textKey(raw);
      if (!key) { if (warn) console.warn(`경고: ${f} 빈 문장 건너뜀 (${JSON.stringify(raw)})`); continue; }
      const prev = byKey.get(key);
      if (prev !== undefined && prev !== norm) {
        die(`키 충돌 ${key}: ${JSON.stringify(prev)} ↔ ${JSON.stringify(norm)}`);
      }
      byKey.set(key, norm);
      if (seen.has(key)) continue; // 한 게임 내 중복 제거
      seen.add(key);
      games[game].push({ key, text: norm });
    }
  }
  return { games, byKey };
}

/** 신규(미생성) 대상: games 중 mp3 가 없는 키 → Map(key → text). existing 은 Set<key>. */
export function computeTodo(games, existing, targetGames = Object.keys(games), pendingKeys = new Set()) {
  const todo = new Map();
  for (const g of targetGames) {
    for (const { key, text } of games[g]) {
      if (!existing.has(key) && !pendingKeys.has(key)) todo.set(key, text);
    }
  }
  return todo;
}

export async function listMp3Keys() {
  try {
    return (await readdir(VOICE_DIR)).filter((f) => f.endsWith('.mp3')).map((f) => basename(f, '.mp3'));
  } catch {
    return [];
  }
}

/* ───────── 게임 소스에서 데이터 읽기 (phrases 가 복사 대신 사용) ───────── */
/** 게임 폴더 안 파일을 텍스트로 읽는다. */
export function readGameFile(game, ...rel) {
  return readFileSync(join(GAMES_DIR, game, ...rel), 'utf8').replace(/\r\n/g, '\n'); // CRLF 체크아웃에서도 블록 경계가 같도록
}

/**
 * 소스 텍스트에서 `startMarker` 다음부터 `endMarker`(start 이후 첫 위치) 직전까지를 잘라
 * 표현식으로 vm 실행해 값을 돌려준다. 예) evalBlock(src, 'const STAGES = ', '\n    ];', '\n    ]')
 * → startMarker 뒤 ~ endMarker 앞 + endKeep 까지가 표현식. 경계 문자열이 바뀌면 명확한 오류를 낸다.
 */
export function evalBlock(src, startMarker, endMarker, { endKeep = '', label = startMarker, ctx = {}, includeStart = false } = {}) {
  const s = src.indexOf(startMarker);
  if (s < 0) throw new Error(`${label}: 시작 경계 ${JSON.stringify(startMarker)} 를 찾지 못했습니다 (게임 소스가 바뀐 듯 — tools/tts/lib.mjs 사용처 확인).`);
  const e = src.indexOf(endMarker, s);
  if (e < 0) throw new Error(`${label}: 끝 경계 ${JSON.stringify(endMarker)} 를 찾지 못했습니다.`);
  const expr = src.slice(includeStart ? s : s + startMarker.length, e) + endKeep;
  return vm.runInNewContext('(' + expr + ')', ctx, { filename: label });
}
