# 뚝딱 버거 가게 — 소리 출처

런타임에 외부 요청 없음: 아래 파일은 모두 이 폴더에 로컬 저장되어 있다.
변환: 원본 OGG → 모노 44.1kHz AAC 64kbps `.m4a` (iOS Safari 호환), 앞 무음 제거·음량만 조절 (ffmpeg).

## 녹음 샘플 (CC0)

모두 **Kenney (www.kenney.nl)** — 라이선스 **Creative Commons Zero (CC0 1.0)**, http://creativecommons.org/publicdomain/zero/1.0/
(각 팩의 `License.txt`와 에셋 페이지에 CC0 명시 확인, 2026-11-28 다운로드)

| 파일 | 쓰임 | 원본 팩 · 파일 |
|------|------|----------------|
| `slide.m4a` | 쟁반 밀기 | Casino Audio · `card-shove-2.ogg` (https://kenney.nl/assets/casino-audio) |
| `camera.m4a` | 카메라 찰칵 | RPG Audio · `metalClick.ogg` (https://kenney.nl/assets/rpg-audio) |
| `latch.m4a` | 셔터 끝 걸쇠 | RPG Audio · `metalLatch.ogg` |
| `salt.m4a` | 소금 흔들기 | Casino Audio · `dice-shake-1.ogg` |
| `bag.m4a` | 종이 봉투 | Casino Audio · `cards-pack-open-1.ogg` |
| `cup.m4a` | 컵 놓기 | Impact Sounds · `impactPlate_light_000.ogg` (https://kenney.nl/assets/impact-sounds) |
| `step.m4a`, `step2.m4a` | 손님 발소리 | Impact Sounds · `footstep_carpet_000.ogg`, `footstep_carpet_001.ogg` |
| `thump.m4a` | 아기 코끼리 쿵 발소리 | Impact Sounds · `impactSoft_heavy_000.ogg` |

## 합성 (코드, `js/audio.js`)

CC0 팩에서 알맞은 녹음을 찾지 못한 소리는 Web Audio 필터·엔벨로프 합성으로 만든다.

- 지글지글(그릴) 루프 · 치익 — 고역 노이즈 + 크랙클
- 튀김 보글보글 루프 · 퐁당 — 사인 처프 거품
- 음료 차오름(졸졸) 루프 + 차오를수록 올라가는 톤
- 셔터 드르륵 — 띠 노이즈 + 24Hz 떨림 (끝 걸쇠만 녹음)
- 톡·뽁·휙·통통·뒤집기·냠·오물오물·골골·슈룹·소스 쭉 등 짧은 UI음
- 반짝·딩동(`sparkle`, `chime`)은 공용 `KidsKit.sound` 프리셋
