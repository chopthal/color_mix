// 커밋 메시지 첫 줄이 AGENTS.md §3 머리말 형식인지 검사한다 (.githooks/commit-msg에서 호출).
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("사용법: node tools/hooks/check-commit-msg.mjs <커밋 메시지 파일>");
  process.exit(2);
}

const firstLine = readFileSync(file, "utf8").split(/\r?\n/)[0];

const ALLOWED = /^\[(Add|Fix|Update|Docs|Chore|Test|Refactor)\] \S/;
const EXEMPT = [/^Merge /, /^Revert "/, /^t3 checkpoint /, /^(fixup|squash)! /];

if (ALLOWED.test(firstLine) || EXEMPT.some((re) => re.test(firstLine))) process.exit(0);

console.error(`커밋 메시지 첫 줄이 형식에 맞지 않습니다: ${JSON.stringify(firstLine)}

형식: [<머리말>] <한글 요약>
머리말: [Add](새 기능) [Fix](버그) [Update](설정·문서 갱신) [Docs](문서) [Chore](도구·설정) [Test](검증) [Refactor](동작 동일 구조 변경)
예: [Fix] 로그인 실패 시 안내 문구가 두 번 나오던 문제 수정

이유: 레포의 기록 방식을 하나로 맞추려는 규칙입니다 (AGENTS.md §3).
\`fix:\`·\`feat(scope):\` 같은 Conventional Commits 형식은 쓰지 않습니다.
머리말 뒤에는 공백 한 칸이 필요합니다. 예외: Merge, Revert, fixup!/squash!, t3 checkpoint.`);
process.exit(1);
