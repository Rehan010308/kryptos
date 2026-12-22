/**
 * THE SCORE.
 *
 * Five movements, one per stage, played by one instrument that never stops.
 * Opening a new stage does not start a new track — it crossfades the voices
 * and moves the harmony, which is the difference between a score and a page
 * that plays music at you. Nothing here is a recording of anything: it is all
 * synthesised in the browser, so it loops without looping, weighs nothing, and
 * is nobody else's work.
 *
 *   01  THE BRIDGE AT MIDNIGHT    two drones a fifth apart, cold air, and one
 *                                 struck bass note every ten or twelve seconds
 *   02  THE CURATOR'S RECORDING   almost nothing: tape air and a slow clock,
 *                                 because the recording has to own the room
 *   03  WHAT THE CURATOR WROTE    the piano arrives — an out-of-tune upright
 *                                 playing a slow figure in A minor
 *   04  THE SPEAKER WHO NEVER     the same piano with a walking left hand and
 *       SPOKE                     a glass bell on the bar line
 *   05  THE CURATOR'S CONFESSION  piano, a bowed pad underneath it, and a low
 *                                 pulse that finally has a heartbeat
 *
 * The piano is the point of the whole thing. It is built partial by partial
 * with a little inharmonicity, a hammer transient, per-partial decay and a
 * slow wow on the tuning, then run through a lowpass at three and a bit
 * kilohertz — which is roughly what a felt-hammered upright recorded onto
 * tape sounds like, and nothing like a sine wave with a title.
 *
 * Three rules it has to obey:
 *   - nothing starts before the player has interacted with the page
 *   - the recording always wins: the score ducks hard while video is playing
 *   - every level change is a ramp, never a jump
 */
import { load, store } from './util';

const VOL_KEY = 'kryptos-music-volume';
const ON_KEY = 'kryptos-music';

type Voice = 'drone' | 'air' | 'piano' | 'pad' | 'pulse' | 'glass';
const VOICES: Voice[] = ['drone', 'air', 'piano', 'pad', 'pulse', 'glass'];

/* ----------------------------------------------------------------- pitches */
const N: Record<string, number> = {
  E1: 41.2, A1: 55, C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98,
  A2: 110, B2: 123.47, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196,
  A3: 220, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, Gs4: 415.3,
  A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, A5: 880,
};

/**
 * One event in a movement's figure: a pitch, where it falls in the loop
 * measured in beats, how long it rings, and how hard it is struck.
 */
interface Hit { n: string; at: number; dur: number; vel: number; voice?: Voice }

/**
 * A movement. `bars` x `beats` is the length of the loop; the figure repeats
 * but the humanising never does, so it is never heard as a loop.
 */
interface Movement {
  title: string;
  bpm: number;
  beats: number;
  bars: number;
  /** Where each voice sits. Anything absent is silent. */
  mix: Partial<Record<Voice, number>>;
  /** The two drone pitches, a fifth apart. */
  drone: [string, string];
  figure: Hit[];
}

/*
 * The harmony under all five movements is the same four chords — Am, F, C, E —
 * so moving between stages is a change of weight and colour rather than a
 * change of key. That is what lets the crossfade sound like one piece.
 */
const MOVEMENTS: Record<number, Movement> = {
  1: {
    title: 'The bridge at midnight',
    bpm: 44, beats: 3, bars: 4,
    mix: { drone: 0.62, air: 0.4, piano: 0.3 },
    drone: ['A2', 'E3'],
    figure: [
      { n: 'A2', at: 0, dur: 7, vel: 0.26 },
      { n: 'E3', at: 5.5, dur: 6, vel: 0.15 },
      { n: 'A2', at: 12, dur: 7, vel: 0.22 },
      { n: 'C4', at: 17, dur: 5, vel: 0.1 },
    ],
  },
  2: {
    title: "The Curator's recording",
    bpm: 44, beats: 3, bars: 4,
    // deliberately bare: the video is the thing being listened to
    mix: { drone: 0.3, air: 0.6, pulse: 0.16, piano: 0.14 },
    drone: ['A2', 'E3'],
    figure: [
      { n: 'A2', at: 0, dur: 8, vel: 0.18 },
      { n: 'A2', at: 9, dur: 8, vel: 0.12 },
    ],
  },
  3: {
    title: 'What the Curator wrote',
    bpm: 46, beats: 3, bars: 4,
    mix: { drone: 0.34, air: 0.34, piano: 1 },
    drone: ['A2', 'E3'],
    /*
     * Three beats to the bar, a bass note on one, the chord on two, and a
     * melody note on three that walks down a step each bar. The left hand is
     * always the lowest note of the chord, which is what makes it sound
     * written rather than generated.
     */
    figure: [
      // bar 1 — Am
      { n: 'A2', at: 0, dur: 3.4, vel: 0.5 },
      { n: 'A3', at: 1, dur: 2.2, vel: 0.26 }, { n: 'C4', at: 1.02, dur: 2.2, vel: 0.24 }, { n: 'E4', at: 1.04, dur: 2.2, vel: 0.22 },
      { n: 'E5', at: 2, dur: 3.6, vel: 0.34 },
      // bar 2 — F
      { n: 'F2', at: 3, dur: 3.4, vel: 0.48 },
      { n: 'A3', at: 4, dur: 2.2, vel: 0.25 }, { n: 'C4', at: 4.02, dur: 2.2, vel: 0.23 }, { n: 'F4', at: 4.04, dur: 2.2, vel: 0.21 },
      { n: 'D5', at: 5, dur: 3.6, vel: 0.31 },
      // bar 3 — C
      { n: 'C3', at: 6, dur: 3.4, vel: 0.46 },
      { n: 'G3', at: 7, dur: 2.2, vel: 0.24 }, { n: 'C4', at: 7.02, dur: 2.2, vel: 0.23 }, { n: 'E4', at: 7.04, dur: 2.2, vel: 0.2 },
      { n: 'C5', at: 8, dur: 3.6, vel: 0.3 },
      // bar 4 — E, which leans back into the A minor
      { n: 'E2', at: 9, dur: 3.4, vel: 0.48 },
      { n: 'B3', at: 10, dur: 2.2, vel: 0.24 }, { n: 'E4', at: 10.02, dur: 2.2, vel: 0.22 }, { n: 'Gs4', at: 10.04, dur: 2.4, vel: 0.2 },
      { n: 'B4', at: 11, dur: 3.2, vel: 0.3 },
    ],
  },
  4: {
    title: 'The speaker who never spoke',
    bpm: 50, beats: 3, bars: 4,
    mix: { drone: 0.3, air: 0.3, piano: 1, pulse: 0.3, glass: 0.5 },
    drone: ['A2', 'E3'],
    figure: [
      // the same four chords, but the left hand walks instead of sitting
      { n: 'A2', at: 0, dur: 2.4, vel: 0.5 }, { n: 'E3', at: 1.5, dur: 1.6, vel: 0.3 },
      { n: 'A3', at: 1, dur: 2, vel: 0.24 }, { n: 'C4', at: 1.02, dur: 2, vel: 0.22 },
      { n: 'E5', at: 2, dur: 3, vel: 0.32 },
      { n: 'A5', at: 0, dur: 6, vel: 0.3, voice: 'glass' },

      { n: 'F2', at: 3, dur: 2.4, vel: 0.48 }, { n: 'C3', at: 4.5, dur: 1.6, vel: 0.3 },
      { n: 'A3', at: 4, dur: 2, vel: 0.23 }, { n: 'F4', at: 4.02, dur: 2, vel: 0.21 },
      { n: 'D5', at: 5, dur: 3, vel: 0.3 },

      { n: 'C3', at: 6, dur: 2.4, vel: 0.46 }, { n: 'G2', at: 7.5, dur: 1.6, vel: 0.3 },
      { n: 'G3', at: 7, dur: 2, vel: 0.23 }, { n: 'E4', at: 7.02, dur: 2, vel: 0.2 },
      { n: 'C5', at: 8, dur: 3, vel: 0.29 },
      { n: 'E5', at: 6, dur: 6, vel: 0.24, voice: 'glass' },

      { n: 'E2', at: 9, dur: 2.4, vel: 0.5 }, { n: 'B2', at: 10.5, dur: 1.6, vel: 0.3 },
      { n: 'B3', at: 10, dur: 2, vel: 0.23 }, { n: 'Gs4', at: 10.02, dur: 2.2, vel: 0.21 },
      { n: 'B4', at: 11, dur: 2.8, vel: 0.3 },
    ],
  },
  5: {
    title: "The Curator's confession",
    bpm: 42, beats: 3, bars: 4,
    mix: { drone: 0.4, air: 0.3, piano: 1, pad: 0.62, pulse: 0.42, glass: 0.34 },
    drone: ['A2', 'E3'],
    figure: [
      { n: 'A1', at: 0, dur: 6, vel: 0.52 },
      { n: 'A3', at: 1, dur: 3, vel: 0.26 }, { n: 'C4', at: 1.03, dur: 3, vel: 0.24 }, { n: 'E4', at: 1.06, dur: 3, vel: 0.22 },
      { n: 'E5', at: 2, dur: 4, vel: 0.33 },

      { n: 'F2', at: 3, dur: 5, vel: 0.5 },
      { n: 'C4', at: 4, dur: 3, vel: 0.25 }, { n: 'F4', at: 4.03, dur: 3, vel: 0.23 },
      { n: 'C5', at: 5, dur: 4, vel: 0.3 },

      { n: 'C2', at: 6, dur: 5, vel: 0.48 },
      { n: 'G3', at: 7, dur: 3, vel: 0.24 }, { n: 'E4', at: 7.03, dur: 3, vel: 0.22 },
      { n: 'G4', at: 8, dur: 4, vel: 0.29 },
      { n: 'A5', at: 6, dur: 7, vel: 0.26, voice: 'glass' },

      // the fourth bar resolves up instead of back: the only major cadence
      // anywhere in the score, and it only ever happens here
      { n: 'E2', at: 9, dur: 5, vel: 0.5 },
      { n: 'A3', at: 10, dur: 3.2, vel: 0.25 }, { n: 'C4', at: 10.03, dur: 3.2, vel: 0.23 }, { n: 'E4', at: 10.06, dur: 3.2, vel: 0.22 },
      { n: 'A4', at: 11, dur: 4, vel: 0.31 },
    ],
  },
};

/** How far ahead the scheduler commits notes to the clock, in seconds. */
const LOOKAHEAD = 1.6;
const TICK = 280;

class Music {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private duckNode: GainNode | null = null;
  private voices: Partial<Record<Voice, GainNode>> = {};
  private started = false;

  /** The stage whose movement is playing. */
  private movement = 1;
  /** Shared detune for every piano partial: the wow of a tired tape. */
  private wow: GainNode | null = null;
  private droneOsc: { a: OscillatorNode; b: OscillatorNode } | null = null;

  private timer: number | null = null;
  /** Clock time of beat zero of the loop currently being played out. */
  private anchor = 0;
  /** How far into this movement's event list the scheduler has committed. */
  private cursor = 0;
  /** The current movement's events, sorted by beat. Rebuilt on every change. */
  private events: Hit[] = [];

  volume = clamp01(Number(load(VOL_KEY) ?? 0.5));
  enabled = load(ON_KEY) !== 'off';

  private listeners = new Set<() => void>();
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.listeners.forEach((l) => l()); }

  /** What is playing, for anything that wants to name it. */
  get movementTitle() { return MOVEMENTS[this.movement]?.title ?? ''; }
  get stage() { return this.movement; }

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
      this.loadEvents();
      this.anchor = this.ctx.currentTime + 0.4;
      this.cursor = 0;
      this.applyMix(0.01);
      this.applyMix(5);
      this.fadeMaster(this.volume, 5);
      this.timer = window.setInterval(() => this.schedule(), TICK);
      this.schedule();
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
    ceiling.frequency.value = 6200;
    ceiling.Q.value = 0.5;

    this.master.connect(this.duckNode).connect(tame).connect(ceiling).connect(ctx.destination);

    for (const v of VOICES) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.master);
      this.voices[v] = g;
    }

    // the wow: ±7 cents at a third of a hertz, shared by every piano partial
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.31;
    this.wow = ctx.createGain();
    this.wow.gain.value = 7;
    lfo.connect(this.wow);
    lfo.start();

    this.buildDrone();
    this.buildAir();
    this.buildPad();
  }

  /** Two drones a fifth apart, each detuned against itself so it never sits still. */
  private buildDrone() {
    const ctx = this.ctx!, out = this.voices.drone!;
    const made: OscillatorNode[] = [];
    for (const [freq, pan, gain] of [[N.A2, -0.3, 0.13], [N.E3, 0.3, 0.09], [N.A3, 0, 0.045]] as const) {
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
        made.push(o);
      }
    }
    // the two the movement is allowed to retune
    this.droneOsc = { a: made[0], b: made[2] };
  }

  /** The room: filtered noise with no seam. */
  private buildAir() {
    const ctx = this.ctx!, out = this.voices.air!;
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

  /** A bowed pad: saw pairs through a slow filter. Only the last movement has it. */
  private buildPad() {
    const ctx = this.ctx!, out = this.voices.pad!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.Q.value = 0.8;
    // the filter breathes, which is what makes a pad sound bowed and not held
    const sweep = ctx.createOscillator();
    sweep.frequency.value = 0.045;
    const sweepAmt = ctx.createGain();
    sweepAmt.gain.value = 320;
    sweep.connect(sweepAmt).connect(lp.frequency);
    sweep.start();
    lp.connect(out);

    for (const [freq, pan] of [[N.A2, -0.35], [N.E3, 0.3], [N.C4, 0.1], [N.A3, -0.15]] as const) {
      for (const detune of [-6, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = freq;
        o.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = 0.022;
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        o.connect(g).connect(p).connect(lp);
        o.start();
      }
    }
  }

  /* ------------------------------------------------------------- the piano */
  /**
   * One struck note. Six partials with a little inharmonicity, each decaying
   * faster than the one below it, a hammer transient on the front, and the
   * whole thing through a lowpass that comes down as the note dies — which is
   * what a real string does and what a sine never does.
   */
  private piano(freq: number, when: number, vel: number, dur: number, out: GainNode) {
    const ctx = this.ctx!;
    const B = 0.00042;            // inharmonicity: upright, not concert grand
    const bodyLP = ctx.createBiquadFilter();
    bodyLP.type = 'lowpass';
    bodyLP.frequency.setValueAtTime(3400, when);
    bodyLP.frequency.exponentialRampToValueAtTime(900, when + Math.min(dur, 5));
    bodyLP.Q.value = 0.4;

    const amp = ctx.createGain();
    amp.gain.value = 1;
    bodyLP.connect(amp).connect(out);

    // the hammer: a few milliseconds of filtered noise, pitched by the note
    const nb = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.03), ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length) ** 2;
    const noise = ctx.createBufferSource();
    noise.buffer = nb;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = Math.min(5200, freq * 6);
    nf.Q.value = 0.7;
    const ng = ctx.createGain();
    ng.gain.value = vel * 0.1;
    noise.connect(nf).connect(ng).connect(amp);
    noise.start(when);

    // this note's own tuning error, so no two strikes are quite in tune
    const off = (Math.random() - 0.5) * 9;

    for (let k = 1; k <= 6; k++) {
      const partial = freq * k * Math.sqrt(1 + B * k * k);
      if (partial > 11000) break;
      const o = ctx.createOscillator();
      o.type = k === 1 ? 'triangle' : 'sine';
      o.frequency.value = partial;
      o.detune.value = off;
      if (this.wow) this.wow.connect(o.detune);

      const g = ctx.createGain();
      const peak = Math.max(0.0001, vel * (0.52 / (k * k * 0.72 + 0.4)));
      const life = dur * (k === 1 ? 1 : 0.42 / Math.sqrt(k));
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(peak, when + 0.006 + k * 0.001);
      g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.12, life));

      o.connect(g).connect(bodyLP);
      o.start(when);
      o.stop(when + dur + 0.2);
    }
  }

  /** A struck glass bell: a clean high partial pair with a very long tail. */
  private bell(freq: number, when: number, vel: number, dur: number, out: GainNode) {
    const ctx = this.ctx!;
    for (const [mult, amt] of [[1, 1], [2.76, 0.4], [5.4, 0.16]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vel * 0.12 * amt), when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur * (mult === 1 ? 1 : 0.5));
      o.connect(g).connect(out);
      o.start(when);
      o.stop(when + dur + 0.2);
    }
  }

  /** A heartbeat under the low end. Felt more than heard. */
  private thump(when: number, vel: number, out: GainNode) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(74, when);
    o.frequency.exponentialRampToValueAtTime(38, when + 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vel), when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.75);
    o.connect(g).connect(out);
    o.start(when);
    o.stop(when + 0.9);
  }

  /* --------------------------------------------------------- the scheduler */
  /**
   * Flattens the movement into one list of events, sorted by when they fall
   * in the loop: the written figure plus a pulse on each bar line. Built once
   * per movement so the scheduler itself does no allocation.
   */
  private loadEvents() {
    const m = MOVEMENTS[this.movement];
    if (!m) { this.events = []; return; }
    const ev: Hit[] = m.figure.map((h) => ({ ...h }));
    if ((m.mix.pulse ?? 0) > 0) {
      for (let b = 0; b < m.bars; b++) ev.push({ n: 'PULSE', at: b * m.beats, dur: 0.8, vel: 0.5, voice: 'pulse' });
    }
    ev.sort((a, b) => a.at - b.at);
    this.events = ev;
  }

  /**
   * Commits every event the horizon has reached to the audio clock, which is
   * the only clock accurate enough to play in time.
   *
   * The anchor is the clock time of beat zero of the loop being played; the
   * cursor is how far down the event list we have got. When the cursor runs
   * off the end the anchor moves on by exactly one loop — so a figure that is
   * longer than the lookahead window still plays all the way through, which a
   * window-at-a-time scheduler cannot do.
   */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.events.length) return;
    const m = MOVEMENTS[this.movement];
    if (!m) return;
    const beat = 60 / m.bpm;
    const loop = m.beats * m.bars * beat;
    const horizon = ctx.currentTime + LOOKAHEAD;
    // a tab left in the background can leave the anchor far in the past
    if (this.anchor < ctx.currentTime - loop) { this.anchor = ctx.currentTime + 0.05; this.cursor = 0; }

    let guard = 0;
    while (guard++ < 256) {
      if (this.cursor >= this.events.length) { this.cursor = 0; this.anchor += loop; continue; }
      const h = this.events[this.cursor];
      const at = this.anchor + h.at * beat;
      if (at > horizon) break;
      this.cursor += 1;
      // humanised a few milliseconds either way, and never the same twice
      const when = Math.max(ctx.currentTime + 0.01, at + (Math.random() - 0.5) * 0.035);
      const vel = h.vel * (0.9 + Math.random() * 0.2);
      const voice = h.voice ?? 'piano';
      const out = this.voices[voice];
      if (!out) continue;
      if (voice === 'pulse') { this.thump(when, vel, out); continue; }
      const freq = N[h.n];
      if (!freq) continue;
      if (voice === 'glass') this.bell(freq, when, vel, h.dur * beat, out);
      else this.piano(freq, when, vel, h.dur * beat, out);
    }
  }

  /* ------------------------------------------------------------ the mixing */
  private applyMix(seconds = 3.5) {
    const ctx = this.ctx;
    if (!ctx) return;
    const m = MOVEMENTS[this.movement];
    if (!m) return;
    for (const v of VOICES) {
      const g = this.voices[v];
      if (g) g.gain.setTargetAtTime(m.mix[v] ?? 0, ctx.currentTime, seconds / 3);
    }
    if (this.droneOsc) {
      const [a, b] = m.drone;
      this.droneOsc.a.frequency.setTargetAtTime(N[a] ?? N.A2, ctx.currentTime, 1.4);
      this.droneOsc.b.frequency.setTargetAtTime(N[b] ?? N.E3, ctx.currentTime, 1.4);
    }
  }

  /**
   * Open a stage's movement. Changing it crossfades the voices and resets the
   * figure to the next bar line, so the piano never starts mid-phrase.
   */
  setMovement(stage: number) {
    const next = MOVEMENTS[stage] ? stage : 1;
    if (next === this.movement) return;
    const grew = next > this.movement;
    this.movement = next;
    this.loadEvents();
    this.applyMix();
    // the new figure starts at the top of its own loop, never mid-phrase
    if (this.ctx) { this.anchor = this.ctx.currentTime + 0.5; this.cursor = 0; }
    // a movement you have climbed into gets a note to mark it
    if (grew) this.accent();
    this.emit();
  }

  /** A discovery. Two notes above the score, nothing more. */
  accent() {
    const ctx = this.ctx;
    if (!this.started || !ctx) return;
    const out = this.voices.glass ?? this.voices.piano;
    if (!out) return;
    // glass may be mixed out in this movement; borrow the piano bus instead
    const bus = (MOVEMENTS[this.movement]?.mix.glass ?? 0) > 0 ? this.voices.glass! : this.voices.piano!;
    this.bell(N.E5, ctx.currentTime + 0.02, 0.5, 4.2, bus);
    this.bell(N.A5, ctx.currentTime + 0.42, 0.34, 5, bus);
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

  /** Only used if the score is ever torn down. */
  stop() {
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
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
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
}

export const music = new Music();

/**
 * Which movement a route is in. Every door the player opens lands on a
 * different one, so the score moves whenever the story does.
 */
export function movementFor(pathname: string): number {
  if (pathname.startsWith('/hunt/confession')) return 5;
  if (pathname.startsWith('/speakers')) return 4;
  if (pathname.startsWith('/hunt/note/')) {
    const n = Number(pathname.split('/hunt/note/')[1]?.split('/')[0]);
    return n === 1 ? 2 : n === 2 ? 4 : n === 3 ? 5 : 1;
  }
  if (pathname.startsWith('/hunt/recording')) return 3;
  return 1;
}
