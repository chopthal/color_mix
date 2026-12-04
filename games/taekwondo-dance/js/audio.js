/**
 * 소리: 음성은 공통 KidsTTS(사전 생성 음성 없으면 Web Speech 폴백), 효과음은 KidsKit.sound 프리셋.
 * 음소거는 KidsKit.sound.isMuted() 하나를 따른다(소리 버튼과 연동).
 */
const KK = window.KidsKit;

function muted() {
  return !!(KK && KK.sound.isMuted());
}

export function speak(text) {
  if (!window.KidsTTS || muted()) return;
  try {
    window.KidsTTS.speak(text);
  } catch (e) {
    /* noop: 자막만으로도 진행된다 */
  }
}

export function stopSpeech() {
  try {
    if (window.KidsTTS) window.KidsTTS.cancel();
  } catch (e) {
    /* noop */
  }
}

export function sfx(preset) {
  if (!KK || muted()) return;
  try {
    KK.sound.play(preset);
  } catch (e) {
    /* noop */
  }
}
