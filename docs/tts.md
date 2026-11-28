# TTS(음성 안내) 설계

> 합의일 2026-11-28. 목표: 기기 내장 음성 편차를 없애고 모든 게임에서 같은 고품질 목소리.

## 구조

- **재생 경로는 `games/_shared/tts.js`(`window.KidsTTS`) 하나.** 게임 코드에서 `speechSynthesis` 직접 호출 금지.
  - API·기본값(rate 0.9 / pitch 1.05)·voice 우선순위: `games/_shared/README.md` KidsTTS 절.
  - 게임 wrapper는 자기 음소거 조건만 체크하고 `KidsTTS.speak(text)` 호출.
- **사전 생성 음성(2단계):** `speak(text)` → 문장 키(`KidsTTS.textKey`)가 `window.KidsTTSVoice`(manifest)에 있으면 `games/_shared/voice/<key>.mp3`를 Web Audio로 재생, 없거나 fetch/decode 실패 시 그 호출만 Web Speech 폴백(조용히).
  - **키 = `normalize(text)`(줄바꿈→공백)의 UTF-8 바이트 FNV-1a 32bit, 소문자 hex 8자리.** 단일 소스는 `tts.js`의 `textKey`. 생성 스크립트는 재구현하지 않고 `node:vm`으로 `tts.js`를 실행해 그 함수를 쓴다.
  - 파일은 문장 통째(긴 문장 분할은 Web Speech 경로에만). 디코드 버퍼는 최대 40개 Map 캐시.
  - 첫 제스처 `unlock()`이 AudioContext 생성·resume + 1샘플 무음 재생(iOS Web Audio unlock)까지 한다.
  - 로드 1.5초 후 그 게임 문장 mp3를 순차 fetch만 해서(디코드 X) 서비스워커 캐시를 데운다.
- **캐시:** mp3는 전역 precache에서 **제외**(용량 3배 방지). `sw.js`가 `/games/_shared/voice/*.mp3`를 전용 캐시 `kids-voice-v1`에 cache-first로 보관하고, 버전이 바뀌어도 이 캐시는 지우지 않는다(파일명이 내용 해시 → 불변). `manifest.js`는 일반 precache 대상.
- manifest 형식: `window.KidsTTSVoice = { v: 1, voice: 'Achernar', games: { 'color-mix': ['ab12cd34', …] } }` — 실제 mp3가 있는 키만, 정렬. **생성 스크립트가 통째로 쓴다(손으로 수정 금지).**

## 단계

1. 공통 모듈 + 9게임 교체 — **완료**(2026-11-28)
2. 생성 스크립트 `tools/tts/` + manifest + 재생 경로 + SW 런타임 캐시 — **구현 완료**. 파일럿 문장 목록은 color-mix만(음성 파일 생성은 API 키 주입 후 실행)
3. 나머지 8게임 발화 문장 목록(데이터×템플릿 전개) + 누락 0 검사. 받침 조사 교정은 기획 카피 변경이므로 사용자 승인 후.

## 생성 엔진

- **Gemini TTS** (`gemini-3.8-flash-tts`), 말투 지시문 "네 살 아이에게 말하듯 밝고 다정하게, 또박또박 천천히".
- 목소리: **Achernar** (2026-11-28 사용자 선택).
- 프롬프트는 `### DIRECTOR'S NOTES … #### TRANSCRIPT` 구조 필수. 지시문을 문장 앞에 그냥 붙이면 지시문까지 낭독됨(실측). systemInstruction은 이 모델에서 거부(400). 지시문·목소리·모델 상수는 `tools/tts/prompt.mjs`.
- API는 503(수요 폭주)·응답 수십 초가 잦음 → 생성 스크립트는 재시도·이어하기 전제.
- 출력: 24kHz mono WAV → ffmpeg로 앞뒤 무음 제거(-45dB, 0.08s 남김) → mono 24kHz mp3 32kbps. 문장 단위 통째 생성(조각 이어붙이기 금지: 억양 끊김).
- 이상 길이 검사: 결과 길이 > (글자 수 × 0.45 + 2.5)초면 지시문 낭독 등으로 보고 1회 재생성, 그래도 길면 저장하지 않고 경고.
- **API 키는 실행 시 환경변수/파일로만 주입. 레포·`.env` 저장·커밋 금지.**

## 사용법 (레포 루트, Node 22+ · ffmpeg/ffprobe가 PATH에 필요)

```bash
node tools/tts/generate.mjs --dry-run               # 키 불필요. 게임별 문장 수·신규 대상·추정 글자 수
GEMINI_API_KEY=<키> node tools/tts/generate.mjs --only color-mix   # 환경변수로 키 주입
node tools/tts/generate.mjs --only color-mix --key-file <경로>     # 또는 레포 밖 키 파일
node tools/tts/generate.mjs --prune                 # 어느 목록에도 없는 mp3 삭제(명시할 때만)
node tools/tts/generate.mjs --manifest-only         # API 호출 없이 manifest.js만 다시 쓰기
node tools/tts/generate.mjs --batch                 # Batch API: 일일 100회 한도 회피(결과까지 수 분~수 시간). 100문장씩 배치 제출→60초 폴링→저장
node tools/pwa/build-precache.mjs                   # 배포 전 precache 재생성(mp3는 자동 제외)
node tools/tts/check.mjs                            # 키 불필요. 문장↔mp3 동기화 검사(통과 exit 0 / 문제 exit 1). --only <game> · --verbose
```

### 동기화 검사 `tools/tts/check.mjs` (발화 문장·게임 데이터·새 게임 수정 시 실행)
- (a) phrases 의 모든 문장에 mp3 가 있는지, `manifest.js` 가 실제 파일·목록과 맞는지(불일치 → `generate.mjs --manifest-only`). 누락 → 게임·문장 목록 출력, `generate.mjs --batch`(키 필요)로 생성. 어느 목록에도 없는 고아 mp3 는 경고만(`--prune`).
- (b) 게임 소스의 발화 wrapper 호출(설정표 `WRAPPERS`, check.mjs 상단)에서 첫 인자의 문자열 리터럴을 뽑아 그 게임 phrases 문장의 부분문자열인지 확인. 템플릿·`+` 연결은 고정 조각(문장부호 제외 2글자 이상)마다 확인. 위반은 `파일:줄`·문자열·게임으로 출력.
- (c) KidsTTS 를 쓰는 게임은 `index.html` 에 `../_shared/voice/manifest.js` → `../_shared/tts.js` 순서 로드, `phrases/<게임>.mjs` 존재, `WRAPPERS` 등록이 필요. 게임 코드의 `speechSynthesis` 직접 호출도 실패(재생 경로 우회 방지).
- **한계**: 변수로만 넘기는 호출(`speak(message)`)은 정적 검사 불가 → 건너뜀(`--verbose`로 목록). 데이터 기반 동적 문장은 phrases 가 게임 소스의 데이터 블록을 직접 읽어(복사 없음) 커버하므로, 새 데이터 구조·조합 문장을 추가하면 phrases 를 같이 고칠 것. 새 게임/새 wrapper 이름은 `WRAPPERS` 에 등록.
- `phrases/*.mjs` 의 소스 읽기 공통 유틸은 `tools/tts/lib.mjs`(`evalBlock`·`readGameFile`). 블록 경계 문자열이 바뀌면 명확한 오류로 알려 줌.

- 문장 목록: `tools/tts/phrases/<게임폴더명>.mjs` (`export default` 문자열 배열, 각 항목 옆에 출처 `파일:줄`). 게임의 발화 문자열·데이터가 바뀌면 이 목록도 같이 갱신.
- 이미 `<key>.mp3`가 있으면 건너뜀 → 재실행 = 이어서 생성. 같은 문장이 여러 게임에 있으면 파일 1개 공유. 다른 문장이 같은 키면 에러 종료.
- 직렬(동시 1개, 무료·Tier1 분당 한도 대응), 429 분당 한도는 retryDelay 대기 후 재시도, 타임아웃 180초, 500/503/타임아웃은 5·10·20·40초 백오프 최대 4회. 429 일일 한도(PerDay, 유료도 100회/일)는 진행 상황 출력 후 중단하고 만든 파일은 유지(manifest는 그 시점 기준으로 씀).
- `--batch`: 100문장씩 `batchGenerateContent`로 제출(일반 호출의 일일 한도 `GenerateRequestsPerDayPerProjectPerModel`과 별개). 제출 직후 `tools/tts/.batch-state.json`(gitignore)에 배치 이름·키를 저장하고, 60초마다 전체 조회해 끝난 배치부터 mp3 저장·manifest 갱신. 같은 명령을 다시 실행하면 미완료 배치를 먼저 이어받음(그 키는 새로 제출 안 함). `--batch-timeout-min <n>`(기본 180) 초과 시 상태 파일을 남기고 종료. 배치에서는 이상 길이 재생성 없이 경고만 남기며(저장 안 함) 항목 error도 실패로 기록 → 다음 `--batch`에서 다시 대상. `--dry-run`과 함께 쓰면 배치 수·청크 크기만 출력. 배치 생성이 429면 quotaId를 출력하고 이미 만든 배치만 폴링.
- 끝에 항상 manifest.js를 다시 쓴다. 생성한 `voice/*.mp3`·`manifest.js`는 커밋 대상(생성물이지만 배포에 필요).
