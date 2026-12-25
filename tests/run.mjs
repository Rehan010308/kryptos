/**
 * The test runner.
 *
 *   npm run test:e2e          the five-stage playthrough against the built site
 *   npm run test:e2e -- --headed    the same, with a visible browser
 *
 * It builds nothing: run `npm run build` first, or pass --build.
 */
import { spawnSync } from 'node:child_process';
import { browser, detectRouter, run, serve } from './harness.mjs';

const args = process.argv.slice(2);
const headed = args.includes('--headed');
const wantBuild = args.includes('--build');
const only = args.find((a) => a.startsWith('--spec='))?.slice('--spec='.length);

const SPECS = [
  { name: 'gameplay', file: './gameplay.spec.mjs' },
];

if (wantBuild) {
  console.log('\n  Building the site...');
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const loaded = [];
for (const spec of SPECS) {
  if (only && spec.name !== only) continue;
  loaded.push(await import(spec.file));
}

console.log('\n  Starting the preview server...');
const site = await serve();
console.log(`  Serving ${site.url}`);

const b = await browser({ headless: !headed });

const router = await detectRouter(b, site.url);
console.log(`  Router: ${router.hash ? 'hash (/#/hunt)' : 'browser (/hunt)'}`);
// The specs navigate through whichever routing the build actually uses.
for (const mod of loaded) mod.useRouter?.(router);

const context = {
  base: site.url,
  router,
  // Turns a route into the URL this build actually uses for it.
  url: router.path,
  newPage: (opts = {}) => b.page({ baseURL: site.url, ...opts }),
};

let result;
try {
  result = await run(context);
} finally {
  await b.close();
  await site.stop();
}

process.exit(result.failures.length ? 1 : 0);
