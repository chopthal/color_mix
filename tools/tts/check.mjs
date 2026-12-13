/**
 * TTS 문장 동기화 검사 — 키 불필요, 네트워크 없음, Node 22+, 의존 0.
 *
 * 사용 (레포 루트에서):
 *   node tools/tts/check.mjs                 # 전체 검사. 통과 exit 0, 문제 exit 1
 *   node tools/tts/check.mjs --only color-mix
 *   node tools/tts/check.mjs --verbose       # 변수만 넘겨 건너뛴 호출·전체 누락 목록까지 출력
 *
 * 검사:
 *   (a) 동기화  — tools/tts/phrases 의 모든 문장 키에 mp3 존재 / manifest.js 가 실제 파일·목록과 일치.
 *                 고아 mp3(어느 목록에도 없음)는 경고만.
 *   (b) 소스 리터럴 — 게임 소스에서 발화 wrapper 호출을 찾아 첫 인자의 문자열 리터럴이 그 게임 phrases 문장의
 *                 부분문자열인지 확인(고정 문장을 고치고 목록·mp3 를 안 고친 경우를 잡는다).
 *                 변수로만 넘기는 호출은 정적 검사 불가 → 건너뜀(--verbose 로 목록).
 *   (c) 배선    — KidsTTS 를 쓰는 게임은 index.html 에 voice/manifest.js → tts.js 순서로 로드하고 phrases/<게임>.mjs 가 있어야 함.
 * 문장 키는 games/_shared/tts.js 의 KidsTTS.textKey 를 그대로 쓴다(lib.mjs).
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { GAMES_DIR, PHRASES_DIR, VOICE_DIR, MANIFEST, ROOT, die, loadTextKey, loadPhrases, listMp3Keys, computeTodo, looseNormalize } from './lib.mjs';

/**
 * 게임별 발화 wrapper(호출 지점) 설정표 — 게임 소스에서 확인한 이름(KidsTTS.speak 로 가는 함수).
 * 새 게임/새 wrapper 를 추가하면 여기도 갱신할 것. 점이 있는 이름은 `a.b(`, 없는 이름은 `x.name(`·`name(` 모두 매칭.
 * `KidsTTS.speak` 직접 호출은 모든 게임에 암묵 포함. 값이 [] 여도 KidsTTS 를 쓰는 게임은 키가 있어야 한다.
 */
const WRAPPERS = {
  'brick-garage': ['BrickSound.speak'],            // js/sound.js speak(text)
  'burger-shop': ['speak'],                         // js/audio.js speak(text) (호출 인자는 전부 LINES.* 변수)
  'color-coloring': ['speak'],                      // js/app.js
  'color-mix': ['speakText', 'speakColorName'],     // index.html (speakColorName → speakText(spokenColorName(name)))
  'dino-hide-seek': ['speak'],                      // game-core.js
  'drive-trip': ['say', 'speak'],                   // js/ui.js say(text) → this.speak(text)
  'fishing': ['speakText'],                         // index.html
  'hangul': ['speakText'],                          // index.html
  'ice-cream-shop': ['speak'],                      // js/game.js
  'pumpkin-train': ['showHint', 'soundManager.speak'], // js/game.js showHint(msg) → js/audio.js soundManager.speak
  'special-vehicles': ['soundManager.speak'],       // js/sound-manager.js (window.soundManager.speak)
  'taekwondo-dance': ['say', 'speak'],              // js/game.js say(text) → js/audio.js speak(text) (인자는 전부 LINES.* 변수)
};
const SKIP_DIRS = new Set(['node_modules', '.git']);
const MANIFEST_SRC = '../_shared/voice/manifest.js';
const TTS_SRC = '../_shared/tts.js';

/* ───────── 인자 ───────── */
const args = { only: null, verbose: false };
for (let i = 2; i < process.argv.length; i++) {
  const v = process.argv[i];
  if (v === '--only') args.only = process.argv[++i];
  else if (v === '--verbose') args.verbose = true;
  else die(`알 수 없는 옵션: ${v}\n사용: node tools/tts/check.mjs [--only <game>] [--verbose]`);
}
if (process.argv.includes('--only') && !args.only) die('--only 값이 없습니다.');

/* ───────── 소스 스캔(주석·문자열·템플릿 인식) ───────── */
const UNESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };

function unescape(raw) {
  return raw.replace(/\\(u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|[\s\S])/g, (m, c, u1, u2, x) => {
    if (u1) return String.fromCodePoint(parseInt(u1, 16));
    if (u2) return String.fromCharCode(parseInt(u2, 16));
    if (x) return String.fromCharCode(parseInt(x, 16));
    return UNESC[c] ?? c;
  });
}

/** code[i] 가 주석 시작이면 끝 위치(다음 읽을 위치), 아니면 -1. */
function skipComment(code, i) {
  if (code[i] !== '/') return -1;
  if (code[i + 1] === '/') { const e = code.indexOf('\n', i); return e < 0 ? code.length : e; }
  if (code[i + 1] === '*') { const e = code.indexOf('*/', i + 2); return e < 0 ? code.length : e + 2; }
  return -1;
}

/** 따옴표 문자열 code[i] ∈ {' "} → { end, text }. */
function readQuoted(code, i) {
  const q = code[i];
  let j = i + 1;
  while (j < code.length && code[j] !== q) {
    if (code[j] === '\\') j++;
    else if (code[j] === '\n') break; // 닫히지 않은 문자열(방어)
    j++;
  }
  return { end: j + 1, text: unescape(code.slice(i + 1, j)) };
}

/**
 * 표현식을 stops 문자(깊이 0)에서 끝날 때까지 훑는다. i 는 시작 위치.
 * 반환: { end(멈춘 위치), lits:[{text,at}], dyn(문자열·+ 외 토큰이 있었나) }
 */
function scanExpr(code, i, stops) {
  const lits = [];
  let dyn = false;
  let depth = 0;
  let prevLit = false; // 직전 토큰이 문자열인가 ('day' === x 비교 피연산자 제외용)
  let afterCmp = false; // 직전 토큰이 비교 연산자인가
  while (i < code.length) {
    const c = code[i];
    const cm = skipComment(code, i);
    if (cm >= 0) { i = cm; continue; }
    if (/\s/.test(c) || c === '+') { i++; continue; }
    const cmp = /^[=!]==?/.exec(code.slice(i, i + 3));
    if (cmp) {
      if (prevLit) lits.pop(); // 'day' === x
      afterCmp = true; prevLit = false; dyn = true; i += cmp[0].length;
      continue;
    }
    if (c === '"' || c === "'") {
      const r = readQuoted(code, i);
      if (afterCmp) dyn = true; // x === 'day' 는 비교 대상이라 발화 문자열이 아님
      else { lits.push({ text: r.text, at: i }); prevLit = true; }
      afterCmp = false;
      i = r.end;
      continue;
    }
    prevLit = false; afterCmp = false;
    if (c === '`') {
      let j = i + 1;
      let buf = '';
      let bufAt = j;
      while (j < code.length && code[j] !== '`') {
        if (code[j] === '\\') { buf += code.slice(j, j + 2); j += 2; continue; }
        if (code[j] === '$' && code[j + 1] === '{') {
          if (buf) lits.push({ text: unescape(buf), at: bufAt });
          buf = '';
          const inner = scanExpr(code, j + 2, new Set(['}']));
          lits.push(...inner.lits);
          dyn = true;
          j = inner.end + 1;
          bufAt = j;
          continue;
        }
        buf += code[j++];
      }
      if (buf) lits.push({ text: unescape(buf), at: bufAt });
      i = j + 1;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') { depth++; dyn = true; i++; continue; }
    if (c === ')' || c === ']' || c === '}') {
      if (depth === 0 && stops.has(c)) return { end: i, lits, dyn };
      depth--; i++; continue;
    }
    if (c === ',' && depth === 0 && stops.has(',')) return { end: i, lits, dyn };
    dyn = true;
    i++;
  }
  return { end: i, lits, dyn };
}

/** 소스에서 wrapper 호출(첫 인자)을 찾는다. 반환: [{ at, name, lits, dyn }]. 문자열·주석 속 이름은 무시. */
function findCalls(code, names) {
  const maskedCode = maskNonCode(code);
  const alts = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const calls = [];
  for (const [list, direct] of [[alts, false], [['KidsTTS\\.speak'], true]]) {
    if (!list.length) continue;
    // 점 없는 이름은 앞에 수신자 체인(this.ui. 등)을 허용하되 KidsTTS.speak 는 암묵 항목이 따로 처리한다.
    const body = list.map((a) => (a.includes('\\.') || direct ? a : `(?<!KidsTTS\\.)${a}`)).join('|');
    const re = new RegExp(`(?<![\\w$])(?:[\\w$]+\\??\\.)*(?:${body})\\s*\\(`, 'g');
    let m;
    while ((m = re.exec(maskedCode))) {
      const open = m.index + m[0].length;
      const before = maskedCode.slice(Math.max(0, m.index - 12), m.index);
      if (/function\s*$/.test(before)) continue; // function speak(text) 정의
      const r = scanExpr(code, open, new Set([',', ')']));
      // 메서드 정의 `speak(text) {` 건너뜀 (닫는 괄호 뒤가 '{')
      if (code[r.end] === ')' && /^\s*\{/.test(code.slice(r.end + 1, r.end + 6)) && !r.lits.length) continue;
      calls.push({ at: m.index, name: m[0].replace(/\s*\($/, ''), lits: r.lits, dyn: r.dyn, direct });
    }
  }
  return calls.sort((a, b) => a.at - b.at);
}

/** 문자열 내용·주석을 공백으로 지운 같은 길이 문자열(정규식 탐색용). 개행 보존. */
function maskNonCode(code) {
  const out = code.split('');
  const blank = (a, b) => { for (let k = a; k < b && k < out.length; k++) if (out[k] !== '\n') out[k] = ' '; };
  let i = 0;
  const walk = (stopAtBrace) => {
    let depth = 0;
    while (i < code.length) {
      const c = code[i];
      const cm = skipComment(code, i);
      if (cm >= 0) { blank(i, cm); i = cm; continue; }
      if (c === '"' || c === "'") { const r = readQuoted(code, i); blank(i, r.end); i = r.end; continue; }
      if (c === '`') {
        const s = i;
        i++;
        while (i < code.length && code[i] !== '`') {
          if (code[i] === '\\') { blank(i, i + 2); i += 2; continue; }
          if (code[i] === '$' && code[i + 1] === '{') { blank(i, i + 2); i += 2; walk(true); continue; }
          blank(i, i + 1); i++;
        }
        blank(i, i + 1); i++;
        void s;
        continue;
      }
      if (stopAtBrace) {
        if (c === '{') depth++;
        else if (c === '}') { if (depth === 0) { blank(i, i + 1); i++; return; } depth--; }
      }
      // 정규식 리터럴 방어: 직전 의미 문자가 연산자/여는 괄호면 /…/ 를 지운다
      if (c === '/' ) {
        const prev = code.slice(0, i).replace(/\s+$/, '').slice(-1);
        if (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev)) {
          let j = i + 1;
          let inClass = false;
          while (j < code.length && code[j] !== '\n') {
            if (code[j] === '\\') { j += 2; continue; }
            if (code[j] === '[') inClass = true;
            else if (code[j] === ']') inClass = false;
            else if (code[j] === '/' && !inClass) break;
            j++;
          }
          if (code[j] === '/') { blank(i, j + 1); i = j + 1; continue; }
        }
      }
      i++;
    }
  };
  walk(false);
  return out.join('');
}

/* ───────── 게임 소스 수집 ───────── */
function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, files);
    else files.push(p);
  }
  return files;
}

/** [{ file, code, base }] — .js 는 통째로, .html 은 인라인 <script> 내용만(base = 파일 내 오프셋, 줄 번호용). */
function codeUnits(gameDir) {
  const units = [];
  for (const f of walk(gameDir)) {
    if (/\.min\.js$/.test(f)) continue;
    if (f.endsWith('.js') || f.endsWith('.mjs')) {
      const text = readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
      units.push({ file: f, text, code: text, base: 0 });
    } else if (f.endsWith('.html')) {
      const text = readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
      for (const m of text.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)) {
        if (/type\s*=\s*["'](?!module|text\/javascript)/i.test(m[1])) continue; // json·템플릿 등 제외
        units.push({ file: f, text, code: m[2], base: m.index + m[0].indexOf(m[2], m[0].indexOf('>')) });
      }
    }
  }
  return units;
}

const lineOf = (text, offset) => text.slice(0, offset).split('\n').length;

/* ───────── 리터럴 검사 ───────── */
const sigLen = (s) => s.replace(/[\s\p{P}\p{S}]/gu, '').length;

function checkLiteral(call, corpus) {
  // 반환: 위반 문자열 배열(없으면 통과). corpus: 정규화된 phrases 문장들.
  const has = (s) => corpus.some((p) => p.includes(s));
  const bad = [];
  if (!call.dyn) {
    const whole = looseNormalize(call.lits.map((l) => l.text).join(''));
    if (sigLen(whole) && !has(whole)) bad.push(whole);
    return bad;
  }
  for (const l of call.lits) {
    const frag = looseNormalize(l.text);
    if (sigLen(frag) >= 2 && !has(frag)) bad.push(frag);
  }
  return bad;
}

/* ───────── main ───────── */
const textKey = await loadTextKey();
const { games, byKey } = await loadPhrases(textKey, { warn: false });
const gameDirs = readdirSync(GAMES_DIR).filter((d) => d !== '_shared' && statSync(join(GAMES_DIR, d)).isDirectory()).sort();

if (args.only && !gameDirs.includes(args.only) && !games[args.only]) {
  die(`--only: 알 수 없는 게임 ${args.only} (있는 게임: ${gameDirs.join(', ')})`);
}
const inScope = (g) => !args.only || g === args.only;

const problems = []; // 실패 사유(요약용)
const summary = {}; // game → { phrases, missing, violations, skipped }
const sum = (g) => (summary[g] ??= { phrases: 0, missing: 0, violations: 0, skipped: 0, wiring: 0 });
const out = (s = '') => console.log(s);

/* (a) 동기화 */
const existing = new Set(await listMp3Keys());
const missingByGame = {};
for (const g of Object.keys(games).filter(inScope)) {
  sum(g).phrases = games[g].length;
  const todo = computeTodo(games, existing, [g]);
  sum(g).missing = todo.size;
  if (todo.size) missingByGame[g] = [...todo.values()];
}
const missingTotal = Object.values(missingByGame).reduce((n, l) => n + l.length, 0);
if (missingTotal) {
  out(`✗ (a) mp3 누락 — 문장 ${missingTotal}개`);
  for (const [g, list] of Object.entries(missingByGame)) {
    const shown = args.verbose ? list : list.slice(0, 10);
    out(`  [${g}] ${list.length}개 누락`);
    for (const t of shown) out(`    - ${t}`);
    if (shown.length < list.length) out(`    … 외 ${list.length - shown.length}개 (--verbose 로 전체)`);
  }
  out('  → node tools/tts/generate.mjs --batch 로 생성 (GEMINI_API_KEY 필요)');
  problems.push(`mp3 누락 ${missingTotal}`);
}

// 고아 mp3 (전체 검사에서만)
let orphans = [];
if (!args.only) {
  orphans = [...existing].filter((k) => !byKey.has(k)).sort();
  if (orphans.length) {
    out(`! 경고: 어느 목록에도 없는 고아 mp3 ${orphans.length}개 (실패 아님) — 정리: node tools/tts/generate.mjs --prune`);
    if (args.verbose) for (const k of orphans) out(`    - ${k}.mp3`);
  }
}

// manifest.js ↔ 실제 파일·목록
{
  let manifestGames = null;
  let manifestErr = null;
  if (!existsSync(MANIFEST)) manifestErr = `${relative(ROOT, MANIFEST)} 가 없습니다.`;
  else {
    const m = /window\.KidsTTSVoice\s*=\s*([\s\S]*?);\s*$/.exec(readFileSync(MANIFEST, 'utf8'));
    try { manifestGames = JSON.parse(m[1]).games || {}; } catch { manifestErr = 'manifest.js 를 파싱하지 못했습니다.'; }
  }
  const diffs = [];
  if (manifestErr) diffs.push(manifestErr);
  else {
    for (const g of Object.keys(games).filter(inScope)) {
      const want = games[g].map((p) => p.key).filter((k) => existing.has(k)).sort();
      const have = (manifestGames[g] || []).slice().sort();
      const extra = have.filter((k) => !want.includes(k));
      const lack = want.filter((k) => !have.includes(k));
      if (extra.length || lack.length) diffs.push(`[${g}] manifest 에 없음 ${lack.length}개 · manifest 에만 있음(파일/목록 없음) ${extra.length}개`);
    }
    if (!args.only) {
      for (const g of Object.keys(manifestGames)) if (!games[g]) diffs.push(`[${g}] manifest 에 있으나 phrases/${g}.mjs 가 없음`);
    }
  }
  if (diffs.length) {
    out('✗ (a) manifest.js 가 실제 파일·목록과 불일치');
    for (const d of diffs) out(`    ${d}`);
    out('  → node tools/tts/generate.mjs --manifest-only (키 불필요)');
    problems.push('manifest 불일치');
  }
}

/* (b) 소스 리터럴 + (c) 배선 */
const violations = [];
const skippedList = [];
const wiring = [];
for (const g of gameDirs.filter(inScope)) {
  const gdir = join(GAMES_DIR, g);
  const units = codeUnits(gdir);
  const names = WRAPPERS[g] || [];
  const corpus = (games[g] || []).map((p) => looseNormalize(p.text));
  let usesTTS = false;
  for (const u of units) {
    if (/\bKidsTTS\b/.test(u.code)) usesTTS = true;
    // Web Speech 직접 호출은 사전 생성 음성을 우회하므로 금지(재생 경로는 _shared/tts.js 하나).
    if (/\b(speechSynthesis|SpeechSynthesisUtterance)\b/.test(u.code)) {
      wiring.push(`[${g}] ${relative(ROOT, u.file).replace(/\\/g, '/')}: speechSynthesis 직접 호출 — KidsTTS.speak 로 교체 필요`);
    }
    for (const c of findCalls(u.code, names)) {
      usesTTS = true;
      const lineNo = lineOf(u.text, u.base + c.at);
      const where = `${relative(ROOT, u.file).replace(/\\/g, '/')}:${lineNo}`;
      if (!c.lits.length) {
        if (!c.direct) { sum(g).skipped++; skippedList.push(`[${g}] ${where}  ${c.name}(변수)`); }
        continue;
      }
      if (!games[g]) continue; // phrases 없음은 (c)에서 실패 처리
      for (const bad of checkLiteral(c, corpus)) {
        sum(g).violations++;
        violations.push(`${where}  ${JSON.stringify(bad)}  [${g}]`);
      }
    }
  }
  if (!usesTTS) continue;
  // (c) 배선
  const idx = join(gdir, 'index.html');
  const html = existsSync(idx) ? readFileSync(idx, 'utf8') : '';
  const iM = html.indexOf(MANIFEST_SRC);
  const iT = html.indexOf(TTS_SRC);
  if (!existsSync(idx)) wiring.push(`[${g}] index.html 없음`);
  else if (iM < 0 || iT < 0) wiring.push(`[${g}] index.html 에 ${iM < 0 ? MANIFEST_SRC : ''}${iM < 0 && iT < 0 ? ' · ' : ''}${iT < 0 ? TTS_SRC : ''} 스크립트 태그가 없음`);
  else if (iM > iT) wiring.push(`[${g}] index.html: ${MANIFEST_SRC} 가 ${TTS_SRC} 보다 먼저 와야 함`);
  if (!games[g]) wiring.push(`[${g}] tools/tts/phrases/${g}.mjs 가 없음`);
  if (!(g in WRAPPERS)) wiring.push(`[${g}] KidsTTS 를 쓰지만 tools/tts/check.mjs 상단 WRAPPERS 설정표에 없음 (wrapper 이름 등록 필요)`);
  sum(g).wiring = wiring.filter((w) => w.startsWith(`[${g}]`)).length;
}

if (violations.length) {
  out(`✗ (b) 소스 리터럴이 phrases 에 없음 — ${violations.length}건 (발화 문장을 고치고 phrases/mp3 를 갱신하지 않았을 수 있음)`);
  for (const v of violations) out(`    ${v}`);
  out('  → tools/tts/phrases/<게임>.mjs 를 같은 문장으로 맞춘 뒤 node tools/tts/generate.mjs --batch');
  problems.push(`리터럴 위반 ${violations.length}`);
}
if (wiring.length) {
  out(`✗ (c) 배선 문제 ${wiring.length}건`);
  for (const w of wiring) out(`    ${w}`);
  problems.push(`배선 ${wiring.length}`);
}
if (args.verbose && skippedList.length) {
  out(`· 변수로만 넘겨 건너뛴 호출 ${skippedList.length}건 (정적 검사 불가 — 데이터 기반 문장은 phrases 가 원본 데이터를 읽어 커버):`);
  for (const s of skippedList) out(`    ${s}`);
}

/* 요약 */
out('\n── 요약 ──');
for (const g of Object.keys(summary).sort()) {
  const s = summary[g];
  out(`  ${g.padEnd(18)} 문장 ${String(s.phrases).padStart(4)} · mp3 누락 ${s.missing} · 리터럴 위반 ${s.violations} · 변수호출 건너뜀 ${s.skipped}${s.wiring ? ` · 배선 문제 ${s.wiring}` : ''}`);
}
if (!args.only) out(`  고아 mp3 ${orphans.length}개 (경고)`);
if (problems.length) {
  out(`\n결과: 실패 — ${problems.join(', ')}`);
  process.exit(1);
}
out('\n결과: 통과');
