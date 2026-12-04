# STATUS (현재 상태·백로그 대시보드)

> 완료 이력·검증 증거는 `git log` 참조. 이 문서는 **지금·막힘·다음 할 일**만 간결히 유지.

| 항목 | 내용 |
|------|------|
| **지금** | `burger-shop`(뚝딱 버거 가게) **본편 완성**(2026-11-30) — Three.js r170 로컬 3D 1인칭 사장 시점, 굽기·뒤집기·쌓기·소스·건네기·사진, 손님 6종(한 판 5명, 5번째 세트: 감자튀김·음료), 발견 레이어(왕버거·소스 그림·아기 동반·무지개 빵), 손님 사진 벽(재방문 훅), CC0 사운드(Kenney), 로비 21번 카드. 기획 `docs/games/burger-shop.md`. 직전: drive-trip 본편 완성(2026-11-28) |
| **TTS 개편** | (2026-11-28, 브랜치 `t3/tts-quality-improvement`, 미커밋) 9게임 발화를 `_shared/tts.js` 하나로 통합 + Gemini TTS(Achernar) 사전 생성 음성 1,162개(20MB, 런타임 캐시) / 미등록 문장은 Web Speech 폴백. 설계 `docs/tts.md`. 워커 Sonnet 5.5(high/medium) |
| **이번 프로젝트 워커** | burger-shop: 구현 Claude Opus 5.5(high), 블랙박스 플레이테스터 Claude Sonnet 5.5(high) — 단계마다 새 플레이테스터(§7-B). 이름·대사·확장 명세는 사용자 "끝까지 완료해서 머지" 위임으로 오케스트레이터 결정 |
| **막힘** | 없음 |
| **다음 할 일** | ⓐ **taekwondo-dance(얍! 태권 무대) iPad 실측 대기** — 슬라이스 `96759f5` + 본편 `a72f28b` 로컬 커밋(미push). 자동 검증 PASS(단위 32/32, E2E 8/8). 남은 것: iPad에서 렌더 30fps·인식 15fps(`?debug=1`, 미달이면 본편 커밋 되돌림 검토) · 아이 인식 너그러움 · 마이크 권한·소리 · 음악·무대 감수 · 유료 음성 생성 승인(39문장) · push/PR 지시. 실행: `node tools/dev/make-certs.mjs` → `node tools/dev/https-serve.mjs`, iPad 순서 `tools/dev/README.md` ⓪ **burger-shop 사용자 실기기 피드백**: 60fps·지글/튀김 합성음·소스 그리기 터치감·장면 전환 페이싱·대사(§8-B)·폰 세로 엔딩/사진 벽 크기 ①-0 **TTS**: 실기기 청취(특히 drive-trip·iOS) → 커밋 지시 대기 / 조사·문구 교정 4건 결정 대기(hangul `${name}야`, dino `아르헨`+를/와/가, fishing `🐡를`, color-coloring `하늘색 색`) — 교정 시 해당 문장만 재생성 ① **drive-trip 사용자 최종 피드백**: 실기기(태블릿 가로→폰 가로) 60fps·엔진/경적/빗소리/라디오 음색·멀티터치, 토리 디자인·대사(§8-B), 신호 정지 시 카메라 고개 돌림 26° 체감 ② 실기기 플레이(새 3종 포함) ③ 관찰: block-room 집 목표는 2×1만 연타 시 가운데 1칸 미완성(다른 블록 섞으면 완성) / veggie-garden 2회차 이후 수확은 길게 누르기·위로 쓸기만(탭 무반응) — 아이 반응 보고 결정 ④ (기존 잔여) pumpkin-train 320폭 조작 줄 넘침 |
| **절대 금지** | 원본 데이터·시크릿 임의 수정 / 지시 전 commit·push·PR (예외: taekwondo-dance 작업은 커밋만 자율, push·PR은 지시 때 — 2026-12-04 사용자 결정) |
