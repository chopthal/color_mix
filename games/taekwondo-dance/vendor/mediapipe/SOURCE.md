# MediaPipe Pose Landmarker (로컬 사본)

라이선스: Apache-2.0 (`LICENSE`, 출처 https://raw.githubusercontent.com/google-ai-edge/mediapipe/master/LICENSE)
받은 날: 2026-12-05. 파일은 받은 그대로이고 손대지 않았다.

## 런타임 — npm `@mediapipe/tasks-vision@1.2.3`

- tarball: https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.2.3.tgz
- tarball sha256: `469602650dab70256df387983ea44e85fa66020335bae85a54fa8fda062ca0a0`
- npm integrity: `sha512-sxJyfhbN+EamexhaaCmUlw7v8vWWMum7VDsORe6d4c8Dk/xlI4qiIgoSw9cE9hpvYhVRRVLIA8y605FbqWkNeQ==`
- 1.3.0(2026-12-03)이 최신이지만, 나온 지 2주 넘은 안정판 1.2.3(2026-11-11)을 골랐다.

| 파일 | 패키지 안 경로 | sha256 |
|---|---|---|
| `vision_bundle.mjs` | `package/vision_bundle.mjs` | `fb0c02c296f44ce0cc324ba16bd646d8773eb4a7847db4019cc4d0430db7a9b5` |
| `wasm/vision_wasm_internal.js` | `package/wasm/vision_wasm_internal.js` | `2aa5fd3fdd3d8208cd7587df0bb19fb6925c4ea16a76dd025aedc1f64d6a6309` |
| `wasm/vision_wasm_internal.wasm` | `package/wasm/vision_wasm_internal.wasm` | `225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf` |

## 모델 — `pose_landmarker_lite.task` (float16, 버전 1)

- 출처: https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task
- sha256: `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`

## 캐시

- 사전 캐시(`sw-precache.js`)에서 뺀다: `tools/pwa/build-precache.mjs`가 이 폴더를 건너뛴다.
- 게임을 처음 열 때 받고, `sw.js`의 전용 런타임 캐시 `kids-mediapipe-v1`(cache-first)에 둔다. 버전 갱신에도 지우지 않는다.
- 파일을 바꾸면(버전 올림) `sw.js`의 캐시 이름도 `kids-mediapipe-v2`처럼 올린다. 이름이 같으면 옛 파일이 계속 쓰인다.
