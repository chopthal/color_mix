# color_mix — Agent 작업 헌법 (SSOT)

> Claude Code(오케스트레이터), Cursor Auto(주력 워커), Claude Haiku·Sonnet(보조 워커), Gemini·OpenCode(지명 시) — 모든 에이전트가 동일한 리듬·원칙으로 작업하기 위한 단일 헌법.
> 구조·도메인·제품 계약은 [`docs/PROJECT.md`](docs/PROJECT.md), 에이전트 노하우는 `docs/` 하위 문서.

## 0. 2대 절대 게이트

1. **[착수 게이트] 코드 수정 전 계획 + 워커 컨펌 (필수)**
   - 방향을 합의한 뒤, 실제 코드 작성/수정 직전에 작업 계획과 함께 `[난이도: 하|중|상|특수 / 워커: <제공자·모델(레벨)>]` 및 **선택 이유 1줄**을 제시하고 대기한다. (단순 질문·상태 확인은 생략)
   - 사용자가 워커를 지정하거나 "바로 수정해"라고 한 경우에만 구현을 시작한다. 오케스트레이터에게 위임받은 워커는 **브리프가 곧 승인**(`docs/workflow.md` §5).
   - 티어 기준·워커 배정표·작업 모드(초소형/가벼운/표준) SSOT: `docs/workflow.md` §2~§3. 진입 파일에는 표를 두지 않는다.

2. **[종료 게이트] 지시 전 commit/push/PR/배포 금지**
   - `git commit`, `git push`, PR 생성·연결, 배포는 사용자가 명시적으로 지시하기 전에 절대 실행하지 않는다.
   - 완료 시 관련 검증을 실행해 결과만 보고하고 대기한다.
   - 머지는 PR 검사(GitHub Actions `tts-check` 등)가 **전부 통과(초록)** 한 뒤에만. 진행 중이면 기다리고, 실패면 이번 작업과 무관해 보여도 원인 해결 후 머지(임의 무시 금지).

## 1. 역할 (상세: `docs/workflow.md` §1)

- **오케스트레이터:** Claude Opus 5.5(medium). 모든 세션 시작점. 조사·분해·배정·브리프 위임·감사(diff 리뷰 + 검증 재실행)·테스트 시나리오.
- **워커:** 주력 Cursor Auto. Claude Haiku·Sonnet은 사용량을 보아 착수 게이트에 `참고:`로 보조 추천 후 승인 시 투입(특수 티어는 Opus 기본). Gemini·OpenCode는 사용자가 대화에서 지명할 때만.
- 브리프 형식: `docs/agent-prompt-templates.md` D / D-lite.

## 2. 작업 루프

1. `STATUS.md` 확인 → (필요 시) `docs/PROJECT.md` 해당 절
2. `STATUS`「다음 할 일」만 수행. 비어 있으면 구현하지 말고 다음 1개를 질문
3. 막힘: `STATUS`「막힘」에 한 줄 → 중단
4. 완료: 관련 검증 실행 → `STATUS` 갱신. **과거 이력은 `git log -n 5`**(일기장 없음). 새 설계·도메인 합의는 즉시 `docs/`에 반영(Direct-to-Docs)
5. 직렬 핸드오프. 같은 워킹트리 동시 구현 금지

## 3. 검증 명령 (SSOT)

| 목적 | 명령 |
|------|------|
| 타입·테스트·린트 | 해당 없음 (정적 HTML/JS, 빌드·패키지 없음) |
| 문법 | 변경한 JS 전부 `node --check <파일>` + 콘솔 오류 0건. ES module(`import`)은 `node --input-type=module --check < <파일>` (plain `--check`는 오탐 실패) |
| UI 확인 (1순위) | T3 내장 `preview_*` (모바일 폭 preset) |
| UI 확인 (대안) | `npx --yes serve . -p 4173` + 브라우저 모바일 에뮬레이션 |
| TTS 문장 동기화 | 발화 문장·게임 데이터·새 게임 수정 시 `node tools/tts/check.mjs` (실패 시 `generate.mjs --batch`, 키 필요) |

기본은 문법·콘솔만. UI 시각 확인이 필요할 때만 preview/serve. 기준 상세: `docs/workflow.md` §7.

## 4. 커밋 메시지 (요청 시만)

```text
[Add|Fix|Update|Docs|Chore|Test|Refactor] <한글 요약>

• 경로: 의미 (개조식)
• 검증: <실행한 검증 + 결과>
```

- `[Debug]` 금지. 시크릿·임시 메모 커밋 금지. 고유 기술명(함수·알고리즘)은 원문 유지.

## 5. 안전·도메인 절대 수칙

- `.env`·원본 데이터: 사용자만. 임의 생성·덮어쓰기·삭제 금지
- 만 4세 가드레일·인게임 페르소나·기획 카피: `docs/PROJECT.md` §6 SSOT. 코딩 에이전트 창작·변경 금지 (위임 브리프 포함, 확정 원고의 기계적 반영만)
- 새 게임·큰 개편: `docs/PROJECT.md` §8 + `docs/games/_template.md` 합의 전 시스템 추가 금지
- Worktree 격리: 현재 cwd 내 파일만 수정. 임의 `git switch/checkout`·`stash` 금지
- 교훈 기록: "앞으로 ~하겠다" 약속 대신 중요한 교훈은 그 자리에서 해당 문서에 기록 (사소하면 문서 늘리지 않음)
