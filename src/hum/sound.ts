// Hum a palette, the only part that touches the microphone and the speaker. The sound is read in short pieces, never
// recorded and never sent; the microphone is let go the moment the tune ends.
import { hear, hzOf, type Heard } from './listen'

const LOUDEST = 0.16

export class Sound {
  private ctx: AudioContext | null = null
  private osc: OscillatorNode | null = null
  private gain: GainNode | null = null
  private mic: { node: MediaStreamAudioSourceNode; ear: AnalyserNode; buf: Float32Array<ArrayBuffer> } | null = null
  /** The microphone as the browser gave it, held here from the first moment, so it can always be let go. */
  private stream: MediaStream | null = null
  private ended = false

  /** Called from a press: browsers start sound only then. */
  private open(): AudioContext | null {
    if (this.ended || typeof AudioContext === 'undefined') return null
    if (!this.ctx) this.ctx = new AudioContext()
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => { /* asked again at the next press */ })
    return this.ctx
  }
  /** Asks for the microphone. An empty string when it listens, else what to tell the person. */
  async listen(): Promise<string> {
    const ctx = this.open()
    if (!ctx || !navigator.mediaDevices?.getUserMedia) return 'This browser gives no microphone here.'
    let stream: MediaStream
    try {
      // The loudness is part of the tune, so nothing may even it out; a hum is what noise filters take away.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch (e) { return (e as Error).name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone was not allowed.' }
    this.stream = stream
    if (this.ended) { this.letGo(); return '' }
    try {
      // Asking can take a while, and a browser may have put the sound to sleep meanwhile.
      if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1500))])
      if (this.ended) { this.letGo(); return '' }
      const node = ctx.createMediaStreamSource(stream), ear = ctx.createAnalyser()
      ear.fftSize = 4096
      node.connect(ear)
      this.mic = { node, ear, buf: new Float32Array(ear.fftSize) }
      return ''
    } catch { this.letGo(); return 'The microphone could not be read in this browser.' }
  }
  get listening() { return !!this.mic }
  /** What is sounding now, by the microphone. */
  now(): Heard {
    const m = this.mic
    if (!m || !this.ctx) return { st: null, loud: 0 }
    m.ear.getFloatTimeDomainData(m.buf)
    return hear(m.buf, this.ctx.sampleRate)
  }
  letGo() {
    this.mic?.node.disconnect()
    this.mic = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
  }

  /** A soft tone that goes on until it changes or is quiet. `loud` as a hum has it: about 0.05 to 0.15. */
  tone(st: number, loud: number) {
    const ctx = this.open()
    if (!ctx) return
    if (!this.osc || !this.gain) {
      const low = ctx.createBiquadFilter()
      low.type = 'lowpass'; low.frequency.value = 1400
      this.osc = ctx.createOscillator(); this.osc.type = 'triangle'; this.osc.frequency.value = hzOf(st)
      this.gain = ctx.createGain(); this.gain.gain.value = 0
      this.osc.connect(low).connect(this.gain).connect(ctx.destination)
      this.osc.start()
    }
    this.osc.frequency.setTargetAtTime(hzOf(st), ctx.currentTime, 0.012)
    this.gain.gain.setTargetAtTime(Math.min(LOUDEST, 0.05 + loud * 0.7), ctx.currentTime, 0.03)
  }
  quiet() { if (this.ctx && this.gain) this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04) }
  end() {
    this.ended = true
    this.letGo()
    const c = this.ctx
    this.ctx = null; this.osc = null; this.gain = null
    if (c && c.state !== 'closed') c.close().catch(() => { /* already closing */ })
  }
}
