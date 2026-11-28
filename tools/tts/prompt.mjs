/**
 * Gemini TTS 지시문·목소리·모델 상수 (generate.mjs 전용)
 *
 * 주의: 지시문을 문장 앞에 그냥 붙이면 모델이 지시문까지 읽어 버린다.
 * 아래 AUDIO PROFILE / TRANSCRIPT 형식은 검증된 형식이므로 그대로 유지한다.
 */
export const VOICE = 'Achernar';
export const MODEL = 'gemini-3.8-flash-tts';

export function buildPrompt(line) {
  return `# AUDIO PROFILE: Kind preschool teacher
### DIRECTOR'S NOTES
Style: warm, gentle and cheerful, smiling voice.
Pace: slow and clear, for a 4-year-old.
Language: Korean.

#### TRANSCRIPT
${line}`;
}
