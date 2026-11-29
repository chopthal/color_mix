// 스테이징된 변경에서 비밀정보 모양을 찾아 커밋을 막는다 (.githooks/pre-commit에서 호출).
// 가짜 값은 줄 끝에 `// secret-scan: allow`(또는 `# secret-scan: allow`)를 붙여 허용한다.
// 거부 메시지에는 파일:줄과 패턴 이름만 쓰고 값은 출력하지 않는다.
import { execFileSync } from "node:child_process";

const PATTERNS = [
  ["비밀번호가 든 DB 연결 문자열", /postgres(ql)?:\/\/[^:\s]+:[^@\s]+@/],
  ["개인 키", /-----BEGIN .*PRIVATE KEY-----/], // secret-scan: allow
  ["sk- API 키", /sk-[A-Za-z0-9_-]{20,}/],
  ["AWS 액세스 키", /AKIA[0-9A-Z]{16}/],
  ["Google API 키", /AIza[0-9A-Za-z_-]{35}/],
  ["GitHub 토큰", /ghp_[A-Za-z0-9]{30,}/],
  ["Slack 토큰", /xox[baprs]-/],
];
const FORBIDDEN_FILES = new Set([".env", ".env.local"]);
const ALLOW = /(\/\/|#) secret-scan: allow\s*$/;

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

const hits = [];

for (const name of git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split("\0").filter(Boolean)) {
  if (FORBIDDEN_FILES.has(name.split("/").pop())) hits.push(`${name}: 비밀 파일(.env 계열) 스테이징`);
}

let file = "";
let lineNo = 0;
for (const line of git("diff", "--cached", "-U0", "--no-color").split("\n")) {
  if (line.startsWith("+++ ")) {
    file = line.slice(4).replace(/^b\//, "");
    continue;
  }
  const h = /^@@ -\S+ \+(\d+)/.exec(line);
  if (h) {
    lineNo = Number(h[1]);
    continue;
  }
  if (!line.startsWith("+")) continue;
  const text = line.slice(1).replace(/\r$/, "");
  if (!ALLOW.test(text)) {
    for (const [label, re] of PATTERNS) if (re.test(text)) hits.push(`${file}:${lineNo}: ${label}`);
  }
  lineNo += 1;
}

if (hits.length > 0) {
  console.error(`비밀정보로 보이는 내용이 스테이징되어 커밋을 막습니다 (값은 출력하지 않습니다).
${hits.map((h) => `  ${h}`).join("\n")}

이유: 커밋은 자율이라, 비밀이 기록에 들어가는 길을 커밋 앞에서 막습니다 (AGENTS.md §5).
테스트용 가짜 값이면 그 줄 끝에 \`// secret-scan: allow\`를 붙이세요.`);
  process.exit(1);
}
