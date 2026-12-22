/**
 * Watches the finished MP4 the way a player would, but exhaustively: it pulls
 * stills at the moments that matter, extracts the audio back out, and reports
 * what is actually in the encoded file rather than what the renderer intended.
 *
 *   node tools/verify-recording.mjs [outDir]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const mp4 = resolve('public/media/curator-recording.mp4');
const outDir = resolve(process.argv[2] || '.verify');
if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const ff = (args) => execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', ...args], { encoding: 'utf8' });

/* --------------------------------------------------------------- container */
// ffmpeg exits non-zero when asked only to probe, so read stderr off the error
let probe = '';
try { execFileSync(ffmpegPath, ['-hide_banner', '-i', mp4], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
catch (e) { probe = String(e.stderr || ''); }
console.log('container:');
for (const line of probe.split('\n')) {
  if (/Duration|Stream #/.test(line)) console.log('  ' + line.trim());
}

/* -------------------------------------------------------------- key frames */
/* Every beat the puzzle or the edit depends on. */
const MARKS = [
  [1.0, 'black-with-rec'],
  [5.0, 'desktop-and-note'],
  [9.5, 'browser-open'],
  [15.0, 'site-case-file'],
  [18.05, 'flash-LANTERN'],
  [24.0, 'site-trail'],
  [27.05, 'flash-BRIDGE'],
  [32.0, 'speakers-page'],
  [36.0, 'card-03-open'],
  [41.5, 'card-01-open'],
  [47.0, 'card-04-open'],
  [52.5, 'card-02-open'],
  [56.0, 'ninth-slot'],
  [62.0, 'slip-I-typed'],
  [70.0, 'slip-I-deleted'],
  [75.0, 'folder-open'],
  [78.05, 'flash-SPARK'],
  [88.5, 'slip-II-visible'],
  [87.05, 'flash-ECHO'],
  [96.0, 'document-held'],
  [107.0, 'slip-III-terminal'],
  [111.0, 'terminal-signoff'],
  [115.5, 'phi-drawing'],
  [118.0, 'watch-it-again'],
  [119.8, 'faded-out'],
];
for (const [t, name] of MARKS) {
  const file = resolve(outDir, `${String(t).padStart(6, '0')}_${name}.jpg`);
  ff(['-y', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-q:v', '2', file]);
}
console.log(`\nwrote ${MARKS.length} stills to ${outDir}`);

/* ------------------------------------------------- the four flashes, framed */
/* Each flash is 12 frames. Pull the frame before, the first frame of it, and
   the frame after, so an off-by-one in the encode would show up immediately. */
for (const [t, word] of [[18, 'LANTERN'], [27, 'BRIDGE'], [78, 'SPARK'], [87, 'ECHO']]) {
  for (const [off, tag] of [[-1 / 30, 'before'], [1 / 30, 'in'], [13 / 30, 'after']]) {
    const at = (t + off).toFixed(4);
    ff(['-y', '-ss', at, '-i', mp4, '-frames:v', '1', '-q:v', '2', resolve(outDir, `flash_${word}_${tag}.jpg`)]);
  }
}
console.log('wrote flash boundary frames');

/* ------------------------------------------------------------- the audio */
const wav = resolve(outDir, 'extracted.wav');
ff(['-y', '-i', mp4, '-vn', '-acodec', 'pcm_s16le', '-ar', '48000', '-ac', '2', wav]);
console.log('\nextracted audio ->', wav);
execFileSync(process.execPath, [resolve('tools/inspect-audio.mjs'), wav, '--events=18,27,34.4,57,59.6,78,84,86,87,104.6,108.6,113.5'], { stdio: 'inherit' });
