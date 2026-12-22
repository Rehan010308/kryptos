/** Renders a handful of named frames to the scratchpad for visual review. */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ffmpegPath from 'ffmpeg-static';

const here = dirname(fileURLToPath(import.meta.url));
const scene = resolve(here, 'recording', 'scene.html');
const out = process.argv[2] || resolve(here, '..', '.spot');
const times = (process.argv[3] || '4,11,18.05,21,34.4,45,52.8,60,66,78.05,86,87.05,100,106.7,116')
  .split(',').map(Number);

mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) { try { unlinkSync(resolve(out, f)); } catch { /* ignore */ } }

const browser = await chromium.launch({ args: ['--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(scene).href);
await page.evaluate(() => window.ready);

let i = 0;
for (const t of times) {
  const frame = Math.round(t * 30);
  await page.evaluate((n) => window.drawFrame(n), frame);
  await page.screenshot({ path: resolve(out, `${String(i).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 92 });
  console.log(`t=${t}s frame=${frame} -> ${String(i).padStart(2, '0')}.jpg`);
  i++;
}
await browser.close();

// contact sheet for a quick look at everything at once
const cols = 3;
execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-i', resolve(out, '%02d.jpg'),
  '-vf', `scale=640:360,tile=${cols}x${Math.ceil(times.length / cols)}`, '-frames:v', '1', '-q:v', '3',
  resolve(out, 'sheet.jpg')], { stdio: 'inherit' });
console.log('sheet:', resolve(out, 'sheet.jpg'));
