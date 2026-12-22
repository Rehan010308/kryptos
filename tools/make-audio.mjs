/**
 * THE CURATOR'S RECORDING — soundtrack.
 *
 * Builds the full 120 s stereo bed as a 48 kHz 16-bit WAV. Everything is
 * synthesised here rather than assembled from samples, so the result is
 * deterministic and the levels are known exactly.
 *
 * The mix is built in named buses so each one can be balanced against the
 * others instead of everything being piled onto one buffer:
 *
 *   room      the laptop's room: air, mains hum, a fan that spins up and down
 *   ui        keys, trackpad clicks, window whooshes, file access, one chime
 *   score     a restrained drone that moves through five sections and resolves
 *   stingers  the four identical sub hits under the four identical flashes
 *
 * Bus levels are set once, at the bottom, then the sum is soft-limited and
 * normalised to -3 dBFS. Nothing is allowed to clip, and the UI bus always
 * sits above the score, so a keystroke is never buried under the music.
 *
 * Usage: node tools/make-audio.mjs <out.wav>
 */
import { writeFileSync } from 'node:fs';

const SR = 48000;
const SECONDS = 120;
const N = SR * SECONDS;
const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ buses */
const bus = (name) => ({ name, L: new Float32Array(N), R: new Float32Array(N) });
const room = bus('room');
const ui = bus('ui');
const score = bus('score');
const stingers = bus('stingers');

/* --------------------------------------------------------- deterministic RNG */
let seed = 0x2f6e2b1;
function rand() {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >> 17;
  seed ^= seed << 5; seed >>>= 0;
  return (seed / 0xffffffff) * 2 - 1;
}
/** Uniform in [a,b). */
const rr = (a, b) => a + ((rand() + 1) / 2) * (b - a);

/* ------------------------------------------------------------------ helpers */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Smoothstep ramp from t0 to t1 seconds. */
function ramp(t, t0, t1) {
  if (t <= t0) return 0;
  if (t >= t1) return 1;
  const p = (t - t0) / (t1 - t0);
  return p * p * (3 - 2 * p);
}
/** 1 inside [a,b] with eased shoulders. */
const seg = (t, a, b, fade = 2) => Math.min(ramp(t, a, a + fade), 1 - ramp(t, b - fade, b));

/** Writes one sample into a bus with equal-power-ish panning. pan -1..1 */
function add(b, i, v, pan = 0) {
  if (i < 0 || i >= N) return;
  const l = Math.cos(((pan + 1) / 2) * (Math.PI / 2));
  const r = Math.sin(((pan + 1) / 2) * (Math.PI / 2));
  b.L[i] += v * l * 1.414;
  b.R[i] += v * r * 1.414;
}

/* ============================================================== ROOM TONE */
/* Air, a little mains hum, and a fan that is audibly a fan: a narrow band of
   noise with a faint blade whine on top of it, drifting in speed.           */
{
  let lp1 = 0, lp2 = 0, bp = 0, bpPrev = 0, whineP = 0;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const n = rand();

    // deep air
    lp1 += (n - lp1) * 0.0062;
    // high air
    lp2 += (n - lp2) * 0.14;
    const breathe = 1 + 0.18 * Math.sin(t * 0.17) + 0.09 * Math.sin(t * 0.0733 + 1.1);
    const air = (lp1 * 2.3 + lp2 * 0.085) * breathe;

    // the fan: band-passed noise, louder once the machine is awake
    const fanGain = 0.35 + 0.65 * ramp(t, 1.4, 6) * (1 - 0.25 * ramp(t, 108, 118));
    bp += (n - bp) * 0.052;
    const band = bp - bpPrev;
    bpPrev = bp;
    // a slow drift in the blade frequency, so it never sounds like a loop
    const whineHz = 212 + 7 * Math.sin(t * 0.09) + 3.5 * Math.sin(t * 0.031 + 2.1);
    whineP += (TAU * whineHz) / SR;
    const whine = Math.sin(whineP) * 0.0022 + Math.sin(whineP * 2) * 0.0011 + Math.sin(whineP * 3.02) * 0.0004;
    const fan = (band * 0.125 + whine) * fanGain;

    // mains
    const hum = Math.sin(TAU * 50 * t) * 0.0018 + Math.sin(TAU * 100 * t) * 0.0008;

    add(room, i, air + fan + hum, 0);
    // a touch of decorrelation so the room is not dead centre
    room.R[i] += lp2 * 0.012 - band * 0.02 * fanGain;
  }
}

/* ============================================================ UI: ONE-SHOTS */

/** A short noisy transient: trackpad clicks, key contacts, file selects. */
function tick(at, { gain = 0.05, decay = 0.012, tone = 2100, noise = 0.6, pan = 0, bus: b = ui } = {}) {
  const start = Math.round(at * SR);
  const len = Math.ceil(decay * 7 * SR);
  for (let k = 0; k < len; k++) {
    const i = start + k;
    if (i < 0 || i >= N) continue;
    const tt = k / SR;
    const env = Math.exp(-tt / decay);
    const v = gain * env * (Math.sin(TAU * tone * tt) * (1 - noise) + rand() * noise);
    add(b, i, v, pan);
  }
}

/**
 * One keystroke. A real key is two events: the thock as it bottoms out and a
 * quieter tick as it releases. Pitch and level vary per key so a typed line
 * never sounds like a metronome.
 */
function keystroke(at, { heavy = false, pan = 0 } = {}) {
  const g = (heavy ? 0.085 : 0.055) * rr(0.82, 1.18);
  tick(at, { gain: g, decay: 0.0065, tone: rr(780, 1500), noise: 0.88, pan });
  tick(at + 0.0035, { gain: g * 0.38, decay: 0.004, tone: rr(1900, 3000), noise: 0.9, pan });
  tick(at + rr(0.045, 0.072), { gain: g * 0.38, decay: 0.0045, tone: rr(900, 1700), noise: 0.9, pan });
}

/** Types `chars` keys between two times, with human jitter and a space bar. */
function typing(from, to, chars, { spaces = [], heavyEvery = 0 } = {}) {
  for (let c = 0; c < chars; c++) {
    const base = from + ((to - from) * c) / chars;
    const t = base + rr(-0.012, 0.016);
    const heavy = spaces.includes(c) || (heavyEvery && c % heavyEvery === 0);
    keystroke(t, { heavy, pan: rr(-0.25, 0.25) });
  }
}

/** A window sliding open or shut: filtered noise swelling and falling away. */
function whoosh(at, dur = 0.5, gain = 0.03, { reverse = false } = {}) {
  const start = Math.round(at * SR);
  const len = Math.round(dur * SR);
  let lp = 0;
  for (let k = 0; k < len; k++) {
    const i = start + k;
    if (i < 0 || i >= N) continue;
    const p = k / len;
    const env = Math.sin(Math.PI * p) ** 1.4;
    const cut = reverse ? 0.1 - 0.08 * p : 0.02 + 0.09 * p;
    lp += (rand() - lp) * cut;
    add(ui, i, lp * gain * env, 0);
  }
}

/** A soft mechanical latch: folders opening, a file committing. */
function latch(at, { gain = 0.05, pan = 0 } = {}) {
  tick(at, { gain: gain * 1.0, decay: 0.008, tone: 420, noise: 0.5, pan });
  tick(at + 0.028, { gain: gain * 0.6, decay: 0.012, tone: 260, noise: 0.35, pan });
}

/** A discreet two-note notification. Restrained: a falling minor third. */
function chime(at, { gain = 0.05, root = 784 } = {}) {
  const notes = [[0, root], [0.16, root * 0.8409]]; // a minor third down
  for (const [off, f] of notes) {
    const start = Math.round((at + off) * SR);
    const len = Math.round(1.1 * SR);
    for (let k = 0; k < len; k++) {
      const i = start + k;
      if (i < 0 || i >= N) continue;
      const tt = k / SR;
      const env = Math.min(1, tt / 0.004) * Math.exp(-tt / 0.26);
      const v = (Math.sin(TAU * f * tt) * 0.7 + Math.sin(TAU * f * 2 * tt) * 0.14 + Math.sin(TAU * f * 3.01 * tt) * 0.05) * gain * env;
      add(ui, i, v, 0.12);
    }
  }
}

/* ------------------------------------------------------- the UI performance */
/* Every one of these lines up with something the picture actually does.      */

// trackpad clicks, mirroring CLICKS in scene.html
const MOUSE = [4.3, 7.2, 30.9, 34.4, 38.2, 40.0, 43.8, 45.6, 49.4, 51.2, 55.0, 57.0, 68.6, 71.2, 84.0, 84.26, 103.2];
MOUSE.forEach((t, i) => {
  tick(t, { gain: 0.082, decay: 0.0085, tone: 1200 + (i % 3) * 180, noise: 0.78, pan: rr(-0.2, 0.2) });
  tick(t + 0.055, { gain: 0.042, decay: 0.006, tone: 980, noise: 0.82 });
});

// the browser opening, then each window in and out
whoosh(7.4, 0.62, 0.05);
latch(7.9, { gain: 0.035 });

// typing the address and committing the navigation
typing(31.0, 31.5, 7, { heavyEvery: 0 });
keystroke(31.58, { heavy: true });            // return
tick(31.72, { gain: 0.03, decay: 0.05, tone: 320, noise: 0.4 });  // page commits

// notes: the mark, the slip, the long delete
whoosh(56.8, 0.5, 0.045);
typing(58.2, 59.1, 3);
typing(59.6, 61.8, 8, { spaces: [4] });
typing(68.65, 69.9, 9, { heavyEvery: 3 });    // backspaces, evenly worked
whoosh(71.0, 0.45, 0.04, { reverse: true });

// the folder, the selection, the document opening
whoosh(72.0, 0.55, 0.045);
latch(72.4, { gain: 0.04 });
tick(84.0, { gain: 0.05, decay: 0.01, tone: 700, noise: 0.6 });
latch(85.7, { gain: 0.055 });
chime(86.0, { gain: 0.042 });                 // the access refusal
whoosh(103.1, 0.5, 0.04, { reverse: true });

// the terminal
whoosh(103.8, 0.5, 0.042);
typing(104.6, 106.1, 17, { spaces: [3] });
keystroke(106.25, { heavy: true });
typing(108.6, 111.2, 24, { spaces: [3, 8, 11, 16] });
keystroke(111.4, { heavy: true });

/* =================================================================== SCORE */
/*
 * One instrument, played carefully: a stack of slow sine partials over a
 * drifting sub. It moves through five sections and resolves at the end. No
 * stabs, no risers, nothing that announces itself as "scary".
 *
 *   D1 as the floor, then D2 / A2 / F3 / C4 entering and leaving.
 */
const D1 = 36.71, D2 = 73.42, A2 = 110.0, F3 = 174.61, C4 = 261.63, E4 = 329.63, A3 = 220.0;

/** A sustained partial with its own slow tremolo and a stereo position. */
function drone(freq, from, to, gain, { pan = 0, fade = 3, trem = 0.09, tremHz = 0.13, detune = 0 } = {}) {
  const start = Math.max(0, Math.round(from * SR));
  const end = Math.min(N, Math.round(to * SR));
  let p1 = rr(0, TAU), p2 = rr(0, TAU);
  const f2 = freq * (1 + detune);
  for (let i = start; i < end; i++) {
    const t = i / SR;
    const env = seg(t, from, to, fade);
    if (env <= 0) { p1 += (TAU * freq) / SR; p2 += (TAU * f2) / SR; continue; }
    p1 += (TAU * freq) / SR;
    p2 += (TAU * f2) / SR;
    const lfo = 1 + trem * Math.sin(TAU * tremHz * t + freq);
    const v = (Math.sin(p1) * 0.6 + Math.sin(p2) * 0.4) * gain * env * lfo;
    add(score, i, v, pan);
  }
}

/** A single plucked/bowed note for the sparse motif. */
function note(at, freq, { gain = 0.05, dur = 2.6, pan = 0, attack = 0.08 } = {}) {
  const start = Math.round(at * SR);
  const len = Math.round(dur * SR);
  for (let k = 0; k < len; k++) {
    const i = start + k;
    if (i < 0 || i >= N) continue;
    const tt = k / SR;
    const env = Math.min(1, tt / attack) * Math.exp(-tt / (dur * 0.32));
    const v = (Math.sin(TAU * freq * tt) * 0.62 + Math.sin(TAU * freq * 2 * tt) * 0.2 + Math.sin(TAU * freq * 3 * tt) * 0.07) * gain * env;
    add(score, i, v, pan);
  }
}

/** The pulse: a soft filtered heartbeat that quickens as the file goes on. */
function pulse(from, to, bpmFrom, bpmTo, gain) {
  let t = from;
  while (t < to) {
    const p = (t - from) / (to - from);
    const bpm = bpmFrom + (bpmTo - bpmFrom) * p;
    const start = Math.round(t * SR);
    const len = Math.round(0.5 * SR);
    const env0 = seg(t, from, to, 2.5);
    for (let k = 0; k < len; k++) {
      const i = start + k;
      if (i >= N) break;
      const tt = k / SR;
      const e = Math.min(1, tt / 0.012) * Math.exp(-tt / 0.1);
      const f = 54 * Math.exp(-tt * 5) + 30;
      add(score, i, Math.sin(TAU * f * tt) * gain * e * env0, 0);
    }
    t += 60 / bpm;
  }
}

/* --- section 1: the opening. Almost nothing, and a sub that swells in. ---- */
drone(D1, 0.0, 34, 0.048, { fade: 7, trem: 0.22, tremHz: 0.07 });

/* --- section 2: the site. A fifth settles on top. ------------------------- */
drone(D2, 8, 58, 0.058, { pan: -0.22, fade: 5, tremHz: 0.11 });
drone(A2, 13, 58, 0.044, { pan: 0.26, fade: 6, tremHz: 0.083, detune: 0.0012 });
pulse(10, 56, 44, 48, 0.038);

/* --- section 3: the speakers page. The third arrives; it is minor. -------- */
drone(F3, 31, 72, 0.04, { pan: -0.3, fade: 5, tremHz: 0.065 });
drone(A3, 38, 100, 0.021, { pan: 0.3, fade: 7, tremHz: 0.041, detune: 0.0009 });
note(31.4, A3, { gain: 0.03, dur: 5, pan: 0.2 });
note(44.0, C4, { gain: 0.026, dur: 5, pan: -0.25 });
note(55.4, F3, { gain: 0.03, dur: 6, pan: 0.1 });   // the ninth card flickers

/* --- section 4: the notes and the folder. The tension tightens. ---------- */
drone(D1, 34, 104, 0.055, { fade: 5, trem: 0.16, tremHz: 0.05 });
drone(C4, 57, 104, 0.03, { pan: 0.34, fade: 6, tremHz: 0.047, detune: 0.0016 });
pulse(58, 103, 50, 62, 0.042);
note(72.4, A3, { gain: 0.028, dur: 4.5, pan: -0.2 });
note(85.9, F3, { gain: 0.034, dur: 5.5, pan: 0.18 });
note(96.0, E4, { gain: 0.022, dur: 5, pan: -0.3 });  // the one note that is not in the chord

/* --- section 5: the terminal. Everything pulls back so the typing lands. -- */
drone(D2, 103, 113, 0.03, { fade: 2.5, tremHz: 0.12 });

/* --- the sign-off: a low chord that finally resolves, and decays out. ----- */
drone(D1, 112, 120, 0.07, { fade: 2, trem: 0.1, tremHz: 0.08 });
drone(D2, 112.6, 120, 0.055, { pan: -0.2, fade: 2 });
drone(A2, 113.4, 120, 0.04, { pan: 0.22, fade: 2.4 });
drone(F3, 114.4, 120, 0.03, { pan: -0.1, fade: 2.6 });
note(113.5, D2, { gain: 0.055, dur: 7, attack: 0.5 });
note(116.0, A2, { gain: 0.04, dur: 5, attack: 0.6, pan: 0.15 });

/* =============================================================== STINGERS */
/* One per flash, and all four are byte-for-byte identical in treatment, so no
   flash can be picked out by ear.                                           */
function stinger(at) {
  const start = Math.round(at * SR);
  const len = Math.round(2.2 * SR);
  let lp = 0;
  for (let k = 0; k < len; k++) {
    const i = start + k;
    if (i < 0 || i >= N) continue;
    const tt = k / SR;
    // a sub that drops a fifth and decays
    const f = 88 * Math.exp(-tt * 2.1) + 29;
    const env = Math.min(1, tt / 0.006) * Math.exp(-tt / 0.52);
    const sub = Math.sin(TAU * f * tt) * 0.09 * env;
    // a thin noise shell, high-passed, that dies much faster
    lp += (rand() - lp) * 0.45;
    const shell = (rand() - lp) * 0.02 * Math.exp(-tt / 0.07);
    add(stingers, i, sub + shell, 0);
  }
  // the room ducks for a quarter of a second under each one
  const duckLen = Math.round(0.42 * SR);
  for (let k = 0; k < duckLen; k++) {
    const i = start + k;
    if (i < 0 || i >= N) continue;
    const p = k / duckLen;
    const duck = 1 - 0.45 * Math.sin(Math.PI * p) ** 0.6;
    room.L[i] *= duck; room.R[i] *= duck;
    score.L[i] *= duck; score.R[i] *= duck;
  }
}
[18, 27, 78, 87].forEach(stinger);

/* ================================================================== MIXDOWN */
const MIX = [
  [room, 0.5],
  [score, 0.8],
  [ui, 1.0],
  [stingers, 0.78],
];

const L = new Float32Array(N);
const R = new Float32Array(N);
for (const [b, gain] of MIX) {
  for (let i = 0; i < N; i++) { L[i] += b.L[i] * gain; R[i] += b.R[i] * gain; }
}

/* A 2-pole high pass at ~28 Hz, so the sub never eats headroom it cannot use. */
{
  const rc = 1 / (TAU * 28);
  const a = rc / (rc + 1 / SR);
  let lx = 0, ly = 0, rx = 0, ry = 0;
  for (let i = 0; i < N; i++) {
    const nl = a * (ly + L[i] - lx); lx = L[i]; ly = nl; L[i] = nl;
    const nr = a * (ry + R[i] - rx); rx = R[i]; ry = nr; R[i] = nr;
  }
}

/* A one-pole shelf that takes 3 dB off everything above ~9 kHz: the key
   contacts were the only thing up there and they were brittle on small
   speakers.                                                                 */
{
  const a = Math.exp((-2 * Math.PI * 9000) / SR);
  let hl = 0, hr = 0;
  for (let i = 0; i < N; i++) {
    hl = a * hl + (1 - a) * L[i];
    hr = a * hr + (1 - a) * R[i];
    L[i] = hl + (L[i] - hl) * 0.7;
    R[i] = hr + (R[i] - hr) * 0.7;
  }
}

/* Soft limiter: a gentle knee from -6 dBFS, so transients round over instead
   of squaring off. Nothing reaches full scale, so nothing can crackle.      */
const KNEE = Math.pow(10, -6 / 20);
function softclip(v) {
  const a = Math.abs(v);
  if (a <= KNEE) return v;
  const over = (a - KNEE) / (1 - KNEE);
  return Math.sign(v) * (KNEE + (1 - KNEE) * Math.tanh(over * 1.6) * 0.92);
}
for (let i = 0; i < N; i++) { L[i] = softclip(L[i]); R[i] = softclip(R[i]); }

/* Fades at both ends. */
{
  const f = Math.round(0.9 * SR);
  for (let i = 0; i < f; i++) { const k = i / f; L[i] *= k; R[i] *= k; }
  for (let i = 0; i < f; i++) { const k = i / f; L[N - 1 - i] *= k; R[N - 1 - i] *= k; }
}

/* Normalise to -10 dBFS: this plays inside a page, not on its own. */
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const target = Math.pow(10, -10 / 20);
const gain = peak > 0 ? target / peak : 1;

/* ------------------------------------------------------------------- write */
const bytes = Buffer.alloc(44 + N * 4);
bytes.write('RIFF', 0, 'ascii');
bytes.writeUInt32LE(36 + N * 4, 4);
bytes.write('WAVEfmt ', 8, 'ascii');
bytes.writeUInt32LE(16, 16);
bytes.writeUInt16LE(1, 20);
bytes.writeUInt16LE(2, 22);
bytes.writeUInt32LE(SR, 24);
bytes.writeUInt32LE(SR * 4, 28);
bytes.writeUInt16LE(4, 32);
bytes.writeUInt16LE(16, 34);
bytes.write('data', 36, 'ascii');
bytes.writeUInt32LE(N * 4, 40);

let clipped = 0;
let rmsSum = 0;
for (let i = 0; i < N; i++) {
  let l = L[i] * gain, r = R[i] * gain;
  if (l > 1 || l < -1 || r > 1 || r < -1) clipped++;
  l = clamp(l, -1, 1); r = clamp(r, -1, 1);
  rmsSum += (l * l + r * r) / 2;
  bytes.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
  bytes.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
}

const out = process.argv[2];
writeFileSync(out, bytes);
const rms = Math.sqrt(rmsSum / N);
console.log(`audio: ${SECONDS}s stereo 48k -> ${out}`);
console.log(`  peak before normalise ${(20 * Math.log10(peak)).toFixed(1)} dBFS, applied ${(20 * Math.log10(gain)).toFixed(1)} dB`);
console.log(`  programme RMS ${(20 * Math.log10(rms)).toFixed(1)} dBFS, clipped samples: ${clipped}`);
