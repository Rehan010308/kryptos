/**
 * THE COMPETITION BUILD, IN A BROWSER.
 *
 * These checks only mean anything against a build wired to a real Supabase
 * project, because the things they test — the clock, the hint panel, and the
 * once-a-second re-render that the clock causes — do not exist in the
 * no-backend build.
 *
 * That last one is why this file exists. A bug that made Stage 4's answer field
 * impossible to type into was invisible to the whole gameplay suite, because
 * the gameplay suite runs against a build with no clock, so nothing ever
 * re-rendered the page while a modal was open.
 *
 *   npm run test:competition -- --url=https://rehan010308.github.io/kryptos/
 *   npm run test:competition                  (local preview of a LIVE build)
 *
 * It registers a throwaway participant on every run and leaves a finished or
 * part-finished attempt behind, so point it at staging, or clear up afterwards
 * with `npm run clear:event`.
 */
import { describe, eq, it, match, ok } from './harness.mjs';

const ANSWERS = {
  bridge: 'IDEA18',
  message: 'FIND THE SPEAKER WHO NEVER SPOKE',
  circle: 'REDCIRCLE',
};
const PATH = ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'];

let route = (p) => p;
export const useRouter = (router) => { route = router.path; };
const go = (page, path) => page.goto(route(path), { waitUntil: 'domcontentloaded' });
const settle = (page, ms = 300) => page.waitForTimeout(ms);

/** A fresh participant, registered and started. */
async function begin(page) {
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  await go(page, '/join');
  await page.getByLabel('Email address').first().waitFor({ state: 'visible', timeout: 30000 });
  await page.getByLabel('Email address').first().fill(`spec-${stamp}@kryptos.test`);
  await page.getByLabel('Password').first().fill(`Spec!${stamp}`);
  await page.getByRole('button', { name: /Create account/i }).first().click();

  const name = page.getByLabel('Team name').first();
  await name.waitFor({ state: 'visible', timeout: 30000 });
  await name.fill(`Spec ${stamp.slice(-5)}`);
  await page.getByRole('button', { name: /Claim this name/i }).first().click();

  const beginBtn = page.getByRole('button', { name: /Begin the competition/i }).first();
  await beginBtn.waitFor({ state: 'visible', timeout: 30000 });
  await beginBtn.click();
  await page.waitForURL(/\/hunt(\?|#|$)|#\/hunt/, { timeout: 30000 });
  return { stamp, name: `Spec ${stamp.slice(-5)}` };
}

async function solveBridge(page) {
  await page.locator('#bridge').scrollIntoViewIfNeeded();
  await page.getByLabel('Your key', { exact: false }).first().fill(ANSWERS.bridge);
  await page.getByRole('button', { name: 'Unlock' }).first().click();
  await page.waitForURL(/note\/1/, { timeout: 30000 });
}

async function solveMessage(page) {
  await page.getByRole('link', { name: /Open the recording/i }).first().click();
  await page.waitForURL(/recording/, { timeout: 30000 });
  const lma = page.getByRole('button', { name: /I have watched it/i }).first();
  await lma.waitFor({ state: 'visible', timeout: 40000 }).catch(() => {});
  if (await lma.isVisible().catch(() => false)) await lma.click();
  await page.getByLabel('What those records were spelling out', { exact: false }).first().fill(ANSWERS.message);
  await page.getByRole('button', { name: 'Tell the Curator' }).first().click();
  await page.waitForURL(/note\/2/, { timeout: 30000 });
}

async function openArchive(page) {
  await page.getByRole('link', { name: /Unseal the speaker archive/i }).first().click();
  await page.waitForURL(/speakers/, { timeout: 30000 });
  await page.getByRole('img', { name: /cards opened in a row/i }).first().waitFor({ state: 'visible', timeout: 30000 });
  for (let i = 0; i < PATH.length; i++) {
    await page.locator(`[data-speaker-id="${PATH[i]}"]`).click();
    const close = page.getByRole('button', { name: 'Close', exact: true }).first();
    await close.waitFor({ state: 'visible', timeout: 20000 });
    await close.click();
    await page.waitForFunction(
      (n) => document.querySelector(`[aria-label^="${n} of "][aria-label*="cards opened in a row"]`) !== null,
      i + 1,
      { timeout: 15000 },
    );
    await settle(page, 250);
  }
}

/* ======================================================================== */

describe('The clock', () => {
  it('starts at the full hour and counts down on the server', async ({ newPage }) => {
    const { page } = await newPage();
    await begin(page);
    const clock = page.getByRole('timer').first();
    await clock.waitFor({ state: 'visible', timeout: 20000 });
    // The timer also carries a polite live region for screen readers ("60
    // minutes remaining."), so only the first line is the dial itself.
    const reading = async () => (await clock.innerText()).split('\n')[0].trim();
    const first = await reading();
    match(first, /^\d{2}:\d{2}:\d{2}$/, 'the header clock reads HH:MM:SS');
    ok(first.startsWith('00:59') || first.startsWith('01:00'), `it starts at the full hour (got ${first})`);

    await settle(page, 2500);
    const later = await reading();
    ok(later !== first, `it is counting down (${first} -> ${later})`);

    // A reload must not restart it: the deadline lives in the database.
    const before = (await reading()).split(':').reduce((a, v) => a * 60 + Number(v), 0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await clock.waitFor({ state: 'visible', timeout: 20000 });
    const after = (await reading()).split(':').reduce((a, v) => a * 60 + Number(v), 0);
    ok(after <= before, `the clock did not restart across a reload (${before}s -> ${after}s)`);
    ok(before - after < 30, 'and it did not jump');
    await page.context().close();
  });
});

describe('Typing is possible while the clock is running', () => {
  /**
   * THE REGRESSION THIS FILE WAS WRITTEN FOR.
   *
   * Modal's focus-trap effect listed `onClose` among its dependencies, and
   * every caller passes an inline arrow function. So each re-render re-ran the
   * effect: its teardown returned focus to whatever opened the modal, and its
   * body then focused the first control in the panel. The clock re-renders the
   * tree once a second, so focus was pulled off Stage 4's answer field once a
   * second and REDCIRCLE could not be typed at all.
   *
   * The gameplay suite cannot catch this: with no backend there is no clock,
   * so nothing re-renders the page while the modal is open.
   */
  it('lets the Stage 4 answer be typed, slowly, with the clock ticking', async ({ newPage }) => {
    const { page } = await newPage();
    await begin(page);
    await solveBridge(page);
    await solveMessage(page);
    await openArchive(page);

    await page.getByRole('button', { name: /Open the riddle/i }).first().click();
    const field = page.getByLabel('Name it', { exact: false }).first();
    await field.waitFor({ state: 'visible', timeout: 20000 });
    await field.click();

    // Deliberately slower than one character per second, so the answer spans
    // several clock ticks. This is the part that used to fail.
    for (const ch of ANSWERS.circle) {
      await page.keyboard.type(ch);
      await settle(page, 180);
    }

    eq(await field.inputValue(), ANSWERS.circle, 'every character typed survived the clock ticks');
    eq(
      await page.evaluate(() => document.activeElement?.getAttribute('name') ?? 'none'),
      'answer',
      'and focus never left the field',
    );

    await page.getByRole('button', { name: /Open the last door/i }).first().click();
    await page.waitForURL(/note\/3/, { timeout: 30000 });
    await page.context().close();
  });

  it('keeps focus in the field through a deliberate two-second pause', async ({ newPage }) => {
    const { page } = await newPage();
    await begin(page);
    await solveBridge(page);
    await solveMessage(page);
    await openArchive(page);
    await page.getByRole('button', { name: /Open the riddle/i }).first().click();

    const field = page.getByLabel('Name it', { exact: false }).first();
    await field.waitFor({ state: 'visible', timeout: 20000 });
    await field.click();
    await page.keyboard.type('RED');
    await settle(page, 2400);   // spans at least two ticks

    eq(
      await page.evaluate(() => document.activeElement?.getAttribute('name') ?? 'none'),
      'answer',
      'focus is still in the field after sitting idle',
    );
    await page.keyboard.type('CIRCLE');
    eq(await field.inputValue(), 'REDCIRCLE', 'and the rest of the answer still types in');
    await page.context().close();
  });
});

describe('Hints', () => {
  it('asks a person rather than revealing anything, and shows the allowance', async ({ newPage }) => {
    const { page } = await newPage();
    await begin(page);
    await solveBridge(page);

    await go(page, '/hunt/recording');
    const ask = page.getByRole('button', { name: /Request a hint/i }).first();
    await ask.waitFor({ state: 'visible', timeout: 30000 });
    match(await ask.innerText(), /3 left/, 'it says how many hints remain');

    await ask.click();
    const confirm = page.getByRole('button', { name: /Yes, request a hint/i }).first();
    await confirm.waitFor({ state: 'visible', timeout: 15000 });
    const panel = page.locator('section[aria-label="Hints"]').first();
    match(await panel.innerText(), /all five stages, not three per stage/i, 'the cost is spelled out before spending one');

    await confirm.click();
    await page.getByText(/Pending with the organisers/i).first().waitFor({ state: 'visible', timeout: 30000 });
    const after = await panel.innerText();
    ok(!/Request a hint/i.test(after), 'a second request cannot be made while one is pending');
    await page.context().close();
  });
});
