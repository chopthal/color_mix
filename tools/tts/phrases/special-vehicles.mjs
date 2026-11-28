/**
 * special-vehicles 발화 문장 목록 (파일명 = 게임 폴더명)
 *
 * 추적 근거 — js/sound-manager.js:22 speak(text) → KidsTTS.speak. 호출처(window.soundManager.speak):
 *   garage.js:114, 126, 156  vehicle.voiceDesc                       (52종 전부)
 *   garage.js:134            잠긴 카드 안내
 *   garage.js:299            `${vehicle.name}! 멋진 새 특수차량이 차고지에 도착했어요!` (선물 상자로 풀리는 차량 전부 가능)
 *   mission.js:55            긴급 상황실 안내
 *   mission.js:90            `${vehicle.name} 출동! ${step.instruction}` (시나리오 × 단계)
 *   mission.js:137           step.instruction
 *   mission.js:227, 258, 284, 333  미션 완료 고정 문장
 *   wash.js:22, 138, 154, 171      세차 단계 고정 문장
 * 데이터(VEHICLES, MISSION_SCENARIOS)는 js/vehicles-data.js(클래식 스크립트, 최상위 const)를 node:vm 으로
 * 실행해 읽는다(복사 없음).
 * 받침 불일치: 조사를 붙이는 곳 없음('이름!' / '이름 출동!') → 해당 없음.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const JS = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'games', 'special-vehicles', 'js');
const { VEHICLES, MISSION_SCENARIOS } = vm.runInNewContext(
  readFileSync(join(JS, 'vehicles-data.js'), 'utf8') + '\n;({ VEHICLES, MISSION_SCENARIOS })',
  {},
  { filename: 'vehicles-data.js' },
);
const byId = new Map(VEHICLES.map((v) => [v.id, v]));

const out = [
  '출동 미션을 완료하면 멋진 새 차를 선물로 받을 수 있어요!',                     // garage.js:134
  '긴급 상황실입니다! 도움이 필요한 곳으로 멋진 특수차량을 출동시켜 주세요!',    // mission.js:55
  '친구를 안전하게 구조했어요! 만세!',                                          // mission.js:227
  '큰 바위를 깨끗하게 치웠어요!',                                               // mission.js:258
  '미션 완벽 해결!',                                                           // mission.js:284
  '출동 성공! 참 잘했어요! 이제 깨끗하게 세차하러 가볼까요?',                    // mission.js:333
  '차에 묻은 흙과 그을음을 깨끗하게 세차하고 정비해볼까요? 거품 솔로 문질러주세요!', // wash.js:22
  '비누 거품이 뽀글뽀글! 이제 시원한 물로 씻어내볼까요?',                        // wash.js:138
  '우와! 차가 깨끗해졌어요! 마지막으로 타이어에 공기를 채워주세요!',            // wash.js:154
  '반짝반짝 완벽하게 정비 완료! 차고지로 출발해요!',                             // wash.js:171
];
for (const v of VEHICLES) {
  out.push(v.voiceDesc);                                                         // garage.js:114, 126, 156
  out.push(`${v.name}! 멋진 새 특수차량이 차고지에 도착했어요!`);                // garage.js:299
}
for (const sc of MISSION_SCENARIOS) {
  for (const step of sc.steps) {
    const v = byId.get(step.vehicleId);
    out.push(`${v.name} 출동! ${step.instruction}`);                             // mission.js:90
    out.push(step.instruction);                                                  // mission.js:137
  }
}

export default [...new Set(out)];
