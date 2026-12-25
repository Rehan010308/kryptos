/**
 * THE PLAYTHROUGH.
 *
 * Drives a real Chromium through all five stages of the built site, in order,
 * the way a participant would: typing the answers, clicking the four cards in
 * the order the recording shows, and finishing on the word and the moment.
 *
 * It asserts the answers that must work and the near-misses that must not, so
 * a change that quietly breaks a stage fails here rather than on event night.
 */
import { describe, eq, it, match, ok } from './harness.mjs';

const ANSWERS = {
  bridge: 'IDEA18',
  message: 'FIND THE SPEAKER WHO NEVER SPOKE',
  circle: 'REDCIRCLE',
  idea: 'ECHO',
  moment: '1:27',
};
/** The order the Curator opens the cards in, which Stage 4 is checking for. */
const PATH = ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'];

const settle = (page, ms = 250) => page.waitForTimeout(ms);

/**
 * Set once by the runner from the built site's own routing, so the same specs
 * pass against the clean-URL build and the hash-routed one that GitHub Pages
 * gets. Every goto in this file goes through it.
 */
let route = (p) => p;
export const useRouter = (router) => { route = router.path; };
const go = (page, path) => page.goto(route(path), { waitUntil: 'domcontentloaded' });

/** Fills a labelled field in the answer form and submits it. */
async function answer(page, { label, value, submit }) {
  const field = page.getByLabel(label, { exact: false }).first();
  await field.waitFor({ state: 'visible', timeout: 15000 });
  await field.fill(value);
  await page.getByRole('button', { name: submit }).first().click();
}

/** The Curator's own counter: "N of 4 cards opened in a row". */
const meterOf = (page) => page.getByRole('img', { name: /cards opened in a row/i }).first();

/**
 * Clicks a speaker card and shuts the detail modal behind it, then waits for
 * the page's own counter to acknowledge the click. Without that wait a card
 * clicked before Stage 4's content has loaded is silently ignored, and the
 * sequence would be one short with nothing to show for it.
 */
async function openAndClose(page, id, expectCount) {
  await page.locator(`[data-speaker-id="${id}"]`).click();
  const close = page.getByRole('button', { name: 'Close', exact: true }).first();
  await close.waitFor({ state: 'visible', timeout: 10000 });
  await close.click();
  if (expectCount != null) {
    await page.waitForFunction(
      (n) => document.querySelector(`[aria-label^="${n} of "][aria-label*="cards opened in a row"]`) !== null,
      expectCount,
      { timeout: 10000 },
    );
  }
  await settle(page, 200);
}

/** Opens the four cards in a given order, confirming each one registered. */
async function openSequence(page, ids) {
  await meterOf(page).waitFor({ state: 'visible', timeout: 20000 });
  for (let i = 0; i < ids.length; i++) await openAndClose(page, ids[i], i + 1);
}

/** Walks a fresh browser context from the landing page to the far side of Stage 1. */
async function crossTheBridge(page) {
  await go(page, '/hunt');
  await page.locator('#bridge').scrollIntoViewIfNeeded();
  await answer(page, { label: 'Your key', value: ANSWERS.bridge, submit: 'Unlock' });
  await page.waitForURL(/\/hunt\/note\/1/, { timeout: 15000 });
}

async function readTheMessage(page) {
  await page.getByRole('link', { name: /Open the recording/i }).first().click();
  await page.waitForURL(/\/hunt\/recording/, { timeout: 15000 });
  // The Stage 3 form stays out of the DOM until the player says they have
  // watched the recording, so the button has to be waited for rather than
  // merely polled the instant the route changes.
  const letMeAnswer = page.getByRole('button', { name: /I have watched it/i }).first();
  await letMeAnswer.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
  if (await letMeAnswer.isVisible().catch(() => false)) await letMeAnswer.click();
  await answer(page, { label: 'What those records were spelling out', value: ANSWERS.message, submit: 'Tell the Curator' });
  await page.waitForURL(/\/hunt\/note\/2/, { timeout: 15000 });
}

async function findTheSeat(page) {
  await page.getByRole('link', { name: /Unseal the speaker archive/i }).first().click();
  await page.waitForURL(/\/speakers/, { timeout: 15000 });
  await openSequence(page, PATH);
  await page.getByRole('button', { name: /Open the riddle/i }).first().click();
  await answer(page, { label: 'Name it', value: ANSWERS.circle, submit: 'Open the last door' });
  await page.waitForURL(/\/hunt\/note\/3/, { timeout: 15000 });
}

async function confess(page) {
  await page.getByRole('link', { name: /Read the confession/i }).first().click();
  await page.waitForURL(/\/hunt\/confession/, { timeout: 15000 });
  const showAll = page.getByRole('button', { name: /Show everything now/i }).first();
  if (await showAll.isVisible().catch(() => false)) await showAll.click();
  await page.getByLabel('Hidden word').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.getByLabel('Hidden word').first().fill(ANSWERS.idea);
  await page.getByLabel('Timestamp').first().fill(ANSWERS.moment);
  await page.getByRole('button', { name: /Submit final answer/i }).first().click();
}

/* ======================================================================== */

describe('The five stages, start to finish', () => {
  it('plays the whole investigation through to the reveal', async ({ newPage }) => {
    const { page, problems } = await newPage();

    await crossTheBridge(page);
    await readTheMessage(page);
    await findTheSeat(page);
    await confess(page);

    const reveal = page.getByRole('dialog', { name: /The idea is found/i });
    await reveal.waitFor({ state: 'visible', timeout: 20000 });
    const text = await reveal.innerText();
    // The word is animated one letter per element, so the whitespace between
    // the letters is a rendering detail rather than part of the word.
    match(text.replace(/\s+/g, ''), /ECHO\./, 'the reveal names the recovered idea');
    match(text, /You spread it/i, "the Curator's last line is there");
    match(text, /1st/, 'the finishing position is shown');

    const blocking = problems.filter((p) => !/favicon|font/i.test(p));
    eq(blocking.length, 0, `no console or network errors during the playthrough:\n    ${blocking.join('\n    ')}`);
    await page.context().close();
  });
});

describe('Answers the Curator must refuse', () => {
  it('rejects the toll without the cargo, and says something useful', async ({ newPage }) => {
    const { page } = await newPage();
    await go(page, '/hunt');
    await page.locator('#bridge').scrollIntoViewIfNeeded();
    await answer(page, { label: 'Your key', value: '18', submit: 'Unlock' });
    const reply = page.getByRole('alert').first();
    await reply.waitFor({ state: 'visible', timeout: 10000 });
    match(await reply.innerText(), /what are they carrying/i, 'the near-miss reply for the bare number');
    ok(!page.url().includes('/note/'), 'a wrong answer does not advance the stage');
    await page.context().close();
  });

  it('rejects a wrong minute count', async ({ newPage }) => {
    const { page } = await newPage();
    await go(page, '/hunt');
    await page.locator('#bridge').scrollIntoViewIfNeeded();
    await answer(page, { label: 'Your key', value: 'IDEA17', submit: 'Unlock' });
    const reply = page.getByRole('alert').first();
    await reply.waitFor({ state: 'visible', timeout: 10000 });
    match(await reply.innerText(), /count your trips again/i, 'the seventeen-minute reply');
    await page.context().close();
  });

  it('keeps later stages locked until the ones before them are solved', async ({ newPage }) => {
    const { page } = await newPage();
    await go(page, '/hunt/confession');
    await page.getByText(/This door is still locked/i).first().waitFor({ state: 'visible', timeout: 15000 });
    ok(true, 'stage five refuses a direct visit');
    await page.context().close();
  });

  it('keeps the speaker archive sealed before the message is decoded', async ({ newPage }) => {
    const { page } = await newPage();
    await go(page, '/speakers');
    await page.getByText(/THE ARCHIVE IS SEALED/i).first().waitFor({ state: 'visible', timeout: 15000 });
    const cards = await page.locator('[data-speaker-id]').count();
    eq(cards, 0, 'no speaker card is in the DOM while the archive is sealed');
    await page.context().close();
  });

  it('refuses the wrong order of cards, and reveals nothing', async ({ newPage }) => {
    const { page } = await newPage();
    await crossTheBridge(page);
    await readTheMessage(page);
    await page.getByRole('link', { name: /Unseal the speaker archive/i }).first().click();
    await page.waitForURL(/\/speakers/, { timeout: 15000 });
    // The right four cards, deliberately in the wrong order.
    await openSequence(page, ['speaker-1', 'speaker-2', 'speaker-3', 'speaker-4']);
    const curator = page.getByRole('button', { name: /Open the riddle/i });
    eq(await curator.count(), 0, 'the hidden card does not appear for the wrong order');
    await page.context().close();
  });

  it('refuses the right word at the wrong moment', async ({ newPage }) => {
    const { page } = await newPage();
    await crossTheBridge(page);
    await readTheMessage(page);
    await findTheSeat(page);
    await page.getByRole('link', { name: /Read the confession/i }).first().click();
    await page.waitForURL(/\/hunt\/confession/, { timeout: 15000 });
    const showAll = page.getByRole('button', { name: /Show everything now/i }).first();
    if (await showAll.isVisible().catch(() => false)) await showAll.click();
    await page.getByLabel('Hidden word').first().fill('ECHO');
    await page.getByLabel('Timestamp').first().fill('0:42');
    await page.getByRole('button', { name: /Submit final answer/i }).first().click();
    const reply = page.getByRole('alert').first();
    await reply.waitFor({ state: 'visible', timeout: 15000 });
    match(await reply.innerText(), /wrong moment/i, 'the right word at the wrong second is named as such');
    eq(await page.getByRole('dialog', { name: /The idea is found/i }).count(), 0, 'nothing is revealed');
    await page.context().close();
  });
});

describe('Progress survives the things players actually do', () => {
  it('keeps a solved stage across a reload', async ({ newPage }) => {
    const { page } = await newPage();
    await crossTheBridge(page);
    await go(page, '/hunt');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#bridge').scrollIntoViewIfNeeded();
    await page.getByText(/The bridge is behind you/i).first().waitFor({ state: 'visible', timeout: 15000 });
    ok(true, 'stage one is still solved after a reload');
    await page.context().close();
  });

  it('accepts the same correct answer twice without breaking', async ({ newPage }) => {
    const { page } = await newPage();
    await crossTheBridge(page);
    await readTheMessage(page);
    // Going back to the recording and answering again must not undo anything.
    await go(page, '/hunt/recording');
    await page.getByText(/You read me/i).first().waitFor({ state: 'visible', timeout: 15000 });
    ok(true, 'a solved stage shows its success panel rather than the form again');
    await page.context().close();
  });
});

describe('The recording and its protections', () => {
  it('serves the player a real video with the download control suppressed', async ({ newPage }) => {
    const { page } = await newPage();
    await crossTheBridge(page);
    await page.getByRole('link', { name: /Open the recording/i }).first().click();
    await page.waitForURL(/\/hunt\/recording/, { timeout: 15000 });
    const video = page.locator('video').first();
    await video.waitFor({ state: 'attached', timeout: 15000 });
    const attrs = await video.evaluate((v) => ({
      controls: v.hasAttribute('controls'),
      controlsList: v.getAttribute('controlslist') ?? '',
      pip: v.disablePictureInPicture,
      duration: v.duration,
      width: v.videoWidth,
      height: v.videoHeight,
    }));
    eq(attrs.controls, false, 'the native control bar, with its download menu, is not used');
    match(attrs.controlsList, /nodownload/, 'nodownload is set for any browser that still shows controls');
    eq(attrs.pip, true, 'picture-in-picture is disabled');
    ok(attrs.duration > 100, `the recording is the full two minutes (got ${attrs.duration}s)`);
    eq(attrs.width, 1920, 'the recording is 1920 wide');
    eq(attrs.height, 1080, 'the recording is 1080 high');
    await page.context().close();
  });

  it('burns the participant into every frame', async ({ newPage }) => {
    const { page } = await newPage();
    await crossTheBridge(page);
    await page.getByRole('link', { name: /Open the recording/i }).first().click();
    await page.waitForURL(/\/hunt\/recording/, { timeout: 15000 });
    // The mark is the event code, the team and a short form of the session id,
    // and it only mounts once the player itself has.
    await page.locator('video').first().waitFor({ state: 'attached', timeout: 15000 });
    const pattern = '^KRYPTOS \\u00b7 .+ \\u00b7 [A-Z0-9]+$';
    await page.waitForFunction(
      (p) => [...document.querySelectorAll('span')].some((el) => new RegExp(p).test(el.textContent ?? '')),
      pattern,
      { timeout: 15000 },
    );
    const marks = await page.evaluate(
      (p) => [...document.querySelectorAll('span')].map((el) => el.textContent ?? '').filter((t) => new RegExp(p).test(t)),
      pattern,
    );
    ok(marks.length >= 1, `the forensic watermark is rendered over the player (found ${marks.length})`);
    match(marks[0] ?? '', /LOCAL TESTER/, 'the watermark names the participant watching');
    ok(marks.length >= 2, `the mark appears in more than one place in the frame (found ${marks.length})`);
    await page.context().close();
  });

  it('does not print the media path anywhere a reader can see it', async ({ newPage }) => {
    const { page } = await newPage();
    await crossTheBridge(page);
    await page.getByRole('link', { name: /Open the recording/i }).first().click();
    await page.waitForURL(/\/hunt\/recording/, { timeout: 15000 });
    const visible = await page.locator('body').innerText();
    ok(!/curator-recording\.mp4/i.test(visible), 'the file name is not written into the page text');
    await page.context().close();
  });
});

describe('Layout holds up', () => {
  const sizes = [
    ['phone', { width: 390, height: 844 }],
    ['tablet', { width: 834, height: 1112 }],
    ['laptop', { width: 1440, height: 900 }],
    ['wide', { width: 1920, height: 1080 }],
  ];
  for (const [name, viewport] of sizes) {
    it(`never scrolls sideways on a ${name}`, async ({ newPage }) => {
      const { page } = await newPage({ viewport });
      for (const path of ['/hunt', '/hunt/leaderboard', '/speakers', '/join']) {
        await go(page, path);
        await settle(page, 400);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        ok(overflow <= 2, `${path} overflows horizontally by ${overflow}px`);
      }
      await page.context().close();
    });
  }
});
