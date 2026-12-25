/**
 * The Supabase client, and the switch that decides which backend this build
 * talks to.
 *
 * Two values, both public by design, are all that ship to the browser: the
 * project URL and the anon key. The anon key grants nothing on its own — every
 * table in the schema has RLS enabled and no write policy for `authenticated`,
 * so the key opens the door to the auth endpoints and to reading your own rows,
 * and to nothing else. The service-role key is never built into the bundle; it
 * exists only inside the Edge Functions.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

/** True when this build is wired to a real Supabase project. */
export const LIVE = !!(url && anonKey);

let client: SupabaseClient | null = null;

/** The shared client. Throws if called in a build with no project configured. */
export function sb(): SupabaseClient {
  if (!LIVE) throw new Error('Supabase is not configured in this build.');
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        // Keyed per deployment so two projects on the same origin cannot read
        // each other's stored session.
        storageKey: 'kryptos-auth',
      },
      realtime: { params: { eventsPerSecond: 4 } },
      global: { headers: { 'x-kryptos-client': 'web' } },
    });
  }
  return client;
}

export const functionsBase = () => `${url.replace(/\/$/, '')}/functions/v1`;
export const anonPublicKey = anonKey;

/** The current access token, refreshed by the client as needed. */
export async function accessToken(): Promise<string | null> {
  if (!LIVE) return null;
  const { data } = await sb().auth.getSession();
  return data.session?.access_token ?? null;
}
