/**
 * Procedural Web Audio score & sound design for Night Library.
 * Autoplay-compliant: AudioContext is created/resumed only on a user gesture.
 */
import { getKoreanVoice } from "./tts";

export type SfxId =
  | "ui"
  | "page"
  | "pulse"
  | "awaken"
  | "syllable"
  | "echo"
  | "error"
  | "win"
  | "lose"
  | "step"
  | "heal";

import type { BookId } from "./literature";

export type SoundMood = "library" | BookId;

const MUTE_KEY = "night-library.muted";

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(v: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, v ? "1" : "0");
  } catch {
    // storage unavailable: keep in-memory setting
  }
}

const SCALES: Record<SoundMood, number[]> = {
  library: [220, 261.63, 293.66, 329.63, 392, 440, 523.25],
  vegetarian: [196, 220, 261.63, 293.66, 329.63, 392, 440],
  farewell: [174.61, 220, 261.63, 293.66, 349.23, 392, 440],
  summer: [146.83, 174.61, 220, 246.94, 293.66, 329.63, 440],
  outside: [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33],
  chunhyang: [220, 246.94, 293.66, 329.63, 369.99, 440, 493.88],
  simcheong: [164.81, 196, 220, 246.94, 293.66, 329.63, 392],
  honggildong: [196, 220, 246.94, 293.66, 329.63, 392, 440],
  yeolha: [185, 220, 246.94, 277.18, 329.63, 370, 440],
  mujung: [146.83, 164.81, 196, 220, 246.94, 293.66, 329.63],
  wings: [155.56, 185, 207.65, 233.08, 277.18, 311.13, 370],
  azalea: [233.08, 261.63, 293.66, 349.23, 392, 466.16, 523.25],
  stars: [174.61, 196, 220, 261.63, 293.66, 349.23, 392],
  buckwheat: [196, 220, 246.94, 293.66, 329.63, 369.99, 440],
  shower: [207.65, 246.94, 261.63, 311.13, 349.23, 392, 415.3],
  plaza: [130.81, 155.56, 174.61, 196, 233.08, 261.63, 311.13],
  ball: [164.81, 185, 220, 246.94, 277.18, 329.63, 370],
};

const CHORDS: Record<SoundMood, [number, number, number]> = {
  library: [110, 164.81, 220],
  vegetarian: [98, 146.83, 196],
  farewell: [87.31, 130.81, 174.61],
  summer: [73.42, 110, 146.83],
  outside: [130.81, 196, 261.63],
  chunhyang: [110, 164.81, 220],
  simcheong: [82.41, 123.47, 164.81],
  honggildong: [98, 146.83, 196],
  yeolha: [92.5, 138.59, 185],
  mujung: [73.42, 110, 146.83],
  wings: [77.78, 116.54, 155.56],
  azalea: [116.54, 174.61, 233.08],
  stars: [87.31, 130.81, 174.61],
  buckwheat: [98, 146.83, 196],
  shower: [103.83, 155.56, 207.65],
  plaza: [65.41, 98, 130.81],
  ball: [82.41, 123.47, 164.81],
};

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private drones: OscillatorNode[] = [];
  private droneGains: GainNode[] = [];
  private nextNoteAt = 0;
  private noteStep = 0;
  private lastStepAt = 0;
  private mood: SoundMood = "library";
  private disposed = false;
  muted = false;

  private readonly unlock = () => {
    this.ensureCtx();
    this.detachUnlock();
    this.startMusic();
  };

  constructor() {
    this.muted = readMuted();
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }

  private detachUnlock(): void {
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
  }

  private ensureCtx(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.42;
      this.master.connect(this.ctx.destination);
      this.buildAmbience();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private buildAmbience(): void {
    const ctx = this.ctx!;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.master!);

    // Warm pad drone triad
    const chord = CHORDS[this.mood];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 1 ? "triangle" : "sine";
      osc.frequency.value = freq;
      osc.detune.value = (i - 1) * 4;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.05 : 0.032;
      osc.connect(g).connect(this.musicBus!);
      osc.start();
      this.drones.push(osc);
      this.droneGains.push(g);
    });

    // Filtered noise bed (rain / wind / page rustle)
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 918273;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = "bandpass";
    this.noiseFilter.frequency.value = 900;
    this.noiseFilter.Q.value = 0.6;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.018;
    noise.connect(this.noiseFilter).connect(this.noiseGain).connect(this.musicBus);
    noise.start();
  }

  setMood(mood: SoundMood): void {
    this.mood = mood;
    if (!this.ctx || this.drones.length < 3) return;
    const t = this.ctx.currentTime;
    const chord = CHORDS[mood];
    this.drones.forEach((d, i) => d.frequency.setTargetAtTime(chord[i], t, 1.4));
    const nf = this.noiseFilter;
    const ng = this.noiseGain;
    if (nf && ng) {
      const freq = mood === "summer" ? 2600 : mood === "farewell" ? 650 : mood === "outside" ? 1200 : 900;
      const gain = mood === "summer" ? 0.042 : mood === "farewell" ? 0.03 : mood === "library" ? 0.01 : 0.016;
      nf.frequency.setTargetAtTime(freq, t, 1.2);
      ng.gain.setTargetAtTime(gain, t, 1.2);
    }
    this.noteStep = 0;
  }

  /** Called from the fixed update loop to schedule sparse pentatonic bell notes. */
  updateMusic(paused: boolean): void {
    if (!this.ctx || !this.musicBus || this.disposed || this.muted) return;
    const now = this.ctx.currentTime;
    if (now < this.nextNoteAt) return;
    const interval = paused ? 2.6 : 1.45;
    this.nextNoteAt = Math.max(now, this.nextNoteAt) + interval + ((this.noteStep * 37) % 5) * 0.19;
    const scale = SCALES[this.mood];
    const f = scale[(this.noteStep * 3 + (this.noteStep >> 1)) % scale.length];
    this.noteStep++;
    this.pluck(f, 2.2, paused ? 0.022 : 0.045);
    if (this.noteStep % 4 === 0) this.pluck(f * 2, 1.8, 0.018);
  }

  private pluck(freq: number, dur: number, gainVal: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gainVal, t + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  startMusic(): void {
    const ctx = this.ensureCtx();
    if (ctx) this.nextNoteAt = ctx.currentTime + 0.4;
  }

  stopMusic(): void {
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
  }

  sfx(id: SfxId): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    switch (id) {
      case "ui":
        this.tone("sine", 520, 700, 0.07, 0.12);
        break;
      case "step": {
        if (t - this.lastStepAt < 0.28) return;
        this.lastStepAt = t;
        this.noiseBurst(0.055, 700, 0.035);
        break;
      }
      case "page":
        this.noiseBurst(0.55, 1400, 0.14, 0.25);
        this.tone("sine", 240, 420, 0.4, 0.1);
        break;
      case "pulse":
        this.tone("sine", 330, 660, 0.7, 0.18);
        this.tone("triangle", 495, 990, 0.55, 0.08);
        this.noiseBurst(0.3, 2200, 0.05);
        break;
      case "awaken":
        this.tone("sine", 261.63, 523.25, 0.9, 0.18);
        this.tone("triangle", 392, 784, 1.1, 0.1);
        this.tone("sine", 659.25, 1046.5, 1.3, 0.08);
        break;
      case "syllable":
        this.tone("sine", 880, 1320, 0.28, 0.14);
        setTimeout(() => this.tone("sine", 1174.66, 1567.98, 0.4, 0.1), 90);
        break;
      case "echo":
        this.tone("sine", 587.33, 880, 0.8, 0.13);
        this.tone("triangle", 440, 659.25, 0.9, 0.07);
        break;
      case "heal":
        this.tone("sine", 660, 880, 0.16, 0.05);
        break;
      case "error":
        this.tone("triangle", 220, 155, 0.28, 0.15);
        break;
      case "win":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          setTimeout(() => this.tone("sine", f, f * 1.01, 1.4, 0.13), i * 130);
        });
        break;
      case "lose":
        this.tone("sawtooth", 196, 65, 0.9, 0.12);
        this.tone("sine", 146.83, 73.42, 1.2, 0.12);
        break;
    }
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gainVal: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gainVal, t + Math.min(0.04, dur * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noiseBurst(dur: number, cutoff: number, gainVal: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let s = 1234567;
    for (let i = 0; i < len; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const env = 1 - i / len;
      d[i] = ((s / 4294967296) * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = cutoff;
    filter.Q.value = 0.8;
    const env = ctx.createGain();
    env.gain.value = gainVal;
    src.connect(filter).connect(env).connect(this.master);
    src.start(ctx.currentTime + delay);
  }

  /** Browser Korean TTS for Hangul words (gracefully no-ops if unsupported). */
  speakKorean(text: string): boolean {
    try {
      if (!("speechSynthesis" in window)) return false;
      const koVoice = getKoreanVoice();
      if (!koVoice) return false; // Never read Korean with a non-Korean default voice (causes wrong pronunciation).
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR";
      u.rate = 0.78;
      u.voice = koVoice;
      window.speechSynthesis.speak(u);
      return true;
    } catch {
      return false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachUnlock();
    for (const d of this.drones) {
      try {
        d.stop();
      } catch {
        // already stopped
      }
    }
    this.drones = [];
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
    this.master?.disconnect();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }
}
