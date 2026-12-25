/**
 * The test runner.
 *
 *   npm run test:e2e                       against the local dist/ build
 *   npm run test:e2e -- --headed           the same, with a visible browser
 *   npm run test:e2e -- --url=https://...  against a deployed site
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
  // Only meaningful against a build wired to a real Supabase project, so it is
  // opt-in: npm run test:competition, or --spec=competition.
  { name: 'competition', file: './competition.spec.mjs', optIn: true },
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
  if (only ? spec.name !== only : spec.optIn) continue;
  loaded.push(await import(spec.file));
}

// --url= points the specs at an already-running site, including the deployed
// one, so the same suite can verify production rather than only a local build.
const against = args.find((x) => x.startsWith('--url='))?.slice('--url='.length);
let site;
if (against) {
  console.log(`\n  Testing the site already running at ${against}`);
  site = { url: against.replace(/\/$/, ''), stop: async () => {}, log: () => '' };
} else {
  console.log('\n  Starting the preview server...');
  site = await serve();
  console.log(`  Serving ${site.url}`);
}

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
