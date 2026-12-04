/**
 * 로컬 HTTPS용 인증서 만들기 (openssl 필요 — Windows는 Git for Windows에 들어 있다).
 *   node tools/dev/make-certs.mjs            # 루트 CA가 없으면 만들고, 서버 인증서는 매번 새로(지금 LAN IP 포함)
 *   node tools/dev/make-certs.mjs --new-ca   # 루트 CA까지 새로 (iPad에 다시 설치해야 함)
 *
 * 결과: 레포 루트 .dev-certs/ (git 무시)
 *   rootCA.crt  — iPad에 설치·신뢰할 공개 인증서
 *   rootCA.key  — 루트 CA 개인 키. 절대 커밋·공유 금지
 *   server.crt / server.key — https-serve.mjs가 쓰는 서버 인증서(SAN: localhost, 127.0.0.1, 지금 LAN IP들)
 * iOS 요구: 서버 인증서 유효기간 825일 이하 + extendedKeyUsage serverAuth.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIR = join(ROOT, '.dev-certs');
mkdirSync(DIR, { recursive: true });
const p = (f) => join(DIR, f);
const ssl = (...args) => execFileSync('openssl', args, { stdio: ['ignore', 'pipe', 'pipe'] });

try {
  ssl('version');
} catch {
  console.error('openssl을 찾지 못했습니다. Git Bash에서 실행하거나 openssl을 PATH에 넣으세요.');
  process.exit(1);
}

const ips = [];
for (const list of Object.values(networkInterfaces())) {
  for (const a of list || []) if (a.family === 'IPv4' && !a.internal) ips.push(a.address);
}

if (process.argv.includes('--new-ca') || !existsSync(p('rootCA.key')) || !existsSync(p('rootCA.crt'))) {
  writeFileSync(p('ca.cnf'), [
    '[req]', 'distinguished_name = dn', 'x509_extensions = v3_ca', 'prompt = no',
    '[dn]', 'CN = color_mix local dev CA', 'O = color_mix dev',
    '[v3_ca]', 'basicConstraints = critical, CA:TRUE', 'keyUsage = critical, keyCertSign, cRLSign',
    'subjectKeyIdentifier = hash',
  ].join('\n'));
  ssl('req', '-x509', '-new', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '3650',
    '-keyout', p('rootCA.key'), '-out', p('rootCA.crt'), '-config', p('ca.cnf'));
  console.log('새 루트 CA: .dev-certs/rootCA.crt (iPad에 설치·신뢰 필요 — tools/dev/README.md)');
}

const alt = ['DNS.1 = localhost', 'IP.1 = 127.0.0.1', ...ips.map((ip, i) => `IP.${i + 2} = ${ip}`)];
writeFileSync(p('server.cnf'), [
  '[req]', 'distinguished_name = dn', 'prompt = no', '[dn]', 'CN = color_mix dev server',
  '[ext]', 'basicConstraints = CA:FALSE', 'keyUsage = critical, digitalSignature, keyEncipherment',
  'extendedKeyUsage = serverAuth', 'subjectAltName = @alt', '[alt]', ...alt,
].join('\n'));
ssl('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', p('server.key'), '-out', p('server.csr'), '-config', p('server.cnf'));
ssl('x509', '-req', '-in', p('server.csr'), '-CA', p('rootCA.crt'), '-CAkey', p('rootCA.key'), '-CAcreateserial',
  '-out', p('server.crt'), '-days', '397', '-sha256', '-extfile', p('server.cnf'), '-extensions', 'ext');
rmSync(p('server.csr'));
console.log(`서버 인증서: .dev-certs/server.crt (SAN: localhost, 127.0.0.1${ips.map((ip) => ', ' + ip).join('')})`);
