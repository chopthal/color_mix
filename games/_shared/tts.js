/*
 * KidsTTS — 키즈 게임 공용 음성 모듈 (사전 생성 음성 파일 → 없으면 Web Speech 폴백)
 * window.KidsTTS 하나만 노출. 외부 의존 없음. 클래식 스크립트(모듈 아님).
 *
 *   KidsTTS.speak(text, { onend })  이전 발화를 끊고 한국어로 읽기
 *   KidsTTS.cancel()                발화 중단(남은 조각 폐기)
 *   KidsTTS.unlock()                iOS/Safari unlock (1회, 첫 제스처에 자동 실행)
 *   KidsTTS.isAvailable()           Web Speech 지원 여부
 *   KidsTTS.textKey(text)           문장 → 음성 파일 키(FNV-1a 32bit hex 8자리, 생성 스크립트와 공유)
 *
 * 문장 키가 window.KidsTTSVoice(voice/manifest.js)에 있으면 voice/<key>.mp3를 Web Audio로 재생,
 * 아니면(또는 fetch/decode 실패 시) Web Speech로 읽는다. 말투(rate/pitch)는 고정.
 */
(function () {
  'use strict';

  if (window.KidsTTS) return;

  var LANG = 'ko-KR';
  var RATE = 0.9;
  var PITCH = 1.05;
  var VOLUME = 1;
  var MAX_CHUNK = 80;      // 이보다 긴 문장은 문장 부호 기준으로 나눠 읽는다 (Web Speech 경로만)
  var IOS_DELAY_MS = 50;   // iOS는 cancel 직후 speak이 씹혀서 지연
  var VOICE_CACHE_MAX = 40;     // 디코드된 음성 버퍼 캐시 개수
  var PREFETCH_DELAY_MS = 1500; // 로드 후 음성 파일 예열 시작 지연

  var synth = null;
  try { synth = window.speechSynthesis || null; } catch (e) { synth = null; }

  var voice = null;          // 선택된 한국어 voice
  var voicesLoaded = false;  // getVoices()가 1개 이상 돌려줬는가
  var token = 0;             // cancel/새 speak마다 증가 — 낡은 콜백 무시용
  var timer = 0;             // iOS 지연 타이머
  var current = null;        // 발화 중 utterance (GC로 onend 유실 방지용 참조)
  var unlocked = false;

  // 사전 생성 음성(파일) 상태
  var voiceKeys = null;      // manifest의 모든 게임 키 합집합 (Set). 음성 0개면 null
  var voiceBase = '';        // tts.js 기준 './voice/' 절대 URL
  var audioCtx = null;       // tts.js 전용 AudioContext (지연 생성)
  var bufferCache = new Map(); // key → AudioBuffer (삽입순 = 오래된 순)
  var playing = null;        // 재생 중 AudioBufferSourceNode

  var isAppleTouch = false;
  try {
    isAppleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  } catch (e) { isAppleTouch = false; }

  // 이모지/픽토그램 제거용. \p{...}는 구형 엔진에서 파싱 에러라 생성자로 만든다.
  var pictoRe = null;
  try { pictoRe = new RegExp('\\p{Extended_Pictographic}', 'gu'); } catch (e) { pictoRe = null; }

  function isAvailable() {
    return !!(synth && typeof window.SpeechSynthesisUtterance === 'function');
  }

  /* ───────── voice 선택 ───────── */
  function scoreVoice(v) {
    var name = v.name || '';
    var s = 0;
    if (/Natural|Online|Neural/i.test(name)) s += 4;
    if (/Premium|Enhanced|향상/i.test(name)) s += 3;
    if (/Google/i.test(name)) s += 3;
    if (/Yuna|유나|SunHi|선희/i.test(name)) s += 2;
    if (v.localService === false) s += 1;
    return s;
  }

  function refreshVoices() {
    var list = [];
    try { list = synth.getVoices() || []; } catch (e) { list = []; }
    voicesLoaded = list.length > 0;
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!/^ko/i.test(v.lang || '')) continue;
      var sc = scoreVoice(v);
      if (sc > bestScore) { best = v; bestScore = sc; }
    }
    voice = best;
  }

  if (isAvailable()) {
    refreshVoices();
    try { synth.addEventListener('voiceschanged', refreshVoices); } catch (e) { /* ignore */ }
  }

  /* ───────── 텍스트 정리 ───────── */
  function normalize(text) {
    var s = String(text == null ? '' : text);
    if (pictoRe) {
      try { s = s.replace(pictoRe, ' '); } catch (e) { /* ignore */ }
    }
    s = s.replace(/[︎️‍]/g, '');
    s = s.replace(/[^\S\n]+/g, ' ');           // 줄바꿈 외 공백 정리
    s = s.replace(/ ?\n[ \n]*/g, '\n');         // 줄바꿈 주변 정리
    return s.replace(/^\s+|\s+$/g, '');
  }

  function splitChunks(s) {
    if (s.length <= MAX_CHUNK) return [s.replace(/\n/g, ' ')];
    var parts = s.match(/[^.!?…\n]+(?:[.!?…]+|\n|$)/g) || [s];
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].replace(/\n/g, ' ').replace(/^\s+|\s+$/g, '');
      if (p) out.push(p);
    }
    return out.length ? out : [s.replace(/\n/g, ' ')];
  }

  /* ───────── 문장 키 (생성 스크립트 tools/tts/generate.mjs와 단일 소스) ───────── */
  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        var d = str.charCodeAt(i + 1);
        if (d >= 0xDC00 && d <= 0xDFFF) {
          c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00);
          i++;
        }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  // normalize 결과(줄바꿈은 공백)의 UTF-8 바이트에 FNV-1a 32bit → 소문자 hex 8자리. 빈 문장은 ''.
  function textKey(text) {
    var s = normalize(text).replace(/\n/g, ' ');
    if (!s) return '';
    var bytes = utf8Bytes(s);
    var h = 0x811c9dc5;
    for (var i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  /* ───────── 사전 생성 음성 파일 재생 (Web Audio) ───────── */
  function initVoice() {
    var m = window.KidsTTSVoice;
    if (!m || !m.games) return;
    var set = new Set();
    for (var g in m.games) {
      if (!Object.prototype.hasOwnProperty.call(m.games, g)) continue;
      var arr = m.games[g];
      for (var i = 0; i < arr.length; i++) set.add(arr[i]);
    }
    if (!set.size) return;
    try {
      var src = document.currentScript && document.currentScript.src;
      if (src) voiceBase = new URL('voice/', src).href;
    } catch (e) { voiceBase = ''; }
    if (voiceBase) voiceKeys = set;
  }

  function getAudioCtx() {
    if (audioCtx) return audioCtx;
    try {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (Ctor) audioCtx = new Ctor();
    } catch (e) { audioCtx = null; }
    return audioCtx;
  }

  function resumeCtx(ctx) {
    try {
      if (ctx.state === 'suspended' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
  }

  // Safari 구버전은 decodeAudioData가 콜백형만 지원 — Promise·콜백 둘 다 받는다
  function decodeAudio(ctx, buf) {
    return new Promise(function (resolve, reject) {
      try {
        var p = ctx.decodeAudioData(buf, resolve, reject);
        if (p && typeof p.then === 'function') p.then(resolve, reject);
      } catch (e) { reject(e); }
    });
  }

  function loadVoice(key, ctx) {
    var hit = bufferCache.get(key);
    if (hit) return Promise.resolve(hit);
    return fetch(voiceBase + key + '.mp3').then(function (res) {
      if (!res.ok) throw new Error('voice ' + res.status);
      return res.arrayBuffer();
    }).then(function (ab) {
      return decodeAudio(ctx, ab);
    }).then(function (audio) {
      if (!bufferCache.has(key)) {
        bufferCache.set(key, audio);
        while (bufferCache.size > VOICE_CACHE_MAX) {
          bufferCache.delete(bufferCache.keys().next().value);
        }
      }
      return audio;
    });
  }

  function stopPlaying() {
    var src = playing;
    playing = null;
    if (!src) return;
    src.onended = null;
    try { src.stop(); } catch (e) { /* ignore */ }
    try { src.disconnect(); } catch (e) { /* ignore */ }
  }

  // fetch/decode/재생 시작이 실패하면 fallback()으로 이 호출만 Web Speech로 읽는다(조용히).
  function playVoice(key, onend, my, fallback) {
    var ctx = getAudioCtx();
    if (!ctx || typeof fetch !== 'function') { fallback(); return; }
    resumeCtx(ctx);
    loadVoice(key, ctx).then(function (audio) {
      if (my !== token) return;
      var src = ctx.createBufferSource();
      src.buffer = audio;
      src.connect(ctx.destination);
      src.onended = function () {
        if (my !== token || playing !== src) return;
        playing = null;
        try { src.disconnect(); } catch (e) { /* ignore */ }
        if (typeof onend === 'function') {
          try { onend(); } catch (e) { /* ignore */ }
        }
      };
      playing = src;
      resumeCtx(ctx);
      src.start(0);
    }).catch(function () {
      if (my !== token) return;
      playing = null;
      fallback();
    });
  }

  // 서비스워커 캐시 예열: 이 게임의 음성 파일만 순차 fetch(디코드 X, 동시 1개, 실패 무시)
  function prefetchGameVoices() {
    if (!voiceKeys || typeof fetch !== 'function') return;
    var name = '';
    try {
      var m = /\/games\/([^\/]+)\//.exec(window.location.pathname);
      if (m) name = m[1];
    } catch (e) { name = ''; }
    var list = name && window.KidsTTSVoice.games[name];
    if (!list || !list.length) return;
    var i = 0;
    function next() {
      if (i >= list.length) return;
      fetch(voiceBase + list[i++] + '.mp3')
        .then(function (res) { return res.ok ? res.arrayBuffer() : null; })
        .then(next, next);
    }
    setTimeout(next, PREFETCH_DELAY_MS);
  }

  /* ───────── 발화 ───────── */
  function stopAll() {
    token++;
    if (timer) { clearTimeout(timer); timer = 0; }
    current = null;
    stopPlaying();
    if (synth) {
      try { synth.cancel(); } catch (e) { /* ignore */ }
    }
  }

  function cancel() {
    stopAll();
  }

  function speakChunks(chunks, onend, my) {
    var idx = 0;

    function next() {
      if (my !== token) return;
      if (idx >= chunks.length) {
        current = null;
        if (typeof onend === 'function') {
          try { onend(); } catch (e) { /* ignore */ }
        }
        return;
      }
      var u;
      try {
        u = new window.SpeechSynthesisUtterance(chunks[idx++]);
        u.lang = LANG;
        u.rate = RATE;
        u.pitch = PITCH;
        u.volume = VOLUME;
        if (voice) {
          try { u.voice = voice; } catch (e) { /* voice 지정 실패 시 lang만으로 발화 */ }
        }
        u.onend = next;
        u.onerror = next;  // cancel로 인한 error는 token 불일치로 걸러진다
        current = u;
        synth.speak(u);
      } catch (e) {
        current = null;
      }
    }

    next();
  }

  function speakWebSpeech(s, onend, my) {
    if (!isAvailable() || my !== token) return;

    if (!voice) refreshVoices();
    // 목록은 로드됐는데 한국어 voice가 없으면 영어 음성이 엉터리로 읽으므로 발화하지 않는다.
    if (voicesLoaded && !voice) return;

    var chunks = splitChunks(s);

    if (isAppleTouch) {
      timer = setTimeout(function () {
        timer = 0;
        speakChunks(chunks, onend, my);
      }, IOS_DELAY_MS);
    } else {
      speakChunks(chunks, onend, my);
    }
  }

  function speak(text, opts) {
    var onend = opts && opts.onend;

    // 이전 발화 중단은 텍스트가 비었어도 일어난다(기존 게임 동작과 동일)
    stopAll();

    var s = normalize(text);
    if (!s) return;

    var my = token;

    // 사전 생성 음성이 있으면 파일을 문장 통째로 재생(분할 X). 실패 시 이 호출만 Web Speech로.
    if (voiceKeys && voiceKeys.has(textKey(s))) {
      playVoice(textKey(s), onend, my, function () { speakWebSpeech(s, onend, my); });
      return;
    }

    speakWebSpeech(s, onend, my);
  }

  /* ───────── unlock (iOS/Safari 첫 제스처) ───────── */
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    // 제스처 이전에 걸린 발화(로드 직후 인사 등)는 어차피 막히므로 버리고, 무음 발화로 엔진을 연다.
    token++;
    if (timer) { clearTimeout(timer); timer = 0; }
    current = null;
    if (isAvailable()) {
      try {
        var u = new window.SpeechSynthesisUtterance(' ');
        u.volume = 0;
        u.lang = LANG;
        synth.speak(u);
        synth.cancel();
      } catch (e) { /* ignore */ }
    }
    // iOS Web Audio unlock: 제스처 안에서 컨텍스트 생성·resume + 1샘플 무음 재생
    if (voiceKeys) {
      var ctx = getAudioCtx();
      if (ctx) {
        resumeCtx(ctx);
        try {
          var src = ctx.createBufferSource();
          src.buffer = ctx.createBuffer(1, 1, 22050);
          src.connect(ctx.destination);
          src.start(0);
        } catch (e) { /* ignore */ }
      }
    }
  }

  var gestureEvents = ['pointerdown', 'touchend', 'keydown'];

  function onFirstGesture() {
    for (var i = 0; i < gestureEvents.length; i++) {
      document.removeEventListener(gestureEvents[i], onFirstGesture, true);
    }
    unlock();
  }

  initVoice();

  if (isAvailable() || voiceKeys) {
    for (var gi = 0; gi < gestureEvents.length; gi++) {
      document.addEventListener(gestureEvents[gi], onFirstGesture, true);
    }
  }

  window.KidsTTS = {
    speak: speak,
    cancel: cancel,
    unlock: unlock,
    isAvailable: isAvailable,
    textKey: textKey
  };

  prefetchGameVoices();
})();
