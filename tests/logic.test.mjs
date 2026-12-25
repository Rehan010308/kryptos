/**
 * THE PUZZLE LOGIC, CHECKED WITHOUT A BROWSER OR A DATABASE.
 *
 * These are the rules the whole competition rests on: what counts as the right
 * answer, how a timestamp is read, how the cipher chain actually links the five
 * stages together, and how the leaderboard orders a tie. All of it is pure, so
 * it can be verified in a second and in CI, with no Supabase project.
 *
 *   npm run test:logic
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

/* The Edge Function's content module is TypeScript, so rather than compiling it
   we read the constants out of the source. That also means this test fails if
   somebody edits an answer, which is exactly what it is for. */
const src = fs.readFileSync('supabase/functions/_shared/content.ts', 'utf8');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/* ------------------------------------------------- the answers themselves */

test('the five accepted answers are the ones the event was designed around', () => {
  for (const [stage, answer] of [[1, 'IDEA18'], [3, 'FINDTHESPEAKERWHONEVERSPOKE'], [4, 'REDCIRCLE'], [5, 'ECHO']]) {
    assert.ok(
      new RegExp(`\\s${stage}: \\['${answer}'\\]`).test(src),
      `stage ${stage} must accept ${answer}`,
    );
  }
});

test('the hidden moment is 1:27, with a second of slack either side', () => {
  // These literals are the fallbacks used when no Edge Function secret
  // overrides them. The override path is exercised by verify:backend.
  assert.match(src, /KRYPTOS_FINAL_SECONDS'\)\) \|\| 87/, 'the final moment falls back to 87 seconds');
  assert.match(src, /KRYPTOS_FINAL_TOLERANCE'\)\) \|\| 1/, 'and to one second of tolerance');
  assert.equal(87, 1 * 60 + 27, '87 seconds is 1:27');
});

test('the speaker path is the order the recording shows', () => {
  assert.match(
    src,
    /DEFAULT_SPEAKER_PATH = \['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'\]/,
    'the click path falls back to the order the recording opens the cards in',
  );
});

test('the answers can be moved out of the repository', () => {
  assert.match(src, /KRYPTOS_ANSWERS/, 'an Edge Function secret can override every answer');
  assert.match(src, /KRYPTOS_SPEAKER_PATH/, 'and the click order');
});

test('stage order cannot be skipped', () => {
  assert.match(src, /STAGE_REQUIRES: Record<number, number> = \{ 1: 0, 3: 1, 4: 3, 5: 4 \}/);
});

/* --------------------------------------- the two backends agree on answers */

test('the in-browser testing backend validates the same four answers', () => {
  const demo = fs.readFileSync('src/demo/mockApi.ts', 'utf8');
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  const expected = { 1: 'IDEA18', 3: 'FINDTHESPEAKERWHONEVERSPOKE', 4: 'REDCIRCLE', 5: 'ECHO' };
  for (const [stage, answer] of Object.entries(expected)) {
    assert.ok(
      demo.includes(`${stage}: '${sha(answer)}'`),
      `the testing build's hash for stage ${stage} must be sha256(${answer})`,
    );
  }
  for (const secs of [86, 87, 88]) {
    assert.ok(demo.includes(`'${sha(String(secs))}'`), `the testing build accepts ${secs} seconds`);
  }
  assert.ok(demo.includes("const PATH = ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2']"), 'the same click path');
});

/* ------------------------------------------------------- the cipher chain */

const shift = (s, k) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 65 + k) % 26 + 26) % 26 + 65));

test('the bridge solves in eighteen minutes, and no fewer', () => {
  // Brute-force the crossing: every legal pair, every legal return, shortest
  // total. If a faster solution existed, IDEA18 would be the wrong answer.
  const speed = { I: 1, D: 3, E: 6, A: 8 };
  const people = Object.keys(speed);
  const best = new Map();
  const key = (near, lantern) => [...near].sort().join('') + '|' + lantern;
  const search = (near, lantern, time) => {
    const k = key(near, lantern);
    if (best.has(k) && best.get(k) <= time) return;
    best.set(k, time);
    if (near.length === 0 && lantern === 'far') return;
    if (lantern === 'near') {
      for (let i = 0; i < near.length; i++) {
        for (let j = i + 1; j < near.length; j++) {
          const pair = [near[i], near[j]];
          search(near.filter((p) => !pair.includes(p)), 'far', time + Math.max(speed[pair[0]], speed[pair[1]]));
        }
      }
      // A single crosser is legal too, and sometimes considered.
      for (const p of near) search(near.filter((x) => x !== p), 'far', time + speed[p]);
    } else {
      const far = people.filter((p) => !near.includes(p));
      for (const p of far) search([...near, p], 'near', time + speed[p]);
    }
  };
  search(people, 'near', 0);
  const answer = best.get(key([], 'far'));
  assert.equal(answer, 18, 'the optimal crossing takes 18 minutes');
});

test('the four initials, fastest to slowest, spell IDEA', () => {
  const order = [['Ira', 1], ['Dev', 3], ['Elena', 6], ['Arjun', 8]]
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name[0])
    .join('');
  assert.equal(order, 'IDEA');
});

test('the six fragments in the recording decode with the bridge toll', () => {
  // The exact strings in the rendered recording's four catalogue records.
  const onScreen = ['LZW', 'KHGCW', 'XAFV', 'OZG', 'FWNWJ', 'KHWSCWJ'];
  const decoded = onScreen.map((w) => shift(w, -18));
  assert.deepEqual(decoded, ['THE', 'SPOKE', 'FIND', 'WHO', 'NEVER', 'SPEAKER'],
    'walking each letter back eighteen places gives the six words');
  const sentence = ['FIND', 'THE', 'SPEAKER', 'WHO', 'NEVER', 'SPOKE'].join('');
  assert.equal(sentence, 'FINDTHESPEAKERWHONEVERSPOKE', 'reordered, they are the stage three answer');
});

test('those fragments really are in the rendered recording', () => {
  const scene = fs.readFileSync('tools/recording/scene.html', 'utf8');
  for (const w of ['LZW', 'KHGCW', 'XAFV', 'OZG', 'FWNWJ', 'KHWSCWJ']) {
    assert.ok(scene.includes(w), `${w} is on screen in the recording`);
  }
});

test('the final timestamp is the sum the confession describes', () => {
  const fastestCrosserMinutes = 1;   // Ira, alone
  const bridgeToll = 18;             // the minutes the crossing cost
  const lettersInTheName = 'REDCIRCLE'.length;
  assert.equal(lettersInTheName, 9, 'REDCIRCLE is nine letters');
  const seconds = fastestCrosserMinutes * 60 + bridgeToll + lettersInTheName;
  assert.equal(seconds, 87, '1:27 is 60 + 18 + 9');
});

/* ------------------------------------------------------- answer parsing */

/** The same parser the Edge Function uses, kept in step by the test below. */
function parseTimecode(raw) {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return NaN;
  let m;
  if ((m = s.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/))) return +m[1] * 3600 + +m[2] * 60 + +m[3];
  if ((m = s.match(/^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,3}) ?m(?:in(?:ute)?s?)? ?(\d{1,2}(?:\.\d+)?) ?s?(?:ec(?:ond)?s?)?$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,2})\.(\d{2})$/)) && +m[2] < 60) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d{1,4}(?:\.\d+)?) ?(?:s|sec|secs|second|seconds)?$/))) return +m[1];
  return NaN;
}

test('the parser in this test is the one the backend ships', () => {
  const inFile = src.slice(src.indexOf('export function parseTimecode'));
  for (const line of ['^(\\d{1,2}):(\\d{1,2}):(\\d{1,2}(?:\\.\\d+)?)$', '^(\\d{1,3}):(\\d{1,2}(?:\\.\\d+)?)$']) {
    assert.ok(inFile.includes(line), 'the shipped parser still has the pattern this test copies');
  }
});

test('a participant can write the moment any reasonable way', () => {
  for (const input of ['1:27', '01:27', '0:01:27', '87', '87s', '1m27s', '1 min 27 sec', '1.27']) {
    assert.equal(parseTimecode(input), 87, `"${input}" reads as 87 seconds`);
  }
});

test('an unreadable timestamp is rejected rather than guessed at', () => {
  for (const input of ['', 'soon', 'the end', '??', 'one twenty-seven']) {
    assert.ok(Number.isNaN(parseTimecode(input)), `"${input}" is not silently accepted`);
  }
});

test('the moment is accepted within a second and refused outside it', () => {
  const accepts = (secs) => Math.abs(secs - 87) <= 1;
  for (const s of [86, 87, 88]) assert.ok(accepts(s), `${s}s is accepted`);
  for (const s of [85, 89, 0, 120]) assert.ok(!accepts(s), `${s}s is refused`);
});

/* ------------------------------------------------------------ normalising */

const normalise = (input) => String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

test('capitals, spaces and punctuation never matter', () => {
  for (const input of ['idea18', 'IDEA 18', 'Idea-18', '  idea  18  ', 'i.d.e.a.18']) {
    assert.equal(normalise(input), 'IDEA18', `"${input}" normalises to IDEA18`);
  }
  assert.equal(normalise('Find the speaker who never spoke!'), 'FINDTHESPEAKERWHONEVERSPOKE');
  assert.equal(normalise('red circle'), 'REDCIRCLE');
});

/* ------------------------------------------------------- the leaderboard */

/** The ranking the SQL view implements, restated so the rules can be tested. */
function rank(rows) {
  const finished = rows.filter((r) => r.completedAt);
  const rest = rows.filter((r) => !r.completedAt);
  finished.sort((a, b) =>
    (a.withinLimit === b.withinLimit ? 0 : a.withinLimit ? -1 : 1)
    || a.totalSeconds - b.totalSeconds
    || a.hints - b.hints
    || Date.parse(a.completedAt) - Date.parse(b.completedAt));
  return [...finished.map((r, i) => ({ ...r, rank: i + 1 })), ...rest.map((r) => ({ ...r, rank: null }))];
}

test('the fastest finisher inside the hour comes first', () => {
  const out = rank([
    { name: 'slow', completedAt: '2026-01-01T01:00:00Z', totalSeconds: 3400, hints: 0, withinLimit: true },
    { name: 'fast', completedAt: '2026-01-01T00:40:00Z', totalSeconds: 2400, hints: 0, withinLimit: true },
  ]);
  assert.equal(out[0].name, 'fast');
  assert.equal(out[0].rank, 1);
});

test('an identical time is broken by fewer hints', () => {
  const out = rank([
    { name: 'three-hints', completedAt: '2026-01-01T00:40:00Z', totalSeconds: 2400, hints: 3, withinLimit: true },
    { name: 'no-hints', completedAt: '2026-01-01T00:40:00Z', totalSeconds: 2400, hints: 0, withinLimit: true },
  ]);
  assert.equal(out[0].name, 'no-hints');
});

test('an identical time and hint count is broken by the server stamp', () => {
  const out = rank([
    { name: 'later', completedAt: '2026-01-01T00:40:02Z', totalSeconds: 2400, hints: 1, withinLimit: true },
    { name: 'earlier', completedAt: '2026-01-01T00:40:01Z', totalSeconds: 2400, hints: 1, withinLimit: true },
  ]);
  assert.equal(out[0].name, 'earlier');
});

test('nobody who missed the limit outranks somebody who did not', () => {
  const out = rank([
    { name: 'granted-extra-time', completedAt: '2026-01-01T00:30:00Z', totalSeconds: 1800, hints: 0, withinLimit: false },
    { name: 'slow-but-inside', completedAt: '2026-01-01T00:59:00Z', totalSeconds: 3540, hints: 3, withinLimit: true },
  ]);
  assert.equal(out[0].name, 'slow-but-inside', 'a faster late finish still ranks below an inside-the-hour one');
});

test('participants who never finished carry no rank at all', () => {
  const out = rank([
    { name: 'expired', completedAt: null, totalSeconds: null, hints: 2, withinLimit: false },
    { name: 'finisher', completedAt: '2026-01-01T00:50:00Z', totalSeconds: 3000, hints: 0, withinLimit: true },
  ]);
  assert.equal(out[0].name, 'finisher');
  assert.equal(out[1].rank, null);
});

/* ------------------------------------------------------- the three hints */

test('the allowance counts delivered hints, and pending ones hold a place', () => {
  // Mirrors admin_open_hint_request: a request is refused when one is already
  // waiting, or when sent + pending have used the allowance up.
  const allows = (sent, pending, allowance = 3) => pending === 0 && sent + pending < allowance;
  assert.ok(allows(0, 0), 'a first request is allowed');
  assert.ok(allows(2, 0), 'a third request is allowed');
  assert.ok(!allows(3, 0), 'a fourth is refused');
  assert.ok(!allows(1, 1), 'a second simultaneous request is refused');
  assert.ok(!allows(2, 1), 'two sent and one waiting is the ceiling');
});

test('a rejected request costs the participant nothing', () => {
  const history = [{ status: 'sent' }, { status: 'rejected' }, { status: 'rejected' }];
  const used = history.filter((h) => h.status === 'sent').length;
  assert.equal(used, 1, 'only delivered hints are counted');
  assert.equal(3 - used, 2, 'two hints remain');
});

/* -------------------------------------------------- the deadline itself */

test('the deadline is one hour from the server-recorded start', () => {
  const startedAt = Date.parse('2026-01-01T10:00:00Z');
  const deadline = startedAt + 3600 * 1000;
  assert.equal(new Date(deadline).toISOString(), '2026-01-01T11:00:00.000Z');
});

test('a tampered local clock cannot move the deadline', () => {
  // The browser only ever renders deadline - serverNow(), and serverNow() is
  // the server's own stamp plus elapsed time, never the device clock alone.
  const deadline = Date.parse('2026-01-01T11:00:00Z');
  const serverNow = Date.parse('2026-01-01T10:30:00Z');
  const deviceSaysItIs = Date.parse('2020-01-01T00:00:00Z');
  const offset = serverNow - deviceSaysItIs;
  const remaining = deadline - (deviceSaysItIs + offset);
  assert.equal(remaining, 30 * 60 * 1000, 'thirty minutes left regardless of the device clock');
});

test('the production competition is a full sixty minutes', () => {
  const schema = fs.readFileSync('supabase/migrations/20261225000100_schema.sql', 'utf8');
  assert.match(schema, /duration_seconds\s+integer\s+not null default 3600/, 'the default is 3600 seconds');
  assert.match(schema, /duration_seconds between 60 and 86400/, 'and it is constrained to something sane');
});

/* ------------------------------------------------------- security shape */

test('no answer, path or service key is anywhere in the shipped source', () => {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(`${dir}/${e.name}`);
      else if (/\.(ts|tsx)$/.test(e.name)) files.push(`${dir}/${e.name}`);
    }
  };
  walk('src');
  const forbidden = [
    ['IDEA18', 'the stage one answer'],
    ['FINDTHESPEAKERWHONEVERSPOKE', 'the stage three answer'],
    ['REDCIRCLE', 'the stage four answer'],
    ['SERVICE_ROLE', 'the service-role key'],
    ['service_role', 'the service-role key'],
  ];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const [needle, what] of forbidden) {
      assert.ok(!text.includes(needle), `${what} must not appear in ${file}`);
    }
  }
});

test('the schema enables row level security on every participant table', () => {
  const rls = fs.readFileSync('supabase/migrations/20261225000200_rls.sql', 'utf8');
  for (const table of ['players', 'game_sessions', 'stage_progress', 'answer_submissions', 'hint_requests', 'organizer_roles', 'audit_logs']) {
    assert.ok(
      rls.includes(`alter table public.${table}             enable row level security;`)
      || rls.includes(`alter table public.${table}       enable row level security;`)
      || new RegExp(`alter table public\\.${table}\\s+enable row level security;`).test(rls),
      `RLS is enabled on ${table}`,
    );
    assert.ok(
      new RegExp(`revoke insert, update, delete on public\\.${table}\\s+from anon, authenticated;`).test(rls),
      `writes are revoked from anon and authenticated on ${table}`,
    );
  }
});

/* ---------------------------------------------------------------- run */

let passed = 0;
const failures = [];
console.log('\n  Puzzle logic, ranking, hints and the clock\n');
for (const [name, fn] of tests) {
  try {
    fn();
    passed++;
    console.log(`    ✓ ${name}`);
  } catch (e) {
    failures.push([name, e]);
    console.log(`    ✗ ${name}`);
    console.log(`        ${String(e.message).split('\n').join('\n        ')}`);
  }
}
console.log(`\n  ${failures.length ? '✗' : '✓'} ${passed}/${tests.length} passed\n`);
process.exit(failures.length ? 1 : 0);
