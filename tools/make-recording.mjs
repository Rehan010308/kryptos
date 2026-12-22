/**
 * Renders THE CURATOR'S RECORDING to a real MP4.
 *
 *   node tools/make-recording.mjs [--frames N] [--start N] [--skip-render]
 *
 * 1. Opens tools/recording/scene.html in headless Chromium at 1920x1080.
 * 2. Calls window.drawFrame(i) for every one of the 3600 frames and saves a
 *    screenshot, so frame timing is exact rather than wall-clock dependent.
 * 3. Synthesises the audio bed (tools/make-audio.mjs).
 * 4. Encodes both with ffmpeg to H.264 / AAC, 1920x1080, 30 fps, faststart.
 *
 * Output: public/media/curator-recording.mp4 (+ .poster.jpg)
 */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ffmpegPath from 'ffmpeg-static';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const scene = resolve(here, 'recording', 'scene.html');
const outDir = resolve(root, 'public', 'media');
const work = process.env.RECORDING_WORK || resolve(root, '.recording-frames');

const args = process.argv.slice(2);
const argInt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? parseInt(args[i + 1], 10) : dflt;
};
const skipRender = args.includes('--skip-render');

const FPS = 30;
const total = argInt('--frames', 3600);
const start = argInt('--start', 0);

mkdirSync(outDir, { recursive: true });

if (!skipRender) {
  if (start === 0 && existsSync(work)) rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });

  const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--disable-lcd-text'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') console.log('page error:', m.text()); });
  await page.goto(pathToFileURL(scene).href);
  await page.waitForFunction('window.ready !== undefined');
  await page.evaluate(() => window.ready);

  const t0 = Date.now();
  for (let i = start; i < total; i++) {
    await page.evaluate((n) => window.drawFrame(n), i);
    await page.screenshot({
      path: resolve(work, `${String(i).padStart(5, '0')}.jpg`),
      type: 'jpeg',
      quality: 96,
      animations: 'disabled',
      caret: 'hide',
    });
    if (i % 150 === 0 || i === total - 1) {
      const done = i - start + 1;
      const rate = done / ((Date.now() - t0) / 1000);
      const left = (total - 1 - i) / rate;
      console.log(`frame ${i}/${total - 1}  ${rate.toFixed(1)} fps  ~${Math.round(left)}s left`);
    }
  }
  await browser.close();
}

const frames = readdirSync(work).filter((f) => f.endsWith('.jpg'));
if (frames.length < total) throw new Error(`expected ${total} frames, found ${frames.length}`);
console.log(`rendered ${frames.length} frames`);

/* ----------------------------------------------------------------- audio */
const wav = resolve(work, 'bed.wav');
execFileSync(process.execPath, [resolve(here, 'make-audio.mjs'), wav], { stdio: 'inherit' });

/* ----------------------------------------------------------------- encode */
const mp4 = resolve(outDir, 'curator-recording.mp4');
console.log('encoding…');
execFileSync(ffmpegPath, [
  '-hide_banner', '-loglevel', 'error', '-y',
  '-framerate', String(FPS),
  '-i', resolve(work, '%05d.jpg'),
  '-i', wav,
  '-map', '0:v:0', '-map', '1:a:0',
  '-c:v', 'libx264',
  '-preset', 'slow',
  '-crf', '19',
  '-pix_fmt', 'yuv420p',
  '-profile:v', 'high',
  '-level', '4.1',
  '-g', String(FPS),            // a keyframe every second: accurate seeking
  '-keyint_min', String(FPS),
  '-sc_threshold', '0',
  '-x264-params', 'scenecut=0:open_gop=0',
  '-r', String(FPS),
  '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
  '-af', 'alimiter=limit=0.92',
  '-movflags', '+faststart',
  '-shortest',
  mp4,
], { stdio: 'inherit' });

/* ----------------------------------------------------------------- poster */
execFileSync(ffmpegPath, [
  '-hide_banner', '-loglevel', 'error', '-y',
  '-i', mp4, '-ss', '4.2', '-frames:v', '1', '-q:v', '3',
  resolve(outDir, 'curator-recording-poster.jpg'),
], { stdio: 'inherit' });

const size = statSync(mp4).size;
console.log(`\nwrote ${mp4}  ${(size / 1024 / 1024).toFixed(1)} MB`);
