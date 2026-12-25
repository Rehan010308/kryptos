/**
 * Accounts.
 *
 * Participants hold an ordinary Supabase Auth account, which is what lets a
 * team close the laptop, open their phone, sign in, and find the same hour
 * still running. Organisers hold the same kind of account; what separates them
 * is a row in organizer_roles, which is written out of band and checked on the
 * server. There is no organiser sign-up anywhere in this file, because there is
 * no organiser sign-up anywhere in the product.
 */
import type { AuthError, Session, User } from '@supabase/supabase-js';
import { LIVE, sb } from './supabase';

export interface AuthResult {
  ok: boolean;
  message?: string;
  user?: User | null;
}

/** Turns Supabase's auth errors into something a participant can act on. */
function readable(error: AuthError | null, fallback: string): string | undefined {
  if (!error) return undefined;
  const m = error.message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'That email address and password do not match an account.';
  if (m.includes('email not confirmed')) return 'This account still needs its email address confirmed. Ask an organiser.';
  if (m.includes('already registered') || m.includes('already been registered')) {
    return 'There is already an account with that email address. Sign in instead.';
  }
  if (m.includes('password')) return 'Passwords need to be at least six characters long.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  if (m.includes('invalid') && m.includes('email')) return 'That does not look like an email address.';
  return fallback;
}

export async function signUp(email: string, password: string): Promise<AuthResult> {
  if (!LIVE) return { ok: false, message: 'This build has no accounts.' };
  const { data, error } = await sb().auth.signUp({ email: email.trim(), password });
  if (error) return { ok: false, message: readable(error, 'Your account could not be created. Tell the organisers.') };
  // With email confirmation switched off, signUp returns a session straight
  // away. With it on, it does not, and the participant has a mail to open.
  if (!data.session) {
    return { ok: false, message: 'Your account was created. Check your email for the confirmation link, then sign in.' };
  }
  return { ok: true, user: data.user };
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (!LIVE) return { ok: false, message: 'This build has no accounts.' };
  const { data, error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { ok: false, message: readable(error, 'Signing in failed. Try again.') };
  return { ok: true, user: data.user };
}

export async function signOut(): Promise<void> {
  if (!LIVE) return;
  await sb().auth.signOut();
}

export async function currentSession(): Promise<Session | null> {
  if (!LIVE) return null;
  const { data } = await sb().auth.getSession();
  return data.session;
}

/** Subscribes to sign-in and sign-out. Returns an unsubscribe function. */
export function onAuthChange(fn: (session: Session | null) => void): () => void {
  if (!LIVE) return () => {};
  const { data } = sb().auth.onAuthStateChange((_event, session) => fn(session));
  return () => data.subscription.unsubscribe();
}
