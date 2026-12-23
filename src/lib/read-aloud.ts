// Read to me: the browser's own speech voice reads the short lines aloud, on the device (nothing is sent anywhere).
// For children who don't read yet, people with dyslexia or low vision, and anyone reading in a second language.

export const READ_KEY = 'color-studio/read-aloud'

/** Text as it should be spoken: symbols said in words, hex codes letter by letter. */
export function spoken(text: string): string {
  return text
    .replace(/#([0-9a-f]{6})\b/gi, (_, h: string) => `hex ${h.toUpperCase().split('').join(' ')}`)
    .replace(/(\d)\s*°/g, '$1 degrees')
    .replace(/(\d),(\d{3})\s*K\b/g, '$1$2 kelvin')
    .replace(/(\d)\s*K\b/g, '$1 kelvin')
    .replace(/(\d)\s*nm\b/g, '$1 nanometres')
    .replace(/(\d)\s*×/g, '$1 times')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Say it, cutting off whatever was being said. Does nothing where the browser has no speech. */
export function speak(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return
  window.speechSynthesis.cancel()
  if (!text.trim()) return
  const u = new SpeechSynthesisUtterance(spoken(text))
  u.rate = 0.95
  u.lang = 'en'
  window.speechSynthesis.speak(u)
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
}
