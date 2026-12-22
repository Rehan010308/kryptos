/**
 * THE SCORE.
 *
 * A single continuous ambient bed that plays underneath the whole hunt and
 * never restarts. Navigating between stages crossfades its two layers rather
 * than starting a new track, which is the difference between a soundtrack and
 * a page that plays music at you.
 *
 * It is synthesised in the browser rather than downloaded: two slow drones a
 * fifth apart, a sparse piano-ish figure that only plays on discoveries, and
 * a filtered noise floor with the occasional distant metallic ring. That is a
 * few hundred lines of maths instead of a few megabytes of audio, it loops
 * seamlessly because there is no loop, and it is nobody else's recording.
 *
 * Three rules it has to obey:
 *   - nothing starts before the player has interacted with the page
 *   - the recording always wins: the bed ducks hard while video is playing
 *   - every level change is a ramp, never a jump
 */
import { load, store } from './util';

type Intensity = 'calm' | 'investigate' | 'close';

const VOL_KEY = 'kryptos-music-volume';
const ON_KEY = 'kryptos-music';

/** Where each layer sits at each intensity. */
const MIX: Record<Intensity, { bed: number; air: number; pulse: number }> = {
  calm: { bed: 0.5, air: 0.35, pulse: 0 },
  investigate: { bed: 0.72, air: 0.5, pulse: 0.22 },
  close: { bed: 1, air: 0.72, pulse: 0.42 },
};

const A2 = 110, E3 = 164.81, A3 = 220, C4 = 261.63, E4 = 329.63, G4 = 392;

class Music {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private duckNode: GainNode | null = null;
  private layers: Record<'bed' | 'air' | 'pulse', GainNode | null> = { bed: null, air: null, pulse: null };
  private started = false;
  private intensity: Intensity = 'calm';
  /** Held so the sparse figure can be cancelled if the score is torn down. */
  private pulseTimer: number | null = null;


  /** 0..1. Persisted, and applied live. */
  volume = clamp01(Number(load(VOL_KEY) ?? 0.55));
  enabled = load(ON_KEY) !== 'off';

  private listeners = new Set<() => void>();
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.listeners.forEach((l) => l()); }

  /**
   * Called from the first real interaction. Browsers will not let audio start
   * before one, and nothing here fights that.
   */
  start() {
    if (this.started || !this.enabled) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.build();
      this.started = true;
      this.applyMix(0.001);
      this.fadeMaster(this.volume, 4);
    } catch {
      /* a browser that will not give us audio simply gets no music */
    }
  }

  private build() {
    const ctx = this.ctx!;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.duckNode = ctx.createGain();
    this.duckNode.gain.value = 1;

    // one shelf across the whole score, so it never competes with speech
    const tame = ctx.createBiquadFilter();
    tame.type = 'lowshelf';
    tame.frequency.value = 180;
    tame.gain.value = 2;
    const ceiling = ctx.createBiquadFilter();
    ceiling.type = 'lowpass';
    ceiling.frequency.value = 5200;
    ceiling.Q.value = 0.5;

    this.master.connect(this.duckNode).connect(tame).connect(ceiling).connect(ctx.destination);

    for (const k of ['bed', 'air', 'pulse'] as const) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.master);
      this.layers[k] = g;
    }

    this.buildBed();
    this.buildAir();
    this.schedulePulse();
  }

  /** Two drones a fifth apart, each detuned against itself so it never sits still. */
  private buildBed() {
    const ctx = this.ctx!, out = this.layers.bed!;
    for (const [freq, pan, gain] of [[A2, -0.3, 0.13], [E3, 0.3, 0.09], [A3, 0, 0.05]] as const) {
      for (const detune of [-4, 5]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = freq;
        o.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = gain;
        // a slow tremolo on an irrational period, so nothing ever loops
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.037 + freq / 9000;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = gain * 0.4;
        lfo.connect(lfoGain).connect(g.gain);
        const panner = ctx.createStereoPanner();
        panner.pan.value = pan;
        o.connect(g).connect(panner).connect(out);
        o.start();
        lfo.start();
      }
    }
  }

  /** The room: filtered noise, plus a distant metallic ring now and then. */
  private buildAir() {
    const ctx = this.ctx!, out = this.layers.air!;
    const len = ctx.sampleRate * 8;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const n = Math.random() * 2 - 1;
        lp += (n - lp) * 0.02;
        d[i] = lp * 2.2;
      }
      // make the ends meet, so the loop has no seam
      const f = ctx.sampleRate * 0.5;
      for (let i = 0; i < f; i++) {
        const k = i / f;
        d[i] = d[i] * k + d[len - f + i] * (1 - k);
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.11;
    src.connect(g).connect(out);
    src.start();
  }

  /** A sparse figure, only at the higher intensities. Never on a timer the ear can follow. */
  private schedulePulse() {
    const next = () => {
      const gap = 7000 + Math.random() * 11000;
      this.pulseTimer = window.setTimeout(() => {
        if (this.ctx && this.layers.pulse) {
          const notes = [C4, E4, G4, A3];
          this.note(notes[Math.floor(Math.random() * notes.length)], this.layers.pulse, 0.07, 3.4);
        }
        next();
      }, gap);
    };
    next();
  }

  /** One struck note with a long tail: the closest this gets to a piano. */
  private note(freq: number, out: GainNode, gain: number, dur: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1600;
    o.connect(g).connect(lp).connect(out);
    o.start(t);
    o.stop(t + dur + 0.1);
  }

  /** A discovery. One note above the bed, nothing more. */
  accent() {
    if (!this.started || !this.ctx || !this.layers.pulse) return;
    this.note(E4, this.layers.pulse, 0.11, 4.2);
    window.setTimeout(() => {
      if (this.ctx && this.layers.pulse) this.note(G4, this.layers.pulse, 0.07, 5);
    }, 420);
  }

  private applyMix(time = 2.5) {
    if (!this.ctx) return;
    const m = MIX[this.intensity];
    for (const k of ['bed', 'air', 'pulse'] as const) {
      const g = this.layers[k];
      if (g) g.gain.setTargetAtTime(m[k], this.ctx.currentTime, time / 3);
    }
  }

  /** Stages set this; the change is always a ramp. */
  setIntensity(i: Intensity) {
    if (this.intensity === i) return;
    this.intensity = i;
    this.applyMix();
  }

  /**
   * The recording is playing, so get out of its way. 0 = full duck.
   * Ramped over 600ms in, 1.2s out, so neither edge is audible as a jump.
   */
  duck(to: number) {
    if (!this.ctx || !this.duckNode) return;
    const t = this.ctx.currentTime;
    this.duckNode.gain.cancelScheduledValues(t);
    this.duckNode.gain.setValueAtTime(this.duckNode.gain.value, t);
    this.duckNode.gain.linearRampToValueAtTime(to, t + (to < 0.9 ? 0.6 : 1.2));
  }

  private fadeMaster(to: number, seconds: number) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
    this.master.gain.linearRampToValueAtTime(Math.max(0.0001, to), t + seconds);
  }

  setVolume(v: number) {
    this.volume = clamp01(v);
    store(VOL_KEY, String(this.volume));
    if (this.enabled) this.fadeMaster(this.volume, 0.25);
    this.emit();
  }

  /** Cancels the sparse figure. Only used if the score is ever torn down. */
  stop() {
    if (this.pulseTimer !== null) { clearTimeout(this.pulseTimer); this.pulseTimer = null; }
    this.fadeMaster(0, 0.4);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    store(ON_KEY, on ? 'on' : 'off');
    if (on) {
      if (!this.started) this.start();
      else this.fadeMaster(this.volume, 1.2);
    } else {
      this.fadeMaster(0, 0.6);
    }
    this.emit();
  }
}

function clamp01(v: number) {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.55;
}

export const music = new Music();

/** What each route sounds like. */
export function intensityFor(pathname: string): Intensity {
  if (pathname.startsWith('/hunt/confession')) return 'close';
  if (pathname.startsWith('/hunt/recording') || pathname.startsWith('/speakers') || pathname.startsWith('/hunt/note')) return 'investigate';
  return 'calm';
}
