# color_mix — Agent 작업 지침 (레포 규칙)

> 먼저 [`docs/agent-handbook.md`](docs/agent-handbook.md)(에이전트 핸드북)를 읽는다. 공통 원칙은 핸드북이 정한다.
> 이 문서에는 color_mix에만 해당하는 규칙만 둔다. 핸드북과 다르면 더 엄격한 쪽을 따른다. 어느 쪽이 엄격한지 애매하면 멈추고 사용자에게 묻는다.
> 핸드북 사본은 고치지 않는다. 고칠 점은 보고만 한다. 원본(볼트)과 맞추는 일은 사람이 한다.
> 구조·도메인·제품 계약은 [`docs/PROJECT.md`](docs/PROJECT.md), 역할·위임·감사는 [`docs/workflow.md`](docs/workflow.md)에 있다.

## 0. 착수와 종료

1. **착수: 핸드북 3장 표를 따른다.** 첫 줄에 크기와 근거를 쓴다. 형식: `[작은 일|보통 일|큰 일|바깥 일] 근거: 한 줄`. 워커 모델은 오케스트레이터가 일마다 고른다 (`docs/workflow.md` §1).
   - **한 단계 올리는 일:**
     - 새 게임·큰 개편은 **큰 일**이다. `docs/PROJECT.md` §8과 `docs/games/_template.md`로 합의하기 전에는 시작하지 않는다.
     - 로비(`index.html`), 공용 자산(`games/_shared/`), 서비스 워커(`sw.js`·`sw-precache.js`), 여러 게임을 함께 건드리면 최소 **보통 일**이다.
     - 아이가 듣거나 보는 문구(발화·자막·화면 글자)는 바꾸기 전에 보여 주고 승인받는다. 작은 일이어도 같다 (핸드북 3장).
   - 워커 모드에서는 브리프가 승인이다 (`docs/workflow.md` §5).
2. **종료: commit·push·PR·개발 브랜치 머지는 자율, main 머지·배포는 사용자 지시 때만 (핸드북 2-1).**
   - main에는 직접 push하지 않는다. PR 본문은 무엇 / 왜 / 확인 / 판단 기록 네 칸.
   - 머지는 PR 검사(GitHub Actions `tts-check` 등)가 전부 통과한 뒤에만 한다. 실패하면 이번 작업과 무관해 보여도 원인을 고친 뒤 머지한다.

## 1. 작업 루프

1. `STATUS.md` 확인 → (필요하면) `docs/PROJECT.md` 해당 절
2. `STATUS`「다음 할 일」만 한다. 비어 있으면 구현하지 말고 다음 1개를 묻는다
3. 막힘: `STATUS`「막힘」에 한 줄 → 멈춤
4. 완료: 검증 실행 → `STATUS` 갱신. 과거 이력은 `git log`. 새 설계·도메인 합의는 즉시 `docs/`에 반영
5. 같은 작업 폴더에서 동시에 구현하지 않는다

## 2. 검증 명령

| 목적 | 명령 |
|------|------|
| 문법 | 변경한 JS 전부 `node --check <파일>` + 콘솔 오류 0건. ES module(`import`)은 `node --input-type=module --check < <파일>` (plain `--check`는 오탐 실패) |
| UI 확인 (1순위) | T3 내장 `preview_*` (모바일 폭 preset) |
| UI 확인 (대안) | `npx --yes serve . -p 4173` + 브라우저 모바일 에뮬레이션 |
| TTS 문장 동기화 | 발화 문장·게임 데이터·새 게임 수정 시 `node tools/tts/check.mjs` (실패 시 `generate.mjs --batch`, 키 필요) |

빌드·패키지가 없는 정적 HTML/JS 레포다. 기본은 문법·콘솔만 보고, UI 확인은 필요할 때만 한다. 기준 상세: `docs/workflow.md` §7.

## 3. 커밋 메시지

```text
[Add|Fix|Update|Docs|Chore|Test|Refactor] <한글 요약>

• 경로: 의미 (개조식)
• 검증: <실행한 검증 + 결과>
```

고유 기술명(함수·알고리즘)은 원문 그대로 쓴다. 첫 줄 형식은 commit-msg hook이 검사한다.

## 4. 안전·도메인

- `.env`·원본 데이터·API 키는 사용자만 다룬다. 생성·덮어쓰기·삭제하지 않는다. Gemini API 키(TTS·이미지 생성)는 환경변수로만 받는다.
- 만 4세 가드레일·인게임 페르소나·기획 카피는 `docs/PROJECT.md` §6이 원본이다. 에이전트가 창작·변경하지 않는다 (위임 브리프 포함, 확정 원고를 그대로 옮기는 것만).
- 되돌리기 비싼 곳: main(머지하면 배포), 사전 생성 음성(`generate.mjs --batch`는 유료 API 호출).
- 중요한 교훈은 "앞으로 ~하겠다" 대신 그 자리에서 해당 문서에 적는다. 사소하면 문서를 늘리지 않는다.

## 5. 막는 장치

| 장치 | 무엇을 막나 | 왜 |
|---|---|---|
| `.claude/settings.json` (Claude Code 권한) | 확인 없이 PR 머지·`reset`, 강제 push·`--no-verify`·`stash`·`switch`/`checkout`·`reset --hard`·`core.hooksPath` 변경, `.env` 읽기·쓰기 | main 머지는 사용자 지시 때만 한다. 우회는 hook을 끈다. stash와 switch/checkout은 worktree 격리를 깬다. 새 세션부터 적용된다 |
| `.githooks/commit-msg` (`tools/hooks/check-commit-msg.mjs`) | 머리말 없는 커밋 메시지 (Merge·Revert·fixup!·squash!·t3 checkpoint는 통과) | 기록 방식을 하나로 맞춘다 (§3) |
| `.githooks/pre-commit` (`tools/hooks/check-staged-secrets.mjs`) | API 키·개인 키 모양의 추가 줄, `.env` 스테이징 (가짜 값은 줄 끝 `// secret-scan: allow`) | 커밋이 자율이라 비밀이 기록에 들어가는 길을 커밋 앞에서 막는다 |
| `.githooks/pre-push` (`tools/hooks/check-push-target.mjs`) | main으로의 직접 push | main 머지는 사용자 지시 때만 한다 (§0-2) |

hook은 클론마다 한 번 `git config core.hooksPath .githooks`로 켠다 (패키지가 없어 자동 설치가 없다).
