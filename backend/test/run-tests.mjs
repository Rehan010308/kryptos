// Runs Config.gs + Code.gs in Node with in-memory fakes of the Google services
// they use, then walks every flow of the hunt. Usage: npm run test:backend
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = ['Config.gs', 'Code.gs'].map((f) => fs.readFileSync(path.join(here, '..', f), 'utf8')).join('\n');

/* ------------------------------------------------------------ fakes */
const clock = { now: Date.parse('2027-01-15T12:00:00Z') };
class FakeDate extends Date {
  constructor(...a) { if (a.length === 0) super(clock.now); else super(...a); }
  static now() { return clock.now; }
}

const signed = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const unsigned = (arr) => Buffer.from(arr.map((b) => (b + 256) % 256));

class Range {
  constructor(sheet, r, c, nr = 1, nc = 1) { Object.assign(this, { sheet, r, c, nr, nc }); }
  setValue(v) { this.sheet.set(this.r, this.c, v); return this; }
  setNumberFormat() { return this; }
  setFontWeight() { return this; }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.sheet.get(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  clearContent() {
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.set(this.r + i, this.c + j, '');
    return this;
  }
}
class Sheet {
  constructor(name) { this.name = name; this.rows = []; }
  get(r, c) { return (this.rows[r - 1] || [])[c - 1] ?? ''; }
  set(r, c, v) { while (this.rows.length < r) this.rows.push([]); this.rows[r - 1][c - 1] = v; }
  width() { return Math.max(1, ...this.rows.map((r) => r.length)); }
  getDataRange() { return new Range(this, 1, 1, Math.max(1, this.rows.length), this.width()); }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
  appendRow(vals) { this.rows.push([...vals]); }
  getLastRow() { return this.rows.length; }
  getMaxRows() { return Math.max(1000, this.rows.length); }
  setFrozenRows() {}
}
const sheets = {};
const spreadsheet = {
  getSheetByName: (n) => sheets[n] || null,
  insertSheet: (n) => (sheets[n] = new Sheet(n)),
  rename() {},
};
let lockHeld = false;
let lockAcquisitions = 0;
const lock = {
  tryLock() { if (lockHeld) throw new Error('re-entrant tryLock (deadlock in real Apps Script)'); lockHeld = true; lockAcquisitions++; return true; },
  waitLock() { if (lockHeld) throw new Error('re-entrant waitLock (deadlock in real Apps Script)'); lockHeld = true; lockAcquisitions++; },
  releaseLock() { lockHeld = false; },
};
const cacheStore = new Map();
const cache = {
  get(k) { const e = cacheStore.get(k); if (!e || e.exp < clock.now) return null; return e.v; },
  put(k, v, ttl = 600) { if (String(v).length > 100000) throw new Error('too big'); cacheStore.set(k, { v: String(v), exp: clock.now + ttl * 1000 }); },
  remove(k) { cacheStore.delete(k); },
  removeAll(ks) { ks.forEach((k) => cacheStore.delete(k)); },
};
const propStore = {};
const props = {
  getProperties: () => ({ ...propStore }),
  getProperty: (k) => propStore[k] ?? null,
  setProperty: (k, v) => { propStore[k] = String(v); },
};
const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' },
  Charset: { UTF_8: 'utf8' },
  computeDigest: (alg, s) => signed(crypto.createHash(alg).update(String(s), 'utf8').digest()),
  computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', k).update(String(v), 'utf8').digest()),
  base64EncodeWebSafe: (d) => (Array.isArray(d) ? unsigned(d) : Buffer.from(String(d), 'utf8')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
  base64DecodeWebSafe: (s) => signed(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
  newBlob: (bytes) => ({ getDataAsString: () => unsigned(bytes).toString('utf8') }),
  getUuid: () => crypto.randomUUID(),
};
const mails = [];
const context = vm.createContext({
  Date: FakeDate, JSON, Math, Number, String, Array, Object, RegExp, Error, isNaN, console,
  SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, openById: () => spreadsheet, getUi: () => { throw new Error('no UI'); } },
  LockService: { getScriptLock: () => lock },
  CacheService: { getScriptCache: () => cache },
  PropertiesService: { getScriptProperties: () => props },
  ContentService: { createTextOutput: (s) => ({ content: s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
  MailApp: { sendEmail: (m) => mails.push(m), getRemainingDailyQuota: () => 99 },
  Utilities,
});
vm.runInContext(src, context, { filename: 'backend.gs' });
const g = (name) => vm.runInContext(name, context);
const resetPropsCache = () => vm.runInContext('props_cache_ = null', context);

/* ----------------------------------------------------------- helpers */
let passed = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) passed++;
  else { failures.push(name); console.log('  FAIL ' + name + (detail !== undefined ? '\n       ' + JSON.stringify(detail).slice(0, 400) : '')); }
}
function post(body) {
  resetPropsCache();
  const out = g('doPost')({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
  if (lockHeld) throw new Error('lock leaked after ' + JSON.stringify(body));
  return JSON.parse(out.content);
}
function get(params) { resetPropsCache(); return JSON.parse(g('doGet')({ parameter: params }).content); }
const advance = (ms) => { clock.now += ms; };
const caesar = (s, k) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 65 + k + 26) % 26) + 65));
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

/* -------------------------------------------------------------- setup */
console.log('Setup');
g('setupSheets')();
check('Teams header', sheets.Teams.rows[0].slice(0, 8).join() === 'TeamID,PIN,TeamName,S1,S3,S4,S5,FinalTries');
check('Log header', sheets.Log.rows[0].join() === 'Time,TeamID,Stage,Answer,Timestamp,Correct');
check('secrets created', !!propStore.SESSION_SECRET && !!propStore.PATH_SALT && !!propStore.ADMIN_SALT);
sheets.Teams.rows.push(['TX-001', 423, 'Lanternbearers', '', '', '', '', '', 'a@example.com']); // PIN 0423 stored as a number
sheets.Teams.rows.push(['tx-002 ', '1234', 'Red Circle Society', '', '', '', '', '']);
sheets.Teams.rows.push(['TX-003', '9999', 'Frame Steppers', '', '', '', '', '']);
sheets.Teams.rows.push(['', '', 'Late Registrants', '', '', '', '', '']);
g('generateCredentials')();
const late = sheets.Teams.rows[4];
check('generateCredentials fills next ID', late[0] === 'TX-004' && /^\d{4}$/.test(late[1]), late);
g('setAdminPassword_')('organiser-pass-1');
check('admin hash stored', !!propStore.ADMIN_PASSWORD_HASH && !propStore.ADMIN_PASSWORD_HASH.includes('organiser'));
propStore.LAUNCH_AT = '2027-01-15T12:30:00Z';

/* -------------------------------------------------------------- public */
console.log('Public endpoints');
let r = get({ action: 'status' });
check('status scheduled before launch', r.ok && r.state === 'scheduled' && r.launchAt === '2027-01-15T12:30:00.000Z', r);
r = get({ action: 'login', teamId: 'TX-001', pin: '0423' });
check('GET login refused', r.error === 'USE_POST', r);
r = post('{not json');
check('bad JSON handled', r.error === 'BAD_REQUEST', r);
r = post({ action: 'nope' });
check('unknown action', r.error === 'UNKNOWN_ACTION', r);

/* --------------------------------------------------------------- login */
console.log('Login');
r = post({ action: 'login', teamId: 'TX-001', pin: '1111' });
check('wrong PIN rejected', r.error === 'BAD_LOGIN', r);
r = post({ action: 'login', teamId: 'TX-999', pin: '1111' });
check('unknown team gets same message', r.error === 'BAD_LOGIN' && r.message.includes("doesn't recognise"), r);
r = post({ action: 'login', teamId: ' tx-001 ', pin: '0423' });
check('login with leading-zero PIN stored as number', r.ok && r.token && r.state.teamName === 'Lanternbearers', r);
const t1 = r.token;
check('login response has no PIN', !JSON.stringify(r).includes('0423'));
for (let i = 0; i < 6; i++) post({ action: 'login', teamId: 'TX-003', pin: '0000' });
r = post({ action: 'login', teamId: 'TX-003', pin: '9999' });
check('brute force locks Team ID', r.error === 'LOCKED_OUT', r);
advance(16 * 60000); // still before launch? launch is 12:30, now 12:16
r = post({ action: 'login', teamId: 'TX-003', pin: '9999' });
check('lockout expires', r.ok, r);
const t3 = r.token;
const t2 = post({ action: 'login', teamId: 'TX-002', pin: '1234' }).token;
check('trailing-space Team ID normalised', !!t2);

/* -------------------------------------------------------- before launch */
console.log('Before launch');
r = post({ action: 'stage', token: t1, stage: 1 });
check('stage 1 hidden before launch', r.error === 'NOT_LIVE', r);
r = post({ action: 'submit', token: t1, stage: 1, answer: 'IDEA18' });
check('submit blocked before launch', r.error === 'NOT_LIVE', r);
r = post({ action: 'me', token: 'abc.def' });
check('garbage token rejected', r.error === 'AUTH', r);
const [body, sig] = t1.split('.');
const forged = Buffer.from(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString().replace('TX-001', 'TX-002')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
r = post({ action: 'me', token: forged + '.' + sig });
check('forged token rejected', r.error === 'AUTH', r);

advance(15 * 60000); // 12:31, live
r = get({ action: 'status' });
check('live after launch', r.state === 'live', r);

/* ------------------------------------------------------------- stage 1 */
console.log('Stage 1');
r = post({ action: 'stage', token: t1, stage: 1 });
check('stage 1 content served', r.ok && r.content.title === 'THE BRIDGE AT MIDNIGHT' && r.content.blocks.length > 5, r);
check('stage 1 content has no answer', !JSON.stringify(r.content).includes('IDEA18'));
r = post({ action: 'stage', token: t1, stage: 2 });
check('stage 2 locked', r.error === 'LOCKED', r);
r = post({ action: 'stage', token: t1, stage: 5 });
check('stage 5 locked', r.error === 'LOCKED', r);
r = post({ action: 'submit', token: t1, stage: 3, answer: 'FIND THE SPEAKER WHO NEVER SPOKE' });
check('stage skipping blocked', r.error === 'LOCKED', r);
r = post({ action: 'submit', token: t1, stage: 1, answer: 'lantern 18' });
check('near miss LANTERN18', r.ok && !r.correct && r.message[0].includes("who's holding it"), r);
r = post({ action: 'submit', token: t1, stage: 1, answer: 'idea17' });
check('near miss pattern 17', r.message[0].includes('physics'), r);
r = post({ action: 'submit', token: t1, stage: 1, answer: 'banana' });
check('generic wrong reply', r.ok && r.correct === false && r.message.length === 1, r);
r = post({ action: 'submit', token: t1, stage: 1, answer: '   ' });
check('empty answer refused', r.error === 'EMPTY', r);
r = post({ action: 'submit', token: t1, stage: 1, answer: 'Idea-18', requestId: 'abc' });
check('stage 1 correct', r.ok && r.correct && r.next === 'recording' && r.state.unlocked.join() === '1,2,3', r);
check('ledger fragments after stage 1', r.state.fragments.map((f) => f.value).join() === 'IDEA,18 MINUTES', r.state.fragments);
const s1Time = sheets.Teams.rows[1][3];
check('S1 written as ISO string', /^2027-01-15T12:31:00\.000Z$/.test(s1Time), s1Time);
r = post({ action: 'submit', token: t1, stage: 1, answer: 'Idea-18', requestId: 'abc' });
check('duplicate requestId returns cached response', r.correct && !r.repeat);
r = post({ action: 'submit', token: t1, stage: 1, answer: 'IDEA18' });
check('re-solve is REPEAT, time unchanged', r.repeat && sheets.Teams.rows[1][3] === s1Time, r);

/* ---------------------------------------------------------- stage 2-3 */
console.log('Stages 2 and 3');
advance(61000);
propStore.VIDEO_URL = 'https://youtu.be/dQw4w9WgXcQ';
r = post({ action: 'stage', token: t1, stage: 2 });
check('recording served with video URL', r.ok && r.content.videoUrl === 'https://youtu.be/dQw4w9WgXcQ' && r.content.caption.startsWith('I do not write'), r);
/*
 * The six values as the recording shows them: card 03's accession, then
 * card 01's shelfmark and transcript, then card 04's catalogued-as, then
 * card 02's accession and catalogued-as. That order is the Curator's, and
 * it is wrong on purpose.
 */
const screenOrder = 'LZW KHGCW XAFV OZG FWNWJ KHWSCWJ';
check('screen order decodes to the six words', caesar(screenOrder, -18) === 'THE SPOKE FIND WHO NEVER SPEAKER');
check('the six words are the sentence, reordered',
  caesar(screenOrder, -18).split(' ').sort().join(' ') === 'FIND THE SPEAKER WHO NEVER SPOKE'.split(' ').sort().join(' '));
r = post({ action: 'submit', token: t1, stage: 3, answer: screenOrder });
check('near miss: ciphertext pasted', r.message[0].includes('copied'), r);
r = post({ action: 'submit', token: t1, stage: 3, answer: caesar(screenOrder, -18) });
check('near miss: decoded but left in screen order', r.message[0].includes('order'), r);
r = post({ action: 'submit', token: t1, stage: 3, answer: caesar(screenOrder, -17) });
check('near miss: one place short', r.message[0].includes('short'), r);
r = post({ action: 'submit', token: t1, stage: 3, answer: 'speaker who never spoke' });
check('near miss: four of the six', r.message[0].includes('Four of the six'), r);
r = post({ action: 'submit', token: t1, stage: 3, answer: 'find the speaker who never spoke' });
check('stage 3 correct, lowercase', r.correct && r.next === 'speakers' && r.state.unlocked.includes(4), r);

/* ------------------------------------------------------------- stage 4 */
console.log('Stage 4');
advance(61000);
r = post({ action: 'stage', token: t2, stage: 4 });
check('stage 4 locked for team 2', r.error === 'LOCKED', r);
r = post({ action: 'revealCurator', token: t2, path: ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'] });
check('reveal blocked before stage 3', r.error === 'LOCKED', r);
r = post({ action: 'stage', token: t1, stage: 4 });
check('stage 4 gives hash, not path or card', r.ok && r.content.card === null && !JSON.stringify(r.content).includes('speaker-'), r);
check('path hash matches salt|path', r.content.pathHash === sha(r.content.pathSalt + '|speaker-3|speaker-1|speaker-4|speaker-2'));
r = post({ action: 'revealCurator', token: t1, path: ['speaker-1', 'speaker-3', 'speaker-4', 'speaker-2'] });
check('wrong path rejected', r.error === 'WRONG_PATH', r);
r = post({ action: 'revealCurator', token: t1, path: ['speaker-3', 'speaker-1', 'speaker-4', 'speaker-2'] });
check('right path reveals card', r.ok && r.card.name === 'THE CURATOR' && r.card.riddle.length === 6, r);
r = post({ action: 'submit', token: t1, stage: 4, answer: 'red carpet' });
check('near miss red carpet', r.message[0].includes('walkway'), r);
r = post({ action: 'submit', token: t1, stage: 4, answer: 'Red Circle' });
check('stage 4 correct', r.correct && r.next === 'confession' && r.state.unlocked.includes(5), r);
r = post({ action: 'stage', token: t1, stage: 4 });
check('card persists after solve', r.content.card && r.content.card.talk === 'THE IDEA I NEVER GAVE', r);

/* ------------------------------------------------------------- stage 5 */
console.log('Stage 5');
advance(61000);
r = post({ action: 'stage', token: t1, stage: 5 });
check('final riddle served', r.ok && r.content.lines.length === 12 && !JSON.stringify(r.content).includes('ECHO'), r);
r = post({ action: 'submit', token: t1, stage: 5, answer: 'echo', time: 'soon' });
check('unreadable time costs nothing', r.error === 'BAD_TIME' && post({ action: 'me', token: t1 }).state.finalTriesLeft === 5, r);
r = post({ action: 'submit', token: t1, stage: 5, answer: 'spark', time: '1:18' });
check('decoy SPARK near miss + count', r.ok && !r.correct && r.message[0].includes('spark') && r.message[1] === '4 attempts left.', r);
r = post({ action: 'submit', token: t1, stage: 5, answer: 'ECHO', time: '1:31' });
check('right word wrong moment', r.message[0].includes('wrong moment') && r.state.finalTriesLeft === 3, r);
r = post({ action: 'submit', token: t1, stage: 5, answer: 'ECHO', time: '87 seconds' });
check('final correct with "87 seconds"', r.correct && r.finish && r.finish.rank === 1 && r.finish.teamName === 'Lanternbearers', r);
check('final payoff lines', r.message[0] === 'The idea was never stolen.' && r.message.length === 6);
const finishT1 = r.finish.at;
r = post({ action: 'submit', token: t1, stage: 5, answer: 'ECHO', time: '1:27' });
check('second correct final is REPEAT, same rank/time', r.repeat && r.finish.rank === 1 && r.finish.at === finishT1, r);
check('no duplicate completion write', sheets.Teams.rows[1][6] === finishT1 && Number(sheets.Teams.rows[1][7]) === 3);

console.log('Team 2 finishes in the same millisecond');
for (const [stage, answer] of [[1, 'IDEA 18'], [3, 'findthespeakerwhoneverspoke'], [4, 'REDCIRCLE']]) {
  r = post({ action: 'submit', token: t2, stage, answer });
  check('team 2 stage ' + stage, r.correct, r);
}
r = post({ action: 'submit', token: t2, stage: 5, answer: 'Echo', time: '01:27' });
check('team 2 finishes 2nd', r.correct && r.finish.rank === 2, r);
check('finish times strictly increase', r.finish.at > finishT1, [finishT1, r.finish.at]);

console.log('Team 3 runs out of attempts');
for (const [stage, answer] of [[1, 'IDEA18'], [3, 'FIND THE SPEAKER WHO NEVER SPOKE'], [4, 'REDCIRCLE']]) post({ action: 'submit', token: t3, stage, answer });
advance(61000);
r = post({ action: 'submit', token: t3, stage: 5, answer: 'LANTERN', time: '0:18', requestId: 'dup-1' });
r = post({ action: 'submit', token: t3, stage: 5, answer: 'LANTERN', time: '0:18', requestId: 'dup-1' });
check('retried request does not consume a second try', r.state.finalTriesLeft === 4, r);
for (let i = 0; i < 4; i++) r = post({ action: 'submit', token: t3, stage: 5, answer: 'BRIDGE', time: '0:27' });
check('5th wrong leaves zero', r.state.finalTriesLeft === 0, r);
r = post({ action: 'submit', token: t3, stage: 5, answer: 'ECHO', time: '1:27' });
check('6th attempt refused even if right', r.error === 'NO_TRIES', r);

/* -------------------------------------------------------- rate limits */
console.log('Rate limit');
advance(61000);
let throttled = false;
for (let i = 0; i < 22; i++) {
  r = post({ action: 'submit', token: t3, stage: 1, answer: 'guess' + i });
  if (r.error === 'SLOW_DOWN') throttled = true;
}
check('more than 20 submissions a minute throttled', throttled);

/* --------------------------------------------------------- timestamps */
console.log('Timestamp parsing');
const parse = g('parseTimestamp_');
const cases = { '1:27': 87, '01:27': 87, '0:01:27': 87, '87': 87, '87s': 87, '87 seconds': 87, '87 sec': 87, '1m27s': 87, '1 min 27 sec': 87, '1.27': 87, '1:27.4': 87.4 };
for (const [k, v] of Object.entries(cases)) check('parse ' + k, Math.abs(parse(k) - v) < 1e-9, parse(k));
check('parse garbage NaN', Number.isNaN(parse('one twenty seven')));

/* --------------------------------------------------------- leaderboard */
console.log('Leaderboard');
r = get({ action: 'leaderboard' });
check('leaderboard order', r.rows.slice(0, 3).map((x) => x.team).join('|') === 'Lanternbearers|Red Circle Society|Frame Steppers', r.rows);
check('leaderboard stage + finished', r.rows[0].finished && r.rows[0].stage === 5 && !r.rows[2].finished && r.rows[2].stage === 5);
check('leaderboard hides private data', !/TX-00|PIN|0423|1234|9999|example\.com/.test(JSON.stringify(r)));
check('leaderboard totals', r.totalTeams === 4 && r.finishedTeams === 2, r);

/* --------------------------------------------------------------- hints */
console.log('Hints');
r = post({ action: 'hints', token: t2, stage: 1 });
check('no hints a few minutes after launch', r.ok && r.hints.length === 0 && !!r.nextAt, r);
const launch = Date.parse('2027-01-15T12:30:00Z');
clock.now = launch + 19 * 60000;
r = post({ action: 'hints', token: t2, stage: 1 });
check('no hint at 19 min', r.hints.length === 0 && r.nextAt === new Date(launch + 20 * 60000).toISOString(), r);
clock.now = launch + 36 * 60000;
r = post({ action: 'hints', token: t2, stage: 1 });
check('two hints at 36 min', r.hints.length === 2 && r.hints[0].level === 1, r);
r = post({ action: 'hints', token: post({ action: 'login', teamId: 'TX-004', pin: sheets.Teams.rows[4][1] }).token, stage: 5 });
check('future-stage hints locked', r.error === 'LOCKED', r);

/* --------------------------------------------------------------- admin */
console.log('Organiser API');
r = post({ action: 'adminLogin', password: 'wrong' });
check('admin wrong password', r.error === 'BAD_LOGIN', r);
r = post({ action: 'adminOverview', token: t1 });
check('team token cannot open admin', r.error === 'AUTH', r);
r = post({ action: 'adminLogin', password: 'organiser-pass-1' });
check('admin login', r.ok && r.token, r);
const at = r.token;
r = post({ action: 'adminOverview', token: at });
check('overview totals', r.ok && r.totals.registered === 4 && r.stageSolves[5] === 2 && r.finishers.length === 2 && r.finishers[0].teamName === 'Lanternbearers', r.totals);
check('overview counts correct/incorrect', r.totals.correct > 0 && r.totals.incorrect > 0 && r.totals.other > 0, r.totals);
r = post({ action: 'adminSetHint', token: at, id: 'h1-3', mode: 'released' });
check('force release hint', r.ok && r.hints.find((h) => h.id === 'h1-3').released, r);
post({ action: 'adminSetHint', token: at, id: 'h1-1', mode: 'hidden' });
post({ action: 'adminSetHint', token: at, id: 'h1-2', mode: 'auto', text: 'Rewritten hint.' });
r = post({ action: 'hints', token: t2, stage: 1 });
check('hidden/rewritten/released hints applied', r.hints.map((h) => h.level).join() === '2,3' && r.hints[0].text === 'Rewritten hint.', r);
r = post({ action: 'adminLogs', token: at, query: 'frame', limit: 5 });
check('log search by team name', r.ok && r.rows.length === 5 && r.rows.every((x) => x.teamId === 'TX-003'), r.rows && r.rows[0]);
r = post({ action: 'adminTeams', token: at });
check('admin teams has no PINs', r.ok && r.teams.length === 4 && !JSON.stringify(r).includes('9999'), r);
r = post({ action: 'adminSetStatus', token: at, mode: 'PAUSED' });
check('pause hunt', r.status.state === 'paused');
r = post({ action: 'submit', token: t2, stage: 1, answer: 'x' });
check('submissions blocked while paused', r.error === 'PAUSED', r);
r = post({ action: 'adminSetStatus', token: at, mode: 'ENDED' });
r = post({ action: 'submit', token: t2, stage: 1, answer: 'x' });
check('submissions blocked after end', r.error === 'ENDED', r);
r = post({ action: 'adminSetStatus', token: at, mode: 'AUTO', launchAt: '2027-01-16T18:00:00+05:30' });
check('relaunch time set', r.status.launchAt === '2027-01-16T12:30:00.000Z' && r.status.state === 'scheduled', r.status);
r = post({ action: 'adminSetStatus', token: at, mode: 'LIVE' });
check('force live', r.status.state === 'live');

/* ------------------------------------------------- session revocation */
console.log('Revocation');
sheets.Teams.rows[2][1] = '4321';
cacheStore.delete('teams');
r = post({ action: 'me', token: t2 });
check('changing a PIN signs that team out', r.error === 'AUTH', r);
g('rotateSessions')();
r = post({ action: 'me', token: t1 });
check('rotateSessions signs everyone out', r.error === 'AUTH', r);
r = post({ action: 'adminOverview', token: at });
check('rotateSessions signs organisers out', r.error === 'AUTH', r);

/* ----------------------------------------------------------- logging */
const log = sheets.Log.rows.slice(1);
check('every submission logged', log.length > 40, log.length);
check('log Correct values', ['TRUE', 'FALSE', 'REPEAT', 'LOCKED', 'NO_TRIES', 'INVALID'].every((v) => log.some((l) => String(l[5]).toUpperCase() === v)));
check('locks used for writes', lockAcquisitions >= 10, lockAcquisitions);

g('emailCredentials')();
check('email credentials only to rows with Email', mails.length === 1 && mails[0].body.includes('0423'), mails.length);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
