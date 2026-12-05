/**
 * 로컬 개발 서버 (Node, 의존 0) — 같은 와이파이의 iPad에서 카메라를 쓰려면 HTTPS가 필요하다.
 *
 *   node tools/dev/make-certs.mjs          # 처음 한 번 (또는 PC IP가 바뀌면) — .dev-certs/ 생성
 *   node tools/dev/https-serve.mjs         # https://<LAN IP>:8443/ 로 레포 루트를 그대로 서빙
 *   옵션: --port 8443 · --ca-port 8080 (루트 인증서 받는 HTTP 주소, 0이면 끔) · --http (인증서 없이 HTTP, E2E용)
 *         --host 0.0.0.0
 *
 * clean URL·리다이렉트 없음: /games/x/ → index.html, 파일은 그대로. 캐시 끔(no-store) — 개발용.
 * 레포 밖 경로·숨김 폴더(.git, .dev-certs 등)는 내주지 않는다.
 */
import { createServer as createHttps } from 'node:https';
import { createServer as createHttp } from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { join, normalize, extname, sep } from 'node:path';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CERT_DIR = join(ROOT, '.dev-certs');

const arg = (name, d) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : d;
};
const useHttp = process.argv.includes('--http');
const port = Number(arg('--port', useHttp ? 8080 : 8443));
const caPort = Number(arg('--ca-port', 8080));
const host = arg('--host', '0.0.0.0');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.crt': 'application/x-x509-ca-cert',
};

function resolvePath(urlPath) {
  let p;
  try {
    p = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return null;
  }
  const full = normalize(join(ROOT, p));
  if (!full.startsWith(normalize(ROOT))) return null;
  const rel = full.slice(normalize(ROOT).length);
  if (rel.split(sep).some((seg) => seg.startsWith('.') && seg.length > 1)) return null;
  if (existsSync(full) && statSync(full).isDirectory()) {
    const idx = join(full, 'index.html');
    return existsSync(idx) ? idx : null;
  }
  return existsSync(full) ? full : null;
}

function handler(req, res) {
  const started = Date.now();
  const file = req.method === 'GET' || req.method === 'HEAD' ? resolvePath(req.url) : null;
  const done = (code) => {
    if (process.env.SERVE_LOG) console.log(`${code} ${req.method} ${req.url} ${Date.now() - started}ms`);
  };
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return done(404);
  }
  const size = statSync(file).size;
  res.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  if (req.method === 'HEAD') {
    res.end();
    return done(200);
  }
  createReadStream(file).pipe(res);
  done(200);
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

/** 100.64.0.0/10 (CGNAT·Tailscale 등) */
function isVpn(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 100 && b >= 64 && b <= 127;
}

let server;
if (useHttp) {
  server = createHttp(handler);
} else {
  const key = join(CERT_DIR, 'server.key');
  const cert = join(CERT_DIR, 'server.crt');
  if (!existsSync(key) || !existsSync(cert)) {
    console.error('인증서가 없습니다. 먼저 `node tools/dev/make-certs.mjs` 를 실행하세요.');
    process.exit(1);
  }
  server = createHttps({ key: readFileSync(key), cert: readFileSync(cert) }, handler);
}

server.listen(port, host, () => {
  const scheme = useHttp ? 'http' : 'https';
  console.log(`serving ${ROOT} (${scheme})`);
  console.log(`  ${scheme}://localhost:${port}/`);
  for (const ip of lanAddresses()) {
    if (isVpn(ip)) console.log(`  (${ip}: VPN·Tailscale 주소 — 같은 와이파이 iPad에서는 쓰지 않는다)`);
    else console.log(`  ${scheme}://${ip}:${port}/   ← iPad: ${scheme}://${ip}:${port}/games/taekwondo-dance/`);
  }
});

// iPad가 루트 인증서를 받을 HTTP 주소 (루트 CA 공개 인증서 한 파일만 내준다. 개인 키는 절대 아님)
if (!useHttp && caPort) {
  const caFile = join(CERT_DIR, 'rootCA.crt');
  createHttp((req, res) => {
    if (req.url.split('?')[0] !== '/rootCA.crt' || !existsSync(caFile)) {
      res.writeHead(404);
      res.end('only /rootCA.crt');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="color-mix-dev-rootCA.crt"' });
    res.end(readFileSync(caFile));
  }).listen(caPort, host, () => {
    for (const ip of lanAddresses()) if (!isVpn(ip)) console.log(`  루트 인증서(iPad Safari로 열기): http://${ip}:${caPort}/rootCA.crt`);
  });
}
