/**
 * Proves, from the encoded MP4 rather than from the renderer, that each hidden
 * word occupies exactly the frames it is supposed to and no others.
 *
 * Frames are decoded in one contiguous run per flash and indexed by position:
 * seeking to each frame individually is not reliable to a single frame, and an
 * off-by-one here would move the answer by a thirtieth of a second.
 *
 * A flash is detected by how much of the middle band is near-white. The word is
 * set at 170px, so it covers hundreds of cells at the sampling scale; ordinary
 * interface text averages away to almost nothing.
 *
 *   node tools/check-flashes.mjs
 */
import { execFileSync } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';

const mp4 = 'public/media/curator-recording.mp4';
const FPS = 30;
const LEN = 12;                     // 0.4 s, identical for every flash
const CW = 180, CH = 46;            // sampling grid over the crop
const THRESHOLD = 80;               // bright cells that mean "a word is here"

const FLASHES = [
  [18, 'LANTERN'],
  [27, 'BRIDGE'],
  [78, 'SPARK'],
  [87, 'ECHO'],
];

/** Bright-cell count for `count` consecutive frames starting at `startFrame`. */
function scan(startFrame, count) {
  const out = execFileSync(ffmpegPath, [
    '-hide_banner', '-loglevel', 'error',
    '-ss', (startFrame / FPS).toFixed(6),
    '-i', mp4,
    '-frames:v', String(count),
    '-vf', `crop=900:230:510:425,format=gray,scale=${CW}:${CH}:flags=area`,
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-',
  ], { maxBuffer: 1 << 24 });
  const per = CW * CH;
  const res = [];
  for (let f = 0; f < count; f++) {
    let bright = 0;
    for (let i = f * per; i < (f + 1) * per; i++) if (out[i] > 190) bright++;
    res.push(bright);
  }
  return res;
}

let allOk = true;
const areas = [];
for (const [sec, word] of FLASHES) {
  const expectFirst = sec * FPS;
  const from = expectFirst - 4;
  const vals = scan(from, LEN + 9);
  const on = vals.map((v, i) => (v > THRESHOLD ? from + i : -1)).filter((v) => v >= 0);
  const first = on[0], last = on[on.length - 1];
  const ok = on.length === LEN && first === expectFirst && last === expectFirst + LEN - 1;
  if (!ok) allOk = false;
  areas.push(Math.max(...vals));
  const mm = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}.000`;
  console.log(
    `${word.padEnd(8)} ${mm}  frames ${first}..${last} (${on.length})  ` +
    `expected ${expectFirst}..${expectFirst + LEN - 1}  ${ok ? 'OK' : 'MISPLACED'}`,
  );
}

/* All four are drawn by the same code, so they can only differ by word length. */
const spread = Math.max(...areas) - Math.min(...areas);
console.log(`\nwhite area per flash: ${areas.join(', ')} cells (spread ${spread} — length alone)`);

console.log(allOk ? '\nall four flashes land on the right frames' : '\nFLASH CHECK FAILED');
process.exit(allOk ? 0 : 1);
