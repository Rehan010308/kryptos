/**
 * Renders a handful of named frames from the recording scene so a change can be
 * eyeballed without sitting through a 3600-frame render.
 *
 *   node tools/preview-frames.mjs <outDir> <frame> [frame...]
 */
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const outDir = resolve(process.argv[2] || '.preview');
const frames = process.argv.slice(3).map(Number).filter((n) => Number.isFinite(n));
if (!frames.length) { console.error('give me some frame numbers'); process.exit(1); }
mkdirSync(outDir, { recursive: true });

const scene = resolve('tools/recording/scene.html');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') console.log('page error:', m.text()); });
page.on('pageerror', (e) => console.log('page exception:', e.message));
await page.goto(pathToFileURL(scene).href);
await page.waitForFunction('window.ready !== undefined');
await page.evaluate(() => window.ready);

for (const f of frames) {
  await page.evaluate((n) => window.drawFrame(n), f);
  const secs = (f / 30).toFixed(2);
  const path = resolve(outDir, `f${String(f).padStart(5, '0')}_${secs}s.png`);
  await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
  console.log('wrote', path);
}
await browser.close();
