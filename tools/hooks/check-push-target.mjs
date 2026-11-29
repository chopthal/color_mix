// main으로의 직접 push를 막는다 (.githooks/pre-push에서 호출).
// stdin 각 줄: <local ref> <local sha> <remote ref> <remote sha>
import { readFileSync } from "node:fs";

const DELETE_SHA = /^0+$/;
const DELETES_ONLY_EXIT = 3;

const lines = readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean);
const toMain = lines.some((line) => line.split(/\s+/)[2] === "refs/heads/main");

if (toMain) {
  console.error(`main에는 직접 push하지 않습니다. 작업 브랜치에서 PR을 올리세요.
이유: main 머지·배포는 사용자가 명시적으로 시킬 때만 합니다 (AGENTS.md §0-2).`);
  process.exit(1);
}

if (lines.length > 0 && lines.every((line) => DELETE_SHA.test(line.split(/\s+/)[1] ?? ""))) {
  process.exit(DELETES_ONLY_EXIT);
}
