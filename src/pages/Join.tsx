/**
 * JOINING THE COMPETITION.
 *
 * Three steps, in order: an account, a team name, and the press of a button
 * that starts the hour. They are separate on purpose — nobody should discover
 * that their clock began while they were still typing their name in.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, LogOut, Mail, ShieldCheck, Timer, UserRound } from 'lucide-react';
import { config } from '../config';
import { signIn, signUp } from '../lib/auth';
import { useSession } from '../lib/session';
import { cx } from '../lib/util';
import { Sigil, Spinner, Wordmark } from '../components/Brand';
import { Page } from '../components/Layout';
import { hms } from '../components/Competition';

export default function Join() {
  const navigate = useNavigate();
  const { live, ready, authed, needsRegistration, team } = useSession();

  useEffect(() => { window.scrollTo(0, 0); }, []);

  // Already playing: there is nothing to do on this page.
  useEffect(() => {
    if (live && ready && team?.competition) navigate('/hunt', { replace: true });
  }, [live, ready, team, navigate]);

  if (!live) {
    return (
      <Page className="px-5 pb-24 pt-32 md:px-10 md:pt-36">
        <div className="mx-auto max-w-xl text-center">
          <Sigil className="mx-auto h-10 w-10" />
          <h1 className="display-sm mt-6">No sign-in needed</h1>
          <p className="mt-4 text-ash">
            This build keeps your progress in this browser, with no account and no server. Open the case file and start at
            the bridge.
          </p>
          <Link to="/hunt" className="btn btn-primary mt-8">Open the case file <ArrowRight size={16} /></Link>
        </div>
      </Page>
    );
  }

  if (!ready) {
    return <Page className="px-5 pt-32"><div className="flex min-h-[50vh] items-center justify-center"><Spinner label="Opening your file" /></div></Page>;
  }

  return (
    <Page className="px-5 pb-24 pt-32 md:px-10 md:pt-36">
      <div className="mx-auto grid max-w-5xl gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
        <div>
          <Wordmark className="text-[1.5rem]" />
          <h1 className="display mt-6">Enter the competition</h1>
          <p className="mt-5 max-w-md text-[1.05rem] leading-relaxed text-ash">
            {config.caseNumber} · {config.caseName}. Five stages, one hour, and three hints between you and the end of it.
          </p>
          <Steps active={!authed ? 1 : needsRegistration ? 2 : 3} />
        </div>
        <div>
          {!authed ? <AccountForm /> : needsRegistration ? <NameForm /> : <BeginPanel />}
        </div>
      </div>
    </Page>
  );
}

function Steps({ active }: { active: 1 | 2 | 3 }) {
  const steps = [
    { n: 1, t: 'Create an account', b: 'An email address and a password. This is what lets you sign back in on another device without losing the hour you have already spent.' },
    { n: 2, t: 'Name your team', b: 'Whatever you want to be called on the leaderboard. It has to be unique, and it cannot be changed afterwards.' },
    { n: 3, t: 'Begin', b: 'The clock starts when you press the button, and not a moment before. It runs on our servers for sixty minutes, whatever you do with the tab.' },
  ];
  return (
    <ol className="mt-10 space-y-0">
      {steps.map((s) => (
        <li key={s.n} className={cx('grid grid-cols-[2.5rem_1fr] gap-4 border-t border-line-soft py-5 first:border-t-0 first:pt-0', active < s.n && 'opacity-45')}>
          <span className={cx('font-mono text-sm', active === s.n ? 'text-signal' : active > s.n ? 'text-gold' : 'text-ash-dim')}>
            {String(s.n).padStart(2, '0')}
          </span>
          <div>
            <h2 className="text-[1.05rem] font-bold tracking-tight">{s.t}</h2>
            <p className="mt-1.5 max-w-[52ch] text-sm leading-relaxed text-ash">{s.b}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------- step one */

function AccountForm() {
  const { refresh } = useSession();
  const [mode, setMode] = useState<'register' | 'signin'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const r = mode === 'register' ? await signUp(email, password) : await signIn(email, password);
    setBusy(false);
    if (!r.ok) {
      setMessage(r.message ?? 'That did not work. Try again.');
      return;
    }
    await refresh();
  };

  return (
    <section className="panel p-6 md:p-8" aria-labelledby="account-title">
      <div className="flex gap-1 rounded-full border border-line p-1" role="tablist" aria-label="Account">
        {([['register', 'New team'], ['signin', 'Coming back']] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={mode === k}
            onClick={() => { setMode(k); setMessage(null); }}
            className={cx('flex-1 rounded-full px-4 py-2 text-[0.85rem] transition-colors', mode === k ? 'bg-paper text-void' : 'text-ash hover:text-paper')}
          >
            {label}
          </button>
        ))}
      </div>

      <h2 id="account-title" className="mt-6 font-display text-[1.7rem] leading-tight">
        {mode === 'register' ? 'Create your account' : 'Sign back in'}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ash">
        {mode === 'register'
          ? 'Creating an account does not start the clock. You will get one more screen before anything begins.'
          : 'Your hour, your solved stages and your hints are all waiting on our servers.'}
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <label className="block">
          <span className="mb-2 block eyebrow text-[0.62rem]">Email address</span>
          <input
            type="email"
            className="field"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            inputMode="email"
            required
            placeholder="you@example.com"
          />
        </label>
        <label className="block">
          <span className="mb-2 block eyebrow text-[0.62rem]">Password</span>
          <input
            type="password"
            className="field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            minLength={6}
            required
            placeholder={mode === 'register' ? 'At least six characters' : 'Your password'}
          />
        </label>
        <button className="btn btn-primary w-full" disabled={busy || !email || password.length < 6}>
          {busy ? <Spinner label="Working" /> : <><Mail size={16} /> {mode === 'register' ? 'Create account' : 'Sign in'}</>}
        </button>
      </form>

      {message && (
        <p className="mt-4 rounded-xl border border-refuse/40 bg-refuse/[0.06] p-3.5 text-sm leading-snug" role="alert">{message}</p>
      )}

      <p className="mt-6 flex items-start gap-2 text-[0.78rem] leading-snug text-ash-dim">
        <ShieldCheck size={14} className="mt-0.5 shrink-0" />
        Your email address is used to sign you in and nothing else. It never appears on the leaderboard.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------- step two */

function NameForm() {
  const { register, signOut } = useSession();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const r = await register(name);
    setBusy(false);
    if (!r.ok) setMessage(r.message ?? 'That name could not be used. Try another.');
  };

  return (
    <section className="panel p-6 md:p-8" aria-labelledby="name-title">
      <h2 id="name-title" className="font-display text-[1.7rem] leading-tight">Name your team</h2>
      <p className="mt-2 text-sm leading-relaxed text-ash">
        This is the name the leaderboard will carry, and the name the organisers will see when you ask them for a hint.
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <label className="block">
          <span className="mb-2 block eyebrow text-[0.62rem]">Team name</span>
          <input
            className="field field-lg"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            minLength={2}
            required
            placeholder="The Lanternbearers"
            autoComplete="off"
          />
          <span className="mt-1.5 block text-xs text-ash">Two to forty characters. It has to be unique.</span>
        </label>
        <button className="btn btn-primary w-full" disabled={busy || name.trim().length < 2}>
          {busy ? <Spinner label="Claiming" /> : <><UserRound size={16} /> Claim this name</>}
        </button>
      </form>
      {message && (
        <p className="mt-4 rounded-xl border border-refuse/40 bg-refuse/[0.06] p-3.5 text-sm leading-snug" role="alert">{message}</p>
      )}
      <button type="button" onClick={() => void signOut()} className="mt-6 inline-flex items-center gap-2 text-sm text-ash hover:text-paper">
        <LogOut size={14} /> Use a different account
      </button>
    </section>
  );
}

/* ----------------------------------------------------------- step three */

function BeginPanel() {
  const { team, startCompetition, status, signOut } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const duration = (status as { durationSeconds?: number } | null)?.durationSeconds ?? 3600;
  const allowance = (status as { hintAllowance?: number } | null)?.hintAllowance ?? 3;

  const begin = async () => {
    setBusy(true);
    setMessage(null);
    const r = await startCompetition();
    setBusy(false);
    if (!r.ok) { setMessage(r.message ?? 'The competition could not be opened. Try again.'); return; }
    navigate('/hunt', { replace: true });
  };

  return (
    <motion.section
      className="panel panel-ember p-6 md:p-8"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      aria-labelledby="begin-title"
    >
      <span className="eyebrow">Playing as</span>
      <div className="mt-1.5 font-display text-[1.9rem] leading-tight">{team?.teamName}</div>

      <h2 id="begin-title" className="mt-7 text-[1.05rem] font-bold tracking-tight">Before you press it</h2>
      <ul className="mt-3 space-y-2.5">
        {[
          `You get ${hms(duration * 1000)} for all five stages, and the clock does not stop.`,
          'It runs on our servers, so closing the tab, losing signal or changing device will not pause it or reset it.',
          `You get ${allowance} hints for the whole competition. An organiser writes each one by hand.`,
          'You can only begin once. There is no second attempt.',
        ].map((t) => (
          <li key={t} className="flex gap-3 text-[0.92rem] leading-snug text-paper/85">
            <span className="mt-[0.5em] h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />
            {t}
          </li>
        ))}
      </ul>

      <button type="button" className="btn btn-primary mt-8 w-full" onClick={begin} disabled={busy || status?.state !== 'live'}>
        {busy ? <Spinner label="Starting" /> : <><Timer size={17} /> Begin the competition</>}
      </button>
      {status?.state !== 'live' && (
        <p className="mt-3 text-center text-sm text-ash">
          {status?.state === 'paused' ? 'The competition is paused. It will reopen shortly.' : 'The competition has closed.'}
        </p>
      )}
      {message && (
        <p className="mt-4 rounded-xl border border-refuse/40 bg-refuse/[0.06] p-3.5 text-sm leading-snug" role="alert">{message}</p>
      )}
      <button type="button" onClick={() => void signOut()} className="mt-6 inline-flex items-center gap-2 text-sm text-ash hover:text-paper">
        <LogOut size={14} /> Sign out
      </button>
    </motion.section>
  );
}
