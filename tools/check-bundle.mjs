#!/usr/bin/env node
/**
 * BUNDLE SAFETY CHECK.
 *
 * Fails the build if anything that must never reach a browser is in dist/.
 *
 * This replaced a grep, which was both too blunt and too eager:
 *
 *   - `supabase-js` contains the literal string "sb_secret_" in its own
 *     key-type detection (`startsWith('sb_publishable_') || startsWith('sb_secret_')`),
 *     so matching the bare prefix flags the library itself.
 *   - A legacy `anon` key IS a JWT, and is indistinguishable by shape from a
 *     `service_role` one. The only way to tell them apart is to read the token's
 *     role claim, which is what this does.
 *
 * So: a secret key is a prefix followed by an actual token, and a JWT is only a
 * problem if it says it is privileged. Run after `vite build`.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] ?? 'dist';

if (!fs.existsSync(DIR)) {
  console.error(`  ${DIR} does not exist — build first.`);
  process.exit(2);
}

/** Every text file under dist/, which is where a leak would have to be. */
function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.(js|css|html|json|map|txt)$/i.test(e.name)) out.push(p);
  }
  return out;
}

const findings = [];

/** Decodes a JWT payload without verifying it; we only want the claims. */
function claimsOf(token) {
  try {
    const payload = token.split('.')[1];
    const json = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

for (const file of walk(DIR)) {
  const text = fs.readFileSync(file, 'utf8');
  const where = path.relative(DIR, file);

  /* 1. A new-style secret key: the prefix AND a token after it. The library's
        own bare "sb_secret_" string has a backtick next, not a token. */
  for (const m of text.matchAll(/sb_secret_[A-Za-z0-9_-]{12,}/g)) {
    findings.push({ where, what: 'a secret key (sb_secret_…)', sample: m[0].slice(0, 18) + '…' });
  }

  /* 2. A privileged JWT. Any JWT is decoded and judged on its role claim, so a
        legacy anon key passes and a service_role key does not. */
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g)) {
    const claims = claimsOf(m[0]);
    const role = claims?.role ?? '';
    if (role && role !== 'anon') {
      findings.push({ where, what: `a JWT whose role is "${role}"`, sample: m[0].slice(0, 16) + '…' });
    }
  }

  /* 3. The service-role environment variable name being referenced at all in
        browser code would mean the key was being read there. */
  for (const m of text.matchAll(/SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEYS/g)) {
    findings.push({ where, what: `a reference to ${m[0]}`, sample: m[0] });
  }

  /* 4. The answers. These live on the server; none should ever be compiled in. */
  for (const answer of ['IDEA18', 'FINDTHESPEAKERWHONEVERSPOKE', 'REDCIRCLE']) {
    if (text.includes(answer)) {
      findings.push({ where, what: `the stage answer "${answer}"`, sample: answer });
    }
  }
}

if (findings.length) {
  console.error(`\n  ${findings.length} problem${findings.length === 1 ? '' : 's'} in ${DIR}:\n`);
  for (const f of findings) {
    console.error(`    ${f.where}`);
    console.error(`      ${f.what}  (${f.sample})`);
  }
  console.error('');
  process.exit(1);
}

console.log(`  ${DIR} is clean: no secret key, no privileged JWT, no answers.`);
