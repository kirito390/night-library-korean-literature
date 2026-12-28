export function getKoreanVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  try {
    const voices = window.speechSynthesis.getVoices();
    return voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("ko")) ?? null;
  } catch {
    return null;
  }
}

export function hasKoreanVoice(): boolean {
  return getKoreanVoice() !== null;
}

export function onKoreanVoiceChange(cb: () => void): () => void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return () => {};
  window.speechSynthesis.addEventListener?.("voiceschanged", cb);
  return () => window.speechSynthesis.removeEventListener?.("voiceschanged", cb);
}
