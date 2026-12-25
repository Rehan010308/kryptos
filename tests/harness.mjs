/**
 * A very small test harness: assertions, a grouped runner, and a Vite preview
 * server the specs drive a real Chromium against.
 *
 * Deliberately not a framework. The project already carries Playwright for
 * rendering the Stage 2 recording, so the specs reuse it rather than adding a
 * second test runner to install in CI.
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

/* -------------------------------------------------------------- asserts */

export class Failure extends Error {}

export function ok(cond, message) {
  if (!cond) throw new Failure(message);
}

export function eq(actual, expected, message) {
  if (actual !== expected) {
    throw new Failure(`${message}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`);
  }
}

export function match(text, re, message) {
  if (!re.test(text)) {
    throw new Failure(`${message}\n    expected to match: ${re}\n    actual: ${JSON.stringify(String(text).slice(0, 400))}`);
  }
}

/* --------------------------------------------------------------- runner */

const groups = [];
let current = null;

export function describe(name, fn) {
  current = { name, tests: [] };
  groups.push(current);
  fn();
  current = null;
}

export function it(name, fn) {
  if (!current) throw new Error('it() outside describe()');
  current.tests.push({ name, fn });
}

export async function run(context) {
  let passed = 0;
  const failures = [];
  const started = Date.now();

  for (const group of groups) {
    console.log(`\n  ${group.name}`);
    for (const t of group.tests) {
      const at = Date.now();
      try {
        await t.fn(context);
        passed++;
        console.log(`    \u2713 ${t.name} ${dim(`(${Date.now() - at}ms)`)}`);
      } catch (e) {
        failures.push({ group: group.name, test: t.name, error: e });
        console.log(`    \u2717 ${t.name}`);
        console.log(`        ${String(e.message).split('\n').join('\n        ')}`);
      }
    }
  }

  const total = passed + failures.length;
  console.log(`\n  ${failures.length ? '\u2717' : '\u2713'} ${passed}/${total} passed in ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
  if (failures.length) {
    console.log('  Failures:');
    for (const f of failures) console.log(`    ${f.group} \u2192 ${f.test}`);
    console.log('');
  }
  return { passed, total, failures };
}

const dim = (s) => `\u001b[2m${s}\u001b[0m`;

/* ------------------------------------------------------------- the site */

/**
 * Starts `vite preview` against the current dist/ and waits for it to answer.
 * Returns { url, stop }.
 */
export async function serve({ port = 4317, env = {} } = {}) {
  const child = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    // --bypass-lock: a previous run's server may still be shutting down, and
    // the lock check would otherwise refuse to start this one.
    ['vite', 'preview', '--port', String(port), '--strictPort', '--bypass-lock'],
    { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' },
  );

  let out = '';
  child.stdout.on('data', (d) => { out += d.toString(); });
  child.stderr.on('data', (d) => { out += d.toString(); });

  const base = `http://localhost:${port}`;
  const deadline = Date.now() + 40000;
  for (;;) {
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`preview server did not start within 40s:\n${out}`);
    }
    try {
      const res = await fetch(base + '/', { signal: AbortSignal.timeout(2000) });
      if (res.ok) break;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 400));
  }

  return {
    url: base,
    log: () => out,
    // On Windows, npx spawns cmd which spawns node, so killing the direct
    // child leaves vite holding the port. taskkill /T takes the whole tree.
    stop: () => new Promise((resolve) => {
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve(); } };
      child.once('exit', done);
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
          .once('exit', () => setTimeout(done, 500));
      } else {
        child.kill();
      }
      setTimeout(done, 6000);
    }),
  };
}

/**
 * Which router the built site uses. The deployed GitHub Pages build uses hash
 * routes, a host with rewrites uses clean ones, and the specs must pass against
 * whichever was built — so it is detected from the app's own first redirect
 * rather than assumed.
 */
export async function detectRouter(b, baseURL) {
  const base = baseURL.replace(/\/$/, '');
  const { page, ctx } = await b.page();
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => location.hash !== '' || /\/hunt/.test(location.pathname),
    null,
    { timeout: 20000 },
  ).catch(() => {});
  const hash = page.url().includes('/#/');
  await ctx.close();
  // Absolute URLs, not Playwright's baseURL resolution: a site served from a
  // sub-folder (username.github.io/kryptos/) would otherwise have "/#/hunt"
  // resolve above its own base and land on the host's 404 page.
  return { hash, base, path: (p) => `${base}${hash ? '/#' : ''}${p}` };
}

/** A browser with console and page errors collected per page. */
export async function browser({ headless = true } = {}) {
  const b = await chromium.launch({ headless });
  return {
    raw: b,
    async page({ viewport = { width: 1440, height: 900 }, baseURL } = {}) {
      const ctx = await b.newContext({ viewport, baseURL, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      const problems = [];
      page.on('console', (m) => {
        if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
      });
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('requestfailed', (r) => {
        // Aborted media range requests are normal when a <video> is seeked.
        if (r.failure()?.errorText === 'net::ERR_ABORTED') return;
        problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`);
      });
      return { page, ctx, problems };
    },
    close: () => b.close(),
  };
}
