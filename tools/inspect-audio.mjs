/**
 * Reads back a rendered WAV and prints what is actually in it: a loudness
 * profile, where the transients are, how much low/mid/high energy each section
 * carries, and whether anything clips or sits at DC.
 *
 * It is the closest thing to listening that a build script can do, and it is
 * how the recording's mix gets checked after every change.
 *
 *   node tools/inspect-audio.mjs <file.wav> [--events t1,t2,...]
 */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const evArg = process.argv.find((a) => a.startsWith('--events='));
const events = evArg ? evArg.split('=')[1].split(',').map(Number) : [];

const buf = readFileSync(file);
if (buf.toString('ascii', 0, 4) !== 'RIFF') throw new Error('not a RIFF file');

// walk the chunks rather than assuming a 44-byte header
let pos = 12, fmt = null, dataAt = 0, dataLen = 0;
while (pos + 8 <= buf.length) {
  const id = buf.toString('ascii', pos, pos + 4);
  const size = buf.readUInt32LE(pos + 4);
  if (id === 'fmt ') {
    fmt = { channels: buf.readUInt16LE(pos + 10), rate: buf.readUInt32LE(pos + 12), bits: buf.readUInt16LE(pos + 22) };
  } else if (id === 'data') { dataAt = pos + 8; dataLen = size; }
  pos += 8 + size + (size % 2);
}
if (!fmt || !dataAt) throw new Error('missing fmt or data chunk');

const bytesPerSample = fmt.bits / 8;
const frames = Math.floor(dataLen / (bytesPerSample * fmt.channels));
const L = new Float32Array(frames);
const R = new Float32Array(frames);
for (let i = 0; i < frames; i++) {
  const o = dataAt + i * bytesPerSample * fmt.channels;
  L[i] = buf.readInt16LE(o) / 32768;
  R[i] = fmt.channels > 1 ? buf.readInt16LE(o + 2) / 32768 : L[i];
}
const SR = fmt.rate;
const dur = frames / SR;
const db = (v) => (v > 0 ? 20 * Math.log10(v) : -Infinity);
const fmtDb = (v) => (v > 0 ? db(v).toFixed(1).padStart(6) : '  -inf');

console.log(`${file}`);
console.log(`  ${fmt.channels}ch ${SR} Hz ${fmt.bits}-bit · ${dur.toFixed(2)} s · ${(buf.length / 1024 / 1024).toFixed(1)} MB`);

/* --------------------------------------------------------- global measures */
let peak = 0, sum = 0, dcL = 0, dcR = 0, atFull = 0;
for (let i = 0; i < frames; i++) {
  const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
  if (a > peak) peak = a;
  if (a >= 0.9995) atFull++;
  sum += (L[i] * L[i] + R[i] * R[i]) / 2;
  dcL += L[i]; dcR += R[i];
}
const rms = Math.sqrt(sum / frames);
console.log(`  peak ${fmtDb(peak)} dBFS · RMS ${fmtDb(rms)} dBFS · crest ${(db(peak) - db(rms)).toFixed(1)} dB`);
console.log(`  samples at full scale: ${atFull}   DC offset L ${(dcL / frames).toFixed(5)} R ${(dcR / frames).toFixed(5)}`);

/* ------------------------------------------------------- three-band split */
/** One-pole split into low (<200), mid (200-2k) and high (>2k) energy. */
function bands(from, to) {
  const a = Math.round(from * SR), b = Math.min(frames, Math.round(to * SR));
  let lp = 0, lp2 = 0, lo = 0, mid = 0, hi = 0;
  const kLow = 1 - Math.exp((-2 * Math.PI * 200) / SR);
  const kMid = 1 - Math.exp((-2 * Math.PI * 2000) / SR);
  for (let i = a; i < b; i++) {
    const x = (L[i] + R[i]) / 2;
    lp += (x - lp) * kLow;
    lp2 += (x - lp2) * kMid;
    lo += lp * lp;
    mid += (lp2 - lp) * (lp2 - lp);
    hi += (x - lp2) * (x - lp2);
  }
  const n = Math.max(1, b - a);
  return { lo: Math.sqrt(lo / n), mid: Math.sqrt(mid / n), hi: Math.sqrt(hi / n) };
}

/* --------------------------------------------------------- loudness profile */
console.log('\n  loudness profile (5 s windows)');
console.log('     time    RMS    peak   low    mid    high');
for (let t = 0; t < dur; t += 5) {
  const a = Math.round(t * SR), b = Math.min(frames, Math.round((t + 5) * SR));
  let s = 0, p = 0;
  for (let i = a; i < b; i++) {
    const v = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (v > p) p = v;
    s += (L[i] * L[i] + R[i] * R[i]) / 2;
  }
  const r = Math.sqrt(s / Math.max(1, b - a));
  const bd = bands(t, t + 5);
  const bar = '█'.repeat(Math.max(0, Math.round((db(r) + 60) / 2.2)));
  const mm = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  console.log(`  ${mm}  ${fmtDb(r)} ${fmtDb(p)} ${fmtDb(bd.lo)} ${fmtDb(bd.mid)} ${fmtDb(bd.hi)}  ${bar}`);
}

/* ------------------------------------------------------------- transients */
/* Anything that jumps more than 9 dB above the preceding 150 ms counts.     */
const hits = [];
{
  const win = Math.round(0.15 * SR), step = Math.round(0.01 * SR);
  let prev = 1e-9;
  for (let i = win; i < frames - step; i += step) {
    let p = 0;
    for (let k = i; k < i + step; k++) p = Math.max(p, Math.abs(L[k]), Math.abs(R[k]));
    if (p > prev * 4 && p > 0.055) hits.push({ t: i / SR, p });
    let s = 0;
    for (let k = i - win; k < i; k++) s += (L[k] * L[k] + R[k] * R[k]) / 2;
    prev = Math.max(1e-9, Math.sqrt(s / win));
  }
}
console.log(`\n  ${hits.length} transients detected`);
const clustered = [];
for (const h of hits) {
  const last = clustered[clustered.length - 1];
  if (last && h.t - last.end < 0.35) { last.end = h.t; last.n++; last.p = Math.max(last.p, h.p); }
  else clustered.push({ start: h.t, end: h.t, n: 1, p: h.p });
}
console.log('     start    end    count  peak');
for (const c of clustered) {
  console.log(`   ${c.start.toFixed(2).padStart(7)} ${c.end.toFixed(2).padStart(7)}  ${String(c.n).padStart(5)} ${fmtDb(c.p)}`);
}

/* ------------------------------------------------- audibility at key moments */
if (events.length) {
  console.log('\n  event audibility (peak in the 300 ms after, vs the 1 s before)');
  for (const t of events) {
    const a = Math.round(t * SR), b = Math.round((t + 0.3) * SR);
    let p = 0;
    for (let i = a; i < b && i < frames; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i]));
    const c = Math.max(0, Math.round((t - 1) * SR));
    let s = 0;
    for (let i = c; i < a; i++) s += (L[i] * L[i] + R[i] * R[i]) / 2;
    const floor = Math.sqrt(s / Math.max(1, a - c));
    const above = db(p) - db(floor);
    console.log(`   ${t.toFixed(2).padStart(7)} s  peak ${fmtDb(p)}  floor ${fmtDb(floor)}  ${above.toFixed(1).padStart(5)} dB above  ${above > 8 ? 'clear' : above > 4 ? 'audible' : 'BURIED'}`);
  }
}
