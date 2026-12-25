#!/usr/bin/env node
/**
 * CLEARING A REHEARSAL.
 *
 * Deletes every participant, attempt, answer, hint request and audit row from a
 * project, so a leaderboard that currently holds test data starts the event
 * empty. The schema, the organiser roster and the event settings all survive.
 *
 * THIS CANNOT BE UNDONE. It prints what it is about to delete and refuses to do
 * anything without --yes.
 *
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_SECRET_KEY=sb_secret_... \
 *   node tools/clear-event-data.mjs            # counts only, deletes nothing
 *   node tools/clear-event-data.mjs --yes      # actually clears it
 *
 * The secret key is needed because this deliberately bypasses row level
 * security — no participant-facing path can do any of this, which is the point.
 * Get it from Settings -> API Keys -> Secret key -> Reveal. Do not put it in a
 * file in the repository; paste it on the command line or export it for one
 * shell session.
 *
 * Options:
 *   --yes            perform the deletion
 *   --prefix TEXT    only delete teams whose name starts with TEXT (e.g. "load")
 *   --keep-accounts  leave the auth accounts, delete only their game data
 */

const args = process.argv.slice(2);
const CONFIRMED = args.includes('--yes');
const KEEP_ACCOUNTS = args.includes('--keep-accounts');
const PREFIX = (() => {
  const i = args.indexOf('--prefix');
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
})();

const URL_BASE = (process.env.SUPABASE_URL ?? '').trim().replace(/\/$/, '');
const SECRET = (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

if (!URL_BASE || !SECRET) {
  console.error(`
  Needs the project URL and its SECRET key (not the publishable one):

    SUPABASE_URL=https://<ref>.supabase.co
    SUPABASE_SECRET_KEY=sb_secret_...        (Settings -> API Keys -> Reveal)

  Run with no flags first to see the counts. Nothing is deleted without --yes.
`);
  process.exit(2);
}

const rest = async (path, init = {}) => {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SECRET,
      authorization: `Bearer ${SECRET}`,
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body };
};

const countOf = async (table) => {
  const res = await fetch(`${URL_BASE}/rest/v1/${table}?select=*`, {
    method: 'HEAD',
    headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, prefer: 'count=exact' },
  });
  const range = res.headers.get('content-range') ?? '';
  return Number(range.split('/')[1] ?? 0);
};

/* ------------------------------------------------------------- what is there */

console.log(`\n  Project: ${URL_BASE}`);
if (PREFIX) console.log(`  Limited to teams whose name starts with "${PREFIX}"\n`);
else console.log('  Everything (no --prefix given)\n');

const TABLES = [
  'audit_logs',
  'submission_throttle',
  'hint_requests',
  'answer_submissions',
  'stage_progress',
  'game_sessions',
  'players',
];

const before = {};
for (const t of TABLES) before[t] = await countOf(t);
const organisers = await countOf('organizer_roles');

console.log('  table                 rows');
console.log('  ' + '-'.repeat(30));
for (const t of TABLES) console.log('  ' + t.padEnd(22) + String(before[t]).padStart(5));
console.log('  ' + 'organizer_roles'.padEnd(22) + String(organisers).padStart(5) + '   (kept)');

/* Which players are in scope. */
const scope = PREFIX
  ? await rest(`players?select=id,display_name,auth_user_id&display_name=ilike.${encodeURIComponent(PREFIX + '%')}`)
  : await rest('players?select=id,display_name,auth_user_id');
const players = Array.isArray(scope.body) ? scope.body : [];
console.log(`\n  ${players.length} participant${players.length === 1 ? '' : 's'} in scope.`);
if (players.length && players.length <= 8) {
  for (const p of players) console.log(`    ${p.display_name}`);
} else if (players.length) {
  for (const p of players.slice(0, 5)) console.log(`    ${p.display_name}`);
  console.log(`    ... and ${players.length - 5} more`);
}

if (!CONFIRMED) {
  console.log(`
  Nothing has been deleted. Re-run with --yes to clear it:

    node tools/clear-event-data.mjs${PREFIX ? ` --prefix ${PREFIX}` : ''} --yes
`);
  process.exit(0);
}

if (!players.length) {
  console.log('\n  Nothing to delete.\n');
  process.exit(0);
}

/* ------------------------------------------------------------------ delete */

console.log('\n  Deleting...');

const ids = players.map((p) => p.id);
const inList = `(${ids.join(',')})`;

// game_sessions cascades to stage_progress, answer_submissions, hint_requests
// and submission_throttle, so the sessions go first and take their rows along.
const sessions = await rest(`game_sessions?player_id=in.${inList}`, { method: 'DELETE' });
console.log(`    game_sessions and everything that hangs off them: ${sessions.status < 300 ? 'ok' : 'FAILED ' + sessions.status}`);

const playersGone = await rest(`players?id=in.${inList}`, { method: 'DELETE' });
console.log(`    players: ${playersGone.status < 300 ? 'ok' : 'FAILED ' + playersGone.status}`);

if (!PREFIX) {
  const logs = await rest('audit_logs?id=not.is.null', { method: 'DELETE' });
  console.log(`    audit_logs: ${logs.status < 300 ? 'ok' : 'FAILED ' + logs.status}`);
}

/* The auth accounts themselves. Organisers are never touched: an account with a
   row in organizer_roles is skipped outright. */
if (!KEEP_ACCOUNTS) {
  const roles = await rest('organizer_roles?select=user_id');
  const protectedIds = new Set((Array.isArray(roles.body) ? roles.body : []).map((r) => r.user_id));

  const deleteAccount = async (id) => {
    const res = await fetch(`${URL_BASE}/auth/v1/admin/users/${id}`, {
      method: 'DELETE',
      headers: { apikey: SECRET, authorization: `Bearer ${SECRET}` },
    });
    return res.ok;
  };

  const authIds = players.map((p) => p.auth_user_id).filter((id) => id && !protectedIds.has(id));
  let removed = 0;
  let failed = 0;
  for (const id of authIds) {
    if (await deleteAccount(id)) removed++; else failed++;
  }
  console.log(`    auth accounts: ${removed} removed${failed ? `, ${failed} failed` : ''}${protectedIds.size ? `, ${protectedIds.size} organiser account(s) left alone` : ''}`);

  /**
   * Orphans: accounts that signed up but never registered a team, so they have
   * no players row and the sweep above never sees them. The conformance suite
   * leaves these behind whenever a signup succeeds and the registration after
   * it is refused.
   *
   * Only ever the test domain these tools use, and never an organiser — a real
   * participant who signed up and got no further is left completely alone,
   * because deleting them would be deleting somebody who is about to play.
   */
  const TEST_DOMAIN = '@kryptos.test';
  const list = await fetch(`${URL_BASE}/auth/v1/admin/users?per_page=200`, {
    headers: { apikey: SECRET, authorization: `Bearer ${SECRET}` },
  });
  const users = (await list.json().catch(() => ({}))).users ?? [];
  const stillThere = new Set(
    (Array.isArray((await rest('players?select=auth_user_id')).body) ? (await rest('players?select=auth_user_id')).body : [])
      .map((p) => p.auth_user_id),
  );
  const orphans = users.filter((u) => (u.email ?? '').endsWith(TEST_DOMAIN)
    && !protectedIds.has(u.id)
    && !stillThere.has(u.id));
  let orphansGone = 0;
  for (const u of orphans) if (await deleteAccount(u.id)) orphansGone++;
  console.log(`    orphaned ${TEST_DOMAIN} accounts (signed up, never registered): ${orphansGone} removed`);
}

/* ------------------------------------------------------------------ after */

console.log('\n  table                 rows');
console.log('  ' + '-'.repeat(30));
for (const t of TABLES) console.log('  ' + t.padEnd(22) + String(await countOf(t)).padStart(5));
console.log('  ' + 'organizer_roles'.padEnd(22) + String(await countOf('organizer_roles')).padStart(5) + '   (kept)');
console.log('');
