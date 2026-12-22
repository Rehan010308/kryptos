import { load, store } from './util';

/** Small synthesised sound effects. Off until the player turns sound on. No audio files to download. */
let ctx: AudioContext | null = null;
let enabled = load('mi-sound') === 'on';
const listeners = new Set<(on: boolean) => void>();

export const sound = {
  get enabled() {
    return enabled;
  },
  setEnabled(on: boolean) {
    enabled = on;
    store('mi-sound', on ? 'on' : 'off');
    if (on) ensure();
    listeners.forEach((l) => l(on));
    if (on) play('tick');
  },
  subscribe(fn: (on: boolean) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  play,
};

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number, slideTo?: number) {
  const c = ensure();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

function play(kind: 'tick' | 'wrong' | 'unlock' | 'reveal') {
  if (!enabled) return;
  try {
    if (kind === 'tick') tone(1200, 0, 0.05, 'square', 0.03);
    if (kind === 'wrong') { tone(140, 0, 0.18, 'sawtooth', 0.05); tone(110, 0.12, 0.22, 'sawtooth', 0.04); }
    if (kind === 'unlock') { tone(392, 0, 0.18, 'triangle', 0.08); tone(587, 0.12, 0.22, 'triangle', 0.08); tone(784, 0.26, 0.4, 'sine', 0.07); }
    if (kind === 'reveal') {
      // An actual echo: the same note, quieter each time.
      [0, 0.45, 0.9, 1.35, 1.8].forEach((t, i) => tone(523, t, 0.9, 'sine', 0.12 / (i + 1)));
      tone(65, 0, 2.6, 'sine', 0.1, 55);
    }
  } catch {
    /* audio is decoration; never break the hunt for it */
  }
}
