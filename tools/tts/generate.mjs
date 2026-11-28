/**
 * 사전 생성 음성(Gemini TTS) 생성 스크립트 — Node 22+, npm 의존 0, ffmpeg/ffprobe는 PATH의 CLI.
 *
 * 사용 (레포 루트에서):
 *   node tools/tts/generate.mjs --dry-run                  # 키 없이: 게임별 문장 수·신규 대상·추정 글자 수
 *   node tools/tts/generate.mjs --only color-mix           # 키 필요: 없는 mp3만 생성(이어서 생성)
 *   node tools/tts/generate.mjs --prune                    # 어느 목록에도 없는 mp3 삭제(명시할 때만)
 *   node tools/tts/generate.mjs --manifest-only            # API 호출 없이 manifest.js만 다시 쓰기(키 불필요)
 *   node tools/tts/generate.mjs --batch                    # Batch API(일일 100회 한도 회피): 100문장씩 배치 제출→60초 폴링→저장. 중단 후 재실행하면 이어받기
 *                                                          #   --batch-timeout-min <n>(기본 180) 초과 시 상태 파일(tools/tts/.batch-state.json) 남기고 종료
 *
 * 키 주입(저장·커밋 금지): 환경변수 GEMINI_API_KEY 또는 --key-file <경로>
 *
 * 입력: tools/tts/phrases/<게임폴더명>.mjs  — export default 문자열 배열
 * 출력: games/_shared/voice/<key>.mp3 + games/_shared/voice/manifest.js(항상 다시 씀)
 * 키(파일명): games/_shared/tts.js 의 KidsTTS.textKey(text) — node:vm으로 tts.js를 실행해 그대로 사용(재구현 X)
 */
import { readdir, readFile, writeFile, mkdir, unlink, copyFile, mkdtemp, rm, access } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import vm from 'node:vm';
import { VOICE, MODEL, buildPrompt } from './prompt.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(HERE, '..', '..');
// TTS_PHRASES_DIR·TTS_VOICE_DIR·TTS_BATCH_STATE_FILE·TTS_BATCH_POLL_MS 는 테스트(fetch 모킹) 전용 오버라이드.
const PHRASES_DIR = process.env.TTS_PHRASES_DIR || join(HERE, 'phrases');
const TTS_JS = join(ROOT, 'games', '_shared', 'tts.js');
const VOICE_DIR = process.env.TTS_VOICE_DIR || join(ROOT, 'games', '_shared', 'voice');
const MANIFEST = join(VOICE_DIR, 'manifest.js');
const BATCH_STATE_FILE = process.env.TTS_BATCH_STATE_FILE || join(HERE, '.batch-state.json');

const CONCURRENCY = 1; // 무료 등급 분당 한도가 낮아 직렬
const REQUEST_TIMEOUT_MS = 180_000;
const BACKOFF_MS = [5000, 10_000, 20_000, 40_000]; // 503·500·타임아웃 재시도(최대 4회)
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const API_URL = `${API_BASE}/models/${MODEL}:generateContent`;
const BATCH_CREATE_URL = `${API_BASE}/models/${MODEL}:batchGenerateContent`;
const BATCH_CHUNK = 100; // 배치당 문장 수(inline 응답 크기를 ~20MB 수준으로 제한)
const BATCH_POLL_MS = Number(process.env.TTS_BATCH_POLL_MS) || 60_000;
const BATCH_TERMINAL = new Set(['BATCH_STATE_SUCCEEDED', 'BATCH_STATE_FAILED', 'BATCH_STATE_CANCELLED', 'BATCH_STATE_EXPIRED']);

/* ───────── 인자 ───────── */
function parseArgs(argv) {
  const a = { dryRun: false, prune: false, manifestOnly: false, only: null, keyFile: null, batch: false, batchTimeoutMin: 180 };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--dry-run') a.dryRun = true;
    else if (v === '--prune') a.prune = true;
    else if (v === '--manifest-only') a.manifestOnly = true;
    else if (v === '--only') a.only = argv[++i];
    else if (v === '--key-file') a.keyFile = argv[++i];
    else if (v === '--batch') a.batch = true;
    else if (v === '--batch-timeout-min') a.batchTimeoutMin = parseFloat(argv[++i]);
    else die(`알 수 없는 옵션: ${v}`);
  }
  if ((argv.includes('--only') && !a.only) || (argv.includes('--key-file') && !a.keyFile)) {
    die('옵션 값이 없습니다.');
  }
  if (!(a.batchTimeoutMin > 0)) die('--batch-timeout-min 은 0보다 큰 숫자여야 합니다.');
  if (a.batch && a.manifestOnly) die('--batch 와 --manifest-only 는 함께 쓸 수 없습니다.');
  return a;
}

function die(msg) {
  console.error(msg);
  process.exit(1);
}

/* ───────── tts.js에서 textKey 가져오기 (vm) ───────── */
async function loadTextKey() {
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

/* ───────── 문장 목록 ───────── */
async function loadPhrases(textKey) {
  const files = (await readdir(PHRASES_DIR)).filter((f) => f.endsWith('.mjs')).sort();
  const games = {}; // game → [{ key, text }]
  const byKey = new Map(); // key → text (정규화 문장) — 게임 간 공유·충돌 검사
  for (const f of files) {
    const game = basename(f, '.mjs');
    const list = (await import(pathToFileURL(join(PHRASES_DIR, f)).href)).default;
    if (!Array.isArray(list)) die(`${f}: export default 가 배열이 아닙니다.`);
    const seen = new Set();
    games[game] = [];
    for (const raw of list) {
      const norm = normalizeForKey(raw);
      const key = textKey(raw);
      if (!key) { console.warn(`경고: ${f} 빈 문장 건너뜀 (${JSON.stringify(raw)})`); continue; }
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

// 키와 같은 기준의 정규화 문자열(공백·줄바꿈 정리). textKey가 같으면 같은 문자열이어야 하므로
// 충돌 검사용이며 키 계산 자체는 tts.js만 쓴다.
function normalizeForKey(raw) {
  return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
}

/* ───────── 파일 유틸 ───────── */
async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

async function listMp3Keys() {
  try {
    return (await readdir(VOICE_DIR)).filter((f) => f.endsWith('.mp3')).map((f) => basename(f, '.mp3'));
  } catch {
    return [];
  }
}

async function writeManifest(games) {
  await mkdir(VOICE_DIR, { recursive: true });
  const out = {};
  for (const game of Object.keys(games).sort()) {
    const keys = [];
    for (const { key } of games[game]) {
      if (await exists(join(VOICE_DIR, `${key}.mp3`))) keys.push(key);
    }
    keys.sort();
    if (keys.length) out[game] = keys;
  }
  const body =
    '// GENERATED by tools/tts/generate.mjs — do not edit.\n' +
    '// 재생성: node tools/tts/generate.mjs --manifest-only\n' +
    `window.KidsTTSVoice = ${JSON.stringify({ v: 1, voice: VOICE, games: out }, null, 2)};\n`;
  await writeFile(MANIFEST, body, 'utf8');
  return out;
}

/* ───────── ffmpeg ───────── */
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => reject(new Error(`${cmd} 실행 실패: ${e.message}`)));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} 종료 코드 ${code}: ${err.slice(-400)}`))));
  });
}

// 앞뒤 무음 제거(-45dB, 0.08s 남김; 뒤쪽은 areverse 로 앞쪽과 같은 필터 재사용) → mono 24kHz mp3 32kbps
const SILENCE = 'silenceremove=start_periods=1:start_duration=0:start_threshold=-45dB:start_silence=0.08';
async function toMp3(wavPath, mp3Path) {
  await run('ffmpeg', [
    '-y', '-v', 'error', '-i', wavPath,
    '-af', `${SILENCE},areverse,${SILENCE},areverse`,
    '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '32k', mp3Path,
  ]);
}

async function durationSec(path) {
  const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]);
  return parseFloat(out.trim());
}

/* ───────── Gemini 호출 ───────── */
function wrapPcmAsWav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

class QuotaError extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 일반 generateContent 와 batch 의 request 가 공유하는 body (프롬프트·목소리·generationConfig)
function buildGenerateBody(line) {
  return {
    contents: [{ parts: [{ text: buildPrompt(line) }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } },
    },
  };
}

// generateContent 응답(JSON) → WAV Buffer | null. raw PCM 이면 헤더 부착(방어).
function extractWav(json) {
  const part = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) return null;
  const buf = Buffer.from(part.inlineData.data, 'base64');
  return buf.subarray(0, 4).toString('latin1') === 'RIFF' ? buf : wrapPcmAsWav(buf);
}

// 반환: WAV Buffer. 429 → QuotaError. 그 외 영구 실패 → Error.
async function requestAudio(apiKey, line) {
  const body = JSON.stringify(buildGenerateBody(line));
  let lastErr = null;
  let rateWaits = 0;
  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
    if (attempt > 0) await sleep(BACKOFF_MS[attempt - 1]);
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      lastErr = new Error(`네트워크/타임아웃: ${e.name}`);
      continue; // 타임아웃·네트워크 오류는 재시도
    }
    if (res.status === 429) {
      // 분당 한도(무료 등급에서 잦음)는 retryDelay만큼 기다렸다 재시도, 일일 한도(PerDay)만 중단.
      const j = await res.json().catch(() => ({}));
      const details = j?.error?.details || [];
      const perDay = details.some((d) => (d.violations || []).some((v) => /PerDay/i.test(v.quotaId || '')));
      if (perDay || rateWaits >= 30) throw new QuotaError('429');
      const delay = details.find((d) => d.retryDelay)?.retryDelay;
      const waitMs = (parseFloat(delay) || 30) * 1000 + 1000;
      console.log(`  429(분당 한도) — ${Math.round(waitMs / 1000)}초 대기 후 재시도`);
      rateWaits++;
      attempt--; // 백오프 횟수는 소모하지 않음
      await sleep(waitMs);
      continue;
    }
    if (res.status === 500 || res.status === 503) {
      lastErr = new Error(`HTTP ${res.status}`);
      continue;
    }
    if (!res.ok) {
      const t = (await res.text().catch(() => '')).slice(0, 300);
      throw new Error(`HTTP ${res.status} ${t}`);
    }
    const json = await res.json();
    const wav = extractWav(json);
    if (!wav) {
      lastErr = new Error('응답에 오디오 없음');
      continue;
    }
    return wav;
  }
  throw lastErr || new Error('재시도 초과');
}

/* ───────── 한 문장 처리 (WAV → 무음 제거 → mp3 → 길이 검사 → 저장) ───────── */
async function processWav(tmp, key, text, wavBuf) {
  const maxSec = text.length * 0.45 + 2.5;
  const wav = join(tmp, `${key}.wav`);
  const mp3 = join(tmp, `${key}.mp3`);
  let dur = 0;
  await writeFile(wav, wavBuf);
  try {
    await toMp3(wav, mp3);
    dur = await durationSec(mp3);
  } finally {
    await rm(wav, { force: true });
  }
  if (dur > 0 && dur <= maxSec) {
    await copyFile(mp3, join(VOICE_DIR, `${key}.mp3`));
    await rm(mp3, { force: true });
    return { ok: true, dur };
  }
  await rm(mp3, { force: true });
  return { ok: false, warn: `길이 이상 ${dur.toFixed(1)}s > ${maxSec.toFixed(1)}s (지시문 낭독 의심): ${text}` };
}

async function generateOne(apiKey, tmp, key, text) {
  let r = null;
  for (let round = 0; round < 2; round++) { // 이상 길이면 1회 재생성
    r = await processWav(tmp, key, text, await requestAudio(apiKey, text));
    if (r.ok) return r;
  }
  return r;
}

/* ───────── Batch API ───────── */
async function loadBatchState() {
  let raw;
  try {
    raw = await readFile(BATCH_STATE_FILE, 'utf8');
  } catch {
    return [];
  }
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error('배열이 아님');
    return list;
  } catch (e) {
    // 깨진 상태 파일을 무시하고 새로 제출하면 중복 제출 위험 → 중단
    die(`상태 파일을 읽을 수 없습니다(${BATCH_STATE_FILE}): ${e.message}\n확인 후 수정하거나 삭제하세요.`);
  }
}

async function saveBatchState(state) {
  await writeFile(BATCH_STATE_FILE, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

async function quotaInfo(res) {
  const j = await res.json().catch(() => ({}));
  const ids = [];
  for (const d of j?.error?.details || []) for (const v of d.violations || []) if (v.quotaId) ids.push(v.quotaId);
  return `${j?.error?.message ? j.error.message.slice(0, 300) : '(메시지 없음)'} quotaId=[${ids.join(', ')}]`;
}

// 배치 1개 생성 → "batches/<id>". 429 → QuotaError(message=상세). 5xx·네트워크는 백오프 재시도.
async function createBatch(apiKey, displayName, entries) {
  const body = JSON.stringify({
    batch: {
      display_name: displayName,
      input_config: {
        requests: {
          requests: entries.map(([key, text]) => ({ request: buildGenerateBody(text), metadata: { key } })),
        },
      },
    },
  });
  let lastErr = null;
  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
    if (attempt > 0) await sleep(BACKOFF_MS[attempt - 1]);
    let res;
    try {
      res = await fetch(BATCH_CREATE_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      lastErr = new Error(`네트워크/타임아웃: ${e.name}`);
      continue;
    }
    if (res.status === 429) throw new QuotaError(await quotaInfo(res));
    if (res.status === 500 || res.status === 503) {
      lastErr = new Error(`HTTP ${res.status}`);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}`);
    const json = await res.json();
    if (!json?.name) throw new Error(`응답에 batch name 없음: ${JSON.stringify(json).slice(0, 200)}`);
    return json.name;
  }
  throw lastErr || new Error('재시도 초과');
}

// 조회 응답 → { state, stats, items|null }. 상태는 metadata.state 우선, 없으면 done/response.* 방어 탐색.
function parseBatchStatus(j) {
  let state = j?.metadata?.state ?? j?.response?.metadata?.state ?? j?.state ?? null;
  if (!BATCH_TERMINAL.has(state) && j?.done === true) state = j.error ? 'BATCH_STATE_FAILED' : 'BATCH_STATE_SUCCEEDED';
  let items = null;
  for (const c of [j?.metadata?.output, j?.response?.output, j?.response, j?.output]) {
    const arr = c?.inlinedResponses?.inlinedResponses ?? (Array.isArray(c?.inlinedResponses) ? c.inlinedResponses : null);
    if (Array.isArray(arr)) { items = arr; break; }
  }
  const stats = j?.metadata?.batchStats ?? j?.response?.metadata?.batchStats ?? null;
  return { state, stats, items, error: j?.error?.message || null };
}

async function fetchBatch(apiKey, name) {
  const res = await fetch(`${API_BASE}/${name}`, {
    headers: { 'x-goog-api-key': apiKey },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return parseBatchStatus(await res.json());
}

// 종료된 배치 1개의 결과를 저장. 실패·경고는 res 에 누적(저장 안 함 → 다음 --batch 에서 재대상).
async function processBatchResult(batch, status, tmp, byKey, res) {
  const label = (key) => `${key} ${JSON.stringify(byKey.get(key) ?? '')}`;
  if (status.state !== 'BATCH_STATE_SUCCEEDED') {
    for (const key of batch.keys) res.failures.push(`${label(key)}: 배치 ${batch.name} ${status.state}${status.error ? ` (${status.error})` : ''}`);
    return;
  }
  if (!status.items) {
    for (const key of batch.keys) res.failures.push(`${label(key)}: 배치 ${batch.name} 성공했으나 inline 응답 없음(responsesFile 미지원)`);
    return;
  }
  const seen = new Set();
  for (let idx = 0; idx < status.items.length; idx++) {
    const it = status.items[idx];
    const key = it?.metadata?.key ?? batch.keys[idx];
    const text = byKey.get(key);
    if (!key || text === undefined) { res.failures.push(`(알 수 없는 키 ${key}) 배치 ${batch.name} 항목 ${idx}`); continue; }
    seen.add(key);
    if (!it.response) {
      res.failures.push(`${label(key)}: ${it.error ? `항목 error ${JSON.stringify(it.error).slice(0, 200)}` : '응답 없음'}`);
      continue;
    }
    const wavBuf = extractWav(it.response);
    if (!wavBuf) { res.failures.push(`${label(key)}: 응답에 오디오 없음`); continue; }
    try {
      const r = await processWav(tmp, key, text, wavBuf);
      if (r.ok) res.generated++;
      else res.warnings.push(r.warn); // 배치 모드는 재생성하지 않음 — 다음 --batch 실행에서 다시 대상
    } catch (e) {
      res.failures.push(`${label(key)}: ${e.message}`);
    }
  }
  for (const key of batch.keys) if (!seen.has(key)) res.failures.push(`${label(key)}: 배치 응답에 누락`);
}

async function runBatchMode({ args, apiKey, games, byKey, todo, state }) {
  const res = { generated: 0, failures: [], warnings: [] };
  const pending = new Set(state.filter((b) => !b.done).flatMap((b) => b.keys));
  const entries = [...todo.entries()].filter(([k]) => !pending.has(k));
  const chunks = [];
  for (let i = 0; i < entries.length; i += BATCH_CHUNK) chunks.push(entries.slice(i, i + BATCH_CHUNK));
  console.log(`\nBatch: 이어받을 미완료 배치 ${state.filter((b) => !b.done).length}개 · 새로 제출 ${chunks.length}개(문장 ${entries.length}개)`);

  await mkdir(VOICE_DIR, { recursive: true });
  const tmp = await mkdtemp(join(tmpdir(), 'kids-tts-'));
  let quotaHit = false;
  let timedOut = false;
  try {
    // 1) 새 배치 생성 — 만들자마자 상태 파일에 저장(중복 제출 방지)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    for (let n = 0; n < chunks.length; n++) {
      try {
        const name = await createBatch(apiKey, `kids-tts-${stamp}-${n + 1}`, chunks[n]);
        state.push({ name, keys: chunks[n].map(([k]) => k), createdAt: new Date().toISOString(), done: false });
        await saveBatchState(state);
        console.log(`  배치 생성 ${n + 1}/${chunks.length}: ${name} (${chunks[n].length}문장)`);
      } catch (e) {
        if (e instanceof QuotaError) {
          quotaHit = true;
          console.log(`  배치 생성 429: ${e.message}\n  → 남은 ${chunks.length - n}개 배치는 만들지 않고, 이미 만든 배치만 계속 폴링합니다.`);
        } else {
          console.log(`  배치 생성 실패(${e.message}) → 이후 제출 중단, 이미 만든 배치만 폴링합니다.`);
          res.failures.push(`배치 생성 ${n + 1}/${chunks.length}: ${e.message}`);
        }
        break;
      }
    }

    // 2) 폴링 — 모든 미완료 배치 동시 조회
    const t0 = Date.now();
    for (;;) {
      const live = state.filter((b) => !b.done);
      if (!live.length) break;
      const statuses = await Promise.all(live.map((b) => fetchBatch(apiKey, b.name).catch((e) => ({ fetchError: e.message }))));
      for (let i = 0; i < live.length; i++) {
        const b = live[i];
        const st = statuses[i];
        if (st.fetchError) { console.log(`  [${b.name}] 조회 실패: ${st.fetchError} (다음 주기에 재시도)`); continue; }
        console.log(`  [${b.name}] ${st.state ?? '(state 없음)'}${st.stats ? ` ${JSON.stringify(st.stats)}` : ''}`);
        if (!BATCH_TERMINAL.has(st.state)) continue;
        await processBatchResult(b, st, tmp, byKey, res);
        b.done = true;
        await saveBatchState(state);
        await writeManifest(games);
      }
      if (!state.some((b) => !b.done)) break;
      if (Date.now() - t0 > args.batchTimeoutMin * 60_000) { timedOut = true; break; }
      await sleep(BATCH_POLL_MS);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }

  const manifest = await writeManifest(games);
  const remaining = state.filter((b) => !b.done).length;
  if (!remaining) await rm(BATCH_STATE_FILE, { force: true });
  const voiceCount = Object.values(manifest).reduce((n, l) => n + l.length, 0);

  console.log('\n── 요약 (batch) ──');
  console.log(`생성 ${res.generated} · 실패 ${res.failures.length} · 경고 ${res.warnings.length} · 남은 배치 ${remaining}`);
  console.log(`manifest: ${voiceCount}개 키 (${Object.entries(manifest).map(([g, l]) => `${g} ${l.length}`).join(', ') || '음성 0개'})`);
  if (timedOut) console.log(`--batch-timeout-min ${args.batchTimeoutMin} 초과 — 상태 파일(${BATCH_STATE_FILE})을 남기고 종료합니다. 같은 명령을 다시 실행하면 이어받습니다.`);
  if (quotaHit) console.log('배치 생성이 429로 막혀 일부 문장은 제출되지 않았습니다. 한도가 풀린 뒤 --batch 를 다시 실행하세요.');
  for (const f of res.failures) console.log(`실패: ${f}`);
  for (const w of res.warnings) console.log(`경고: ${w}`);
  if (res.failures.length || res.warnings.length || quotaHit || remaining) process.exitCode = 2;
}

/* ───────── main ───────── */
async function main() {
  const args = parseArgs(process.argv.slice(2));
  const textKey = await loadTextKey();
  const { games, byKey } = await loadPhrases(textKey);

  if (args.only && !games[args.only]) die(`--only: phrases/${args.only}.mjs 가 없습니다. (있는 게임: ${Object.keys(games).join(', ') || '없음'})`);
  const targetGames = Object.keys(games).filter((g) => !args.only || g === args.only);

  // 신규 생성 대상 (키 단위 중복 제거 — 여러 게임이 같은 문장이면 파일 1개 공유)
  const existing = new Set(await listMp3Keys());
  const batchState = args.batch ? await loadBatchState() : [];
  const pendingKeys = new Set(batchState.filter((b) => !b.done).flatMap((b) => b.keys)); // 미완료 배치에 든 키는 새 대상에서 제외
  const todo = new Map(); // key → text
  console.log(`게임별 문장 (목소리 ${VOICE}, 모델 ${MODEL})`);
  for (const g of targetGames) {
    let fresh = 0;
    let chars = 0;
    for (const { key, text } of games[g]) {
      if (!existing.has(key) && !pendingKeys.has(key)) {
        fresh++;
        chars += text.length;
        todo.set(key, text);
      }
    }
    console.log(`  ${g}: 문장 ${games[g].length}개 · 신규 생성 ${fresh}개 · 신규 추정 ${chars}자`);
  }

  if (args.dryRun) {
    console.log(`(dry-run) 고유 신규 대상 ${todo.size}개. 파일·manifest는 건드리지 않았습니다.`);
    if (args.batch) {
      const n = Math.ceil(todo.size / BATCH_CHUNK);
      const last = todo.size % BATCH_CHUNK || (todo.size ? BATCH_CHUNK : 0);
      console.log(`(dry-run) --batch: 새 배치 ${n}개 (청크 ${BATCH_CHUNK}문장${n > 1 ? `, 마지막 ${last}문장` : ''}) · 이어받을 미완료 배치 ${batchState.filter((b) => !b.done).length}개(문장 ${pendingKeys.size}개)`);
    }
    return;
  }

  // --prune: 모든 phrases 목록(필터와 무관)에 없는 mp3 삭제
  if (args.prune) {
    let removed = 0;
    for (const key of existing) {
      if (!byKey.has(key)) {
        await unlink(join(VOICE_DIR, `${key}.mp3`));
        existing.delete(key);
        removed++;
      }
    }
    console.log(`prune: ${removed}개 삭제`);
  }

  const skipped = [...new Set(targetGames.flatMap((g) => games[g].map((p) => p.key)))].filter((k) => existing.has(k)).length;
  let generated = 0;
  const failures = [];
  const warnings = [];
  let quotaHit = false;

  const needKey = args.batch ? todo.size > 0 || pendingKeys.size > 0 : todo.size > 0 && !args.manifestOnly;
  if (args.batch && !needKey) {
    const manifest = await writeManifest(games);
    console.log(`\nBatch: 새로 만들 문장도 이어받을 배치도 없습니다. manifest ${Object.values(manifest).reduce((n, l) => n + l.length, 0)}개 키.`);
    return;
  }
  if (needKey) {
    let apiKey = process.env.GEMINI_API_KEY || '';
    if (!apiKey && args.keyFile) apiKey = (await readFile(args.keyFile, 'utf8')).trim();
    if (!apiKey) {
      console.error(
        '\nAPI 키가 없어 생성할 수 없습니다.\n' +
        '  - 환경변수: GEMINI_API_KEY=<키> node tools/tts/generate.mjs --only <game>\n' +
        '  - 또는 키 파일: node tools/tts/generate.mjs --only <game> --key-file <경로>  (레포 밖에 보관, 커밋 금지)\n' +
        '  - 키 없이 가능: --dry-run, --manifest-only, --prune'
      );
      await writeManifest(games); // 지금 있는 파일 기준으로 manifest는 정리해 둔다
      process.exit(1);
    }

    if (args.batch) {
      await runBatchMode({ args, apiKey, games, byKey, todo, state: batchState });
      return;
    }

    await mkdir(VOICE_DIR, { recursive: true });
    const tmp = await mkdtemp(join(tmpdir(), 'kids-tts-'));
    const queue = [...todo.entries()];
    let done = 0;
    const total = queue.length;

    async function worker() {
      while (!quotaHit && queue.length) {
        const [key, text] = queue.shift();
        try {
          const r = await generateOne(apiKey, tmp, key, text);
          if (r.ok) generated++;
          else warnings.push(r.warn);
        } catch (e) {
          if (e instanceof QuotaError) {
            quotaHit = true;
            queue.unshift([key, text]);
            return;
          }
          failures.push(`${key} ${JSON.stringify(text)}: ${e.message}`);
        }
        done++;
        if (done % 5 === 0 || done === total) console.log(`  진행 ${done}/${total}`);
      }
    }

    try {
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }

  const manifest = await writeManifest(games);
  const voiceCount = Object.values(manifest).reduce((n, l) => n + l.length, 0);

  console.log('\n── 요약 ──');
  console.log(`생성 ${generated} · 건너뜀(이미 있음) ${skipped} · 실패 ${failures.length} · 경고 ${warnings.length}`);
  console.log(`manifest: ${voiceCount}개 키 (${Object.entries(manifest).map(([g, l]) => `${g} ${l.length}`).join(', ') || '음성 0개'})`);
  if (quotaHit) console.log('429(일일 한도·PerDay) — 여기서 중단했습니다. 만든 파일은 유지. 한도가 풀린 뒤 같은 명령을 다시 실행하면 이어서 생성합니다.');
  for (const f of failures) console.log(`실패: ${f}`);
  for (const w of warnings) console.log(`경고: ${w}`);
  if (failures.length || quotaHit) process.exitCode = 2;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
