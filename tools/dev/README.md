# 로컬 HTTPS로 iPad에서 열기

iPad Safari는 HTTPS(또는 localhost)에서만 카메라를 준다. PC를 HTTPS 서버로 띄우고, 같은 와이파이의 iPad에서 연다.
외부 터널·미리보기 배포는 쓰지 않는다 (기획서 `docs/games/taekwondo-dance.md` §11).

## 1. 인증서 만들기 (PC, 처음 한 번)

```sh
node tools/dev/make-certs.mjs
```

- 레포 루트 `.dev-certs/`에 루트 인증서와 서버 인증서가 생긴다 (git 무시).
- `rootCA.key`·`server.key`는 개인 키다. 커밋·공유하지 않는다.
- PC의 와이파이 IP가 바뀌면 다시 실행한다(서버 인증서만 새로 만든다. iPad 재설치 불필요).

## 2. 서버 켜기

```sh
node tools/dev/https-serve.mjs
```

시작하면 접속 주소를 출력한다. `192.168.x.x`처럼 와이파이 주소를 쓴다. `100.x.x.x`(Tailscale 등 VPN)는 쓰지 않는다.

- 게임: `https://<PC 와이파이 IP>:8443/games/taekwondo-dance/`
- 루트 인증서 받기: `http://<PC 와이파이 IP>:8080/rootCA.crt`
- Windows가 처음에 "Node.js 네트워크 액세스 허용" 창을 띄우면 **개인 네트워크** 허용을 누른다.
  창이 안 뜨고 iPad에서 안 열리면, Windows 보안 → 방화벽 → 앱 허용에서 Node.js의 개인 네트워크를 켠다(사람이 직접).
- 끌 때는 서버 창에서 Ctrl+C.

## 3. iPad에 루트 인증서 설치·신뢰 (처음 한 번)

1. iPad Safari로 `http://<PC 와이파이 IP>:8080/rootCA.crt`를 연다 → "프로파일 다운로드" 허용
2. 설정 → 일반 → VPN 및 기기 관리 → 받은 프로파일(color_mix local dev CA) → 설치
3. 설정 → 일반 → 정보 → 인증서 신뢰 설정 → color_mix local dev CA 켜기
4. Safari로 `https://<PC 와이파이 IP>:8443/games/taekwondo-dance/` — 경고 없이 열리면 성공

`make-certs.mjs --new-ca`로 루트를 새로 만들었다면 iPad의 옛 프로파일을 지우고 1~3을 다시 한다.

## 안 열릴 때: Tailscale로 열기 (인증서 설치 없음)

iPad에 Tailscale(VPN)이 켜져 있으면 `https://<LAN IP>:8443`이 "네트워크 연결이 유실되었습니다"로 끊길 수 있다(2026-12-05 실측: PC에 TCP 연결 자체가 오지 않음, http 8080은 열림).
PC와 iPad가 같은 tailnet이면 Tailscale이 진짜 인증서를 붙여 준다.

```sh
node tools/dev/https-serve.mjs --http --port 8090 --host 127.0.0.1 --ca-port 0
tailscale serve --bg --https=10000 http://127.0.0.1:8090
```

- iPad: `https://<PC 이름>.<tailnet>.ts.net:10000/games/taekwondo-dance/?debug=1` (`tailscale serve status`가 주소를 보여 준다)
- tailnet 안에서만 열린다(공개 아님). 다 쓰면 `tailscale serve --https=10000 off`
- 443·8443에 이미 다른 serve가 있으면 건드리지 않는다. serve가 쓸 수 있는 포트는 443·8443·10000뿐이다.

## 옵션

- `--port 8443` · `--ca-port 8080`(0이면 끔) · `--host 0.0.0.0`
- `--http`: 인증서 없이 HTTP (PC 안 E2E용, `tools/taekwondo/e2e.mjs`가 쓴다)
- `SERVE_LOG=1`: 요청 로그
