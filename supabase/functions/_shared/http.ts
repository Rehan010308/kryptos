/**
 * Shared plumbing for both Edge Functions: CORS, JSON envelopes, the
 * service-role client, and the two identity checks.
 *
 * The service-role key is read from the function's environment. It exists only
 * inside Deno here; it is never part of a response and never reaches a browser.
 */
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;

/**
 * Supabase injects its keys under two different schemes, and which one a
 * project has depends on when it was created:
 *
 *   newer  SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS — JSON dictionaries,
 *          read as ['default']
 *   older  SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY — plain strings
 *
 * A project created today may have the legacy variables empty, so reading only
 * those would leave the functions with no key at all and every request failing
 * for a reason that looks nothing like the cause. Try the new scheme first, then
 * the old, and say so plainly if neither is there.
 */
function injectedKey(dictName: string, legacyName: string, label: string): string {
  const dict = Deno.env.get(dictName);
  if (dict) {
    try {
      const parsed = JSON.parse(dict) as Record<string, string>;
      // 'default' is what Supabase names the primary key; fall back to the
      // first entry in case a project has renamed it.
      const key = parsed.default ?? Object.values(parsed)[0];
      if (key) return key;
    } catch (e) {
      console.error(`${dictName} was set but could not be parsed as JSON`, e);
    }
  }
  const legacy = Deno.env.get(legacyName);
  if (legacy) return legacy;
  throw new Error(
    `No ${label} key available: neither ${dictName} nor ${legacyName} is set on this function. `
    + 'Redeploy the function, and check Edge Functions -> Secrets in the Supabase dashboard.',
  );
}

const SERVICE_ROLE_KEY = injectedKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY', 'secret');
const ANON_KEY = injectedKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY', 'publishable');

/**
 * Browsers that may call these functions. GitHub Pages serves the site from
 * one origin; set ALLOWED_ORIGINS (comma separated) to that origin in
 * production. Unset means "any origin", which is right for local development
 * and harmless before the event, since every request still carries a JWT.
 */
const ALLOWED = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allow = ALLOWED.length === 0 ? (origin || '*') : ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const nowIso = () => new Date().toISOString();

export function ok(req: Request, body: Record<string, unknown>) {
  return json(req, { ok: true, ...body, serverTime: nowIso() });
}

export function fail(req: Request, error: string, message: string, extra: Record<string, unknown> = {}, status = 200) {
  // Deliberately 200: the website treats `ok:false` as the error channel, so a
  // refused answer is not mixed up with a transport failure it should retry.
  return json(req, { ok: false, error, message, ...extra, serverTime: nowIso() }, status);
}

/** The admin client. Bypasses RLS; the only thing in the system that can write. */
export function admin(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Resolves the caller's auth user from the Authorization header, or null. */
export async function callerUser(req: Request): Promise<{ id: string; email: string | null } | null> {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token || token === ANON_KEY) return null;
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
}

/**
 * Resolves the caller and confirms they hold an organiser role. The role is
 * read with the service role, so a participant cannot fake it by any means
 * available in the browser.
 */
export async function callerOrganizer(
  req: Request,
  db: SupabaseClient,
): Promise<{ id: string; email: string | null; role: string } | null> {
  const user = await callerUser(req);
  if (!user) return null;
  const { data } = await db.from('organizer_roles').select('role').eq('user_id', user.id).maybeSingle();
  if (!data) return null;
  return { ...user, role: data.role as string };
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** Writes an audit row. Never throws: an audit failure must not undo the action. */
export async function audit(
  db: SupabaseClient,
  actorId: string | null,
  action: string,
  targetId: string | null,
  details: Record<string, unknown> = {},
) {
  try {
    await db.from('audit_logs').insert({ actor_id: actorId, action, target_id: targetId, details });
  } catch (e) {
    console.error('audit write failed', action, e);
  }
}
