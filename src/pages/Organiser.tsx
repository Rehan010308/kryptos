/**
 * THE ORGANISER ENTRANCE.
 *
 * Which room opens depends on the backend this build was compiled against:
 *
 *   LIVE    Supabase. A real sign-in, then the server is asked whether this
 *           account holds an organiser role. A participant who signs in here
 *           gets a refusal, not a dashboard, and no amount of poking at the
 *           client changes that - the check happens inside an Edge Function.
 *   SCRIPT  The original Apps Script password dashboard, unchanged.
 *   TESTING No server to protect, so the panel opens directly.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, LogIn, LogOut, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { api, DEMO, LIVE } from '../lib/api';
import { currentSession, onAuthChange, signIn, signOut as authSignOut } from '../lib/auth';
import type { AdminHint, AdminOverview, AdminTeam, EventSettings, HuntMode, LogRow, OrganiserIdentity } from '../lib/types';
import { clockTime, csv, cx, dateTime, download, toLocalInput } from '../lib/util';
import { Sigil, Spinner, Wordmark } from '../components/Brand';
import { Page } from '../components/Layout';
import { TestControls } from '../components/TestPanel';

const LiveDashboard = lazy(() => import('./organiser/Dashboard'));

const KEY = 'mi-admin';
const readToken = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const writeToken = (t: string | null) => { try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* ignore */ } };

/** Keeps the control room out of search results. Not a security measure. */
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

export default function Organiser() {
  useNoIndex();
  return (
    <Page className="px-5 pb-24 pt-32 md:px-10 md:pt-36">
      {LIVE ? <LiveOrganiser /> : <ScriptOrganiser />}
    </Page>
  );
}

/* --------------------------------------------------- the real control room */

function LiveOrganiser() {
  const [state, setState] = useState<'checking' | 'out' | 'denied' | 'in'>('checking');
  const [who, setWho] = useState<OrganiserIdentity | null>(null);
  const [settings, setSettings] = useState<EventSettings | null>(null);

  const check = useCallback(async () => {
    const session = await currentSession();
    if (!session) { setState('out'); setWho(null); return; }
    const r = await api.organiserWhoami();
    if (r.ok) {
      setWho(r.organiser);
      setSettings(r.settings);
      setState('in');
    } else {
      // Signed in, but not an organiser. Said plainly, and the account stays
      // signed in so a participant who wandered here can simply go back.
      setState('denied');
    }
  }, []);

  useEffect(() => { void check(); }, [check]);
  useEffect(() => onAuthChange(() => { void check(); }), [check]);

  if (state === 'checking') {
    return <div className="flex min-h-[50vh] items-center justify-center"><Spinner label="Checking your credentials" /></div>;
  }
  if (state === 'in' && who && settings) {
    return (
      <Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center"><Spinner label="Opening the control room" /></div>}>
        <LiveDashboard who={who} settings={settings} onSignedOut={() => { setState('out'); setWho(null); }} />
      </Suspense>
    );
  }
  if (state === 'denied') return <AccessDenied onSignOut={async () => { await authSignOut(); setState('out'); }} />;
  return <OrganiserLogin onDone={check} />;
}

function OrganiserLogin({ onDone }: { onDone: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await signIn(email, password);
    if (!r.ok) {
      setBusy(false);
      setError(r.message ?? 'Signing in failed.');
      return;
    }
    await onDone();
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-md pt-6">
      <Sigil className="h-10 w-10" />
      <Wordmark className="mt-5 text-[1.1rem]" />
      <h1 className="mt-4 font-display text-[2.4rem] leading-tight">Organiser control room</h1>
      <p className="mt-3 text-ash">
        For the event team only. Organiser accounts are created by the event administrator, so there is no registration
        here, and a participant account signed in on this page will be refused.
      </p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <label className="block">
          <span className="mb-2 block eyebrow text-[0.62rem]">Email address</span>
          <input type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label className="block">
          <span className="mb-2 block eyebrow text-[0.62rem]">Password</span>
          <input type="password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        <button className="btn btn-primary w-full" disabled={busy || !email || !password}>
          {busy ? <Spinner label="Checking" /> : <><LogIn size={16} /> Enter</>}
        </button>
      </form>
      {error && <p className="mt-4 rounded-xl border border-refuse/40 bg-refuse/[0.07] p-3.5 text-sm" role="alert">{error}</p>}
    </div>
  );
}

function AccessDenied({ onSignOut }: { onSignOut: () => Promise<void> }) {
  return (
    <div className="mx-auto max-w-md pt-6 text-center">
      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-refuse/40">
        <ShieldAlert size={26} className="text-refuse" />
      </div>
      <h1 className="mt-7 font-display text-[2.1rem] leading-tight">Not an organiser account</h1>
      <p className="mt-3 text-ash">
        You are signed in, but this account does not hold an organiser role, so the control room has nothing to show you.
        If you are a participant, your competition is on the main site.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-ghost" onClick={() => void onSignOut()}><LogOut size={14} /> Sign out</button>
      </div>
    </div>
  );
}

/* ------------------------------------- the Apps Script / testing dashboard */

function ScriptOrganiser() {
  const [token, setToken] = useState<string | null>(readToken);
  // Local testing build: there is no server to protect, so the room opens directly.
  useEffect(() => {
    if (!DEMO || token) return;
    let alive = true;
    api.adminLogin('').then((r) => {
      if (alive && r.ok) { writeToken(r.token); setToken(r.token); }
    });
    return () => { alive = false; };
  }, [token]);
  const signOut = () => { writeToken(null); setToken(null); };
  return token
    ? <Dashboard token={token} onAuthLost={signOut} />
    : DEMO
      ? <div className="mx-auto max-w-md pt-10"><Spinner label="Opening the control room" /></div>
      : <AdminLogin onIn={(t) => { writeToken(t); setToken(t); }} />;
}

function AdminLogin({ onIn }: { onIn: (t: string) => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await api.adminLogin(pw);
    setBusy(false);
    if (r.ok) onIn(r.token);
    else setErr(r.message);
  };
  return (
    <div className="mx-auto max-w-md pt-10">
      <Sigil className="h-10 w-10" />
      <h1 className="mt-6 font-display text-[2.4rem] leading-tight">Organiser control room</h1>
      <p className="mt-3 text-ash">For the event team only. Participant logins do not work here.{DEMO && ' Testing password: demo-organiser'}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <label className="block">
          <span className="mb-2 block text-sm text-ash">Organiser password</span>
          <input type="password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        </label>
        <button className="btn btn-primary w-full" disabled={busy || !pw}>{busy ? <Spinner label="Checking" /> : 'Enter'}</button>
        {err && <p className="rounded-xl border border-refuse/40 bg-refuse/[0.07] p-3 text-sm" role="alert">{err}</p>}
      </form>
    </div>
  );
}

function Card({ title, children, actions, className }: { title: string; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-coal/60 p-5 md:p-6', className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[1.05rem] font-semibold tracking-tight">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Dashboard({ token, onAuthLost }: { token: string; onAuthLost: () => void }) {
  const [ov, setOv] = useState<AdminOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api.adminOverview(token);
    if (r.ok) { setOv(r); setErr(null); setRefreshedAt(new Date().toISOString()); }
    else { if (r.error === 'AUTH') onAuthLost(); setErr(r.message); }
  }, [token, onAuthLost]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!auto) return;
    const id = setInterval(() => document.visibilityState === 'visible' && void load(), 15000);
    return () => clearInterval(id);
  }, [auto, load]);

  if (!ov) return <div className="mx-auto max-w-[86rem]">{err ? <p className="text-refuse">{err}</p> : <Spinner label="Loading the control room" />}</div>;

  const reg = Math.max(1, ov.totals.registered);
  return (
    <div className="mx-auto max-w-[86rem] space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-[2.6rem] leading-none md:text-[3.2rem]">Control room</h1>
          <p className="mt-1 font-mono text-xs text-ash">Updated {clockTime(refreshedAt, false)}{auto ? ', refreshing every 15 s' : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-ash"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-[#e01f3d]" /> Auto-refresh</label>
          <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          {!DEMO && <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={onAuthLost}><LogOut size={15} /> Sign out</button>}
        </div>
      </div>
      {err && <p className="rounded-xl border border-refuse/40 bg-refuse/[0.07] p-3 text-sm">{err}</p>}

      {DEMO && (
        <Card title="Testing this device">
          <p className="mb-5 max-w-2xl text-sm text-ash">
            This build runs without a backend, so the hunt plays with no sign-in, no registration and no Team ID. These controls move
            the local player between stages and show what the answer validator returned. The same panel is available on every page with
            Ctrl+Shift+T.
          </p>
          <TestControls />
        </Card>
      )}

      <StatusControl token={token} ov={ov} onChange={load} />

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-6">
        {[
          ['Teams in play', ov.totals.registered],
          ['Active (15 min)', ov.totals.active],
          ['Crossed the bridge', ov.totals.started],
          ['Finished', ov.stageSolves['5']],
          ['Correct answers', ov.totals.correct],
          ['Wrong answers', ov.totals.incorrect],
        ].map(([k, v]) => (
          <div key={k as string} className="bg-void p-4">
            <div className="text-xs text-ash">{k}</div>
            <div className="mt-1 font-mono text-3xl tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card title="Stage completion">
          <ul className="space-y-4">
            {([['1', 'Stage 1, the bridge'], ['3', 'Stage 3, the message'], ['4', 'Stage 4, the hidden card'], ['5', 'Stage 5, the final answer']] as const).map(([k, label]) => {
              const n = ov.stageSolves[k];
              const ps = ov.perStage[k] ?? { correct: 0, incorrect: 0 };
              return (
                <li key={k}>
                  <div className="flex justify-between text-sm"><span>{label}</span><span className="font-mono tabular-nums">{n} of {ov.totals.registered} teams</span></div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-signal transition-all" style={{ width: `${(n / reg) * 100}%` }} /></div>
                  <div className="mt-1 font-mono text-[0.7rem] text-ash">{ps.incorrect} wrong attempts</div>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title="Podium">
          {ov.finishers.length === 0 ? <p className="text-sm text-ash">Nobody has finished yet.</p> : (
            <ol className="space-y-3">
              {ov.finishers.map((f) => (
                <li key={f.teamId} className="flex items-center gap-4 rounded-xl border border-line p-3">
                  <span className={cx('flex h-10 w-10 items-center justify-center rounded-full font-mono', f.rank === 1 ? 'bg-signal' : 'border border-signal')}>{f.rank}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{f.teamName}</div>
                    <div className="font-mono text-xs text-ash">{f.teamId}, {dateTime(f.at)} ({clockTime(f.at)})</div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-4 text-xs text-ash">Before announcing, check the winner's rows in the submission log below.</p>
        </Card>
      </div>

      <Card title="Live activity">
        <LogTable rows={ov.recent.slice(0, 15)} compact />
      </Card>

      <HintsManager token={token} hints={ov.hints} onChange={load} />
      <Teams token={token} />
      <Logs token={token} />

      <Card title="Configuration check">
        <ul className="space-y-2 text-sm">
          <li>
            Recording URL:{' '}
            {ov.settings.videoUrlSet
              ? <span className="text-emerald-400">set</span>
              : DEMO
                ? <span className="text-amber-200">none configured, so stage 2 plays the in-browser reconstruction (same clues, same timestamps).</span>
                : <span className="text-signal">not set. Add VIDEO_URL in Script Properties.</span>}
          </li>
          <li>
            Speaker click path:{' '}
            <span className="text-emerald-400">{ov.settings.speakerPath.length} cards configured</span>
            <span className="ml-2 text-ash">(the order itself is a puzzle solution and is not printed here)</span>
          </li>
          <li>Final attempts per team: {ov.settings.finalMaxTries}</li>
        </ul>
      </Card>
    </div>
  );
}

function StatusControl({ token, ov, onChange }: { token: string; ov: AdminOverview; onChange: () => void }) {
  const [launch, setLaunch] = useState(toLocalInput(ov.status.launchAt));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setLaunch(toLocalInput(ov.status.launchAt)); }, [ov.status.launchAt]);

  const set = async (mode: HuntMode, withLaunch = false) => {
    if ((mode === 'ENDED' || mode === 'PAUSED') && !window.confirm(`${mode === 'ENDED' ? 'End' : 'Pause'} the hunt for every team now?`)) return;
    setBusy(mode);
    const r = await api.adminSetStatus(token, mode, withLaunch && launch ? new Date(launch).toISOString() : undefined);
    setBusy(null);
    setMsg(r.ok ? `Saved. The hunt is now ${r.status.state}.` : r.message);
    onChange();
  };

  const modes: { m: HuntMode; label: string; help: string }[] = [
    { m: 'AUTO', label: 'Scheduled', help: 'Opens by itself at the launch time' },
    { m: 'LIVE', label: 'Live now', help: 'Open immediately, ignoring the launch time' },
    { m: 'PAUSED', label: 'Paused', help: 'Pages stay visible, submissions are refused' },
    { m: 'ENDED', label: 'Ended', help: 'Submissions closed, leaderboard final' },
  ];
  return (
    <Card title="Event launch status" actions={<span className={cx('rounded-full px-3 py-1 font-mono text-xs', ov.status.state === 'live' ? 'bg-signal text-void' : 'border border-line text-ash')}>{ov.status.state.toUpperCase()}</span>}>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {modes.map(({ m, label, help }) => (
          <button key={m} type="button" onClick={() => void set(m)} disabled={!!busy} className={cx('rounded-xl border p-4 text-left transition-colors', ov.status.mode === m ? 'border-signal bg-signal/10' : 'border-line hover:border-ash')}>
            <div className="font-semibold">{busy === m ? 'Saving…' : label}</div>
            <div className="mt-1 text-xs text-ash">{help}</div>
          </button>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs text-ash">Launch time (your local time)</span>
          <input type="datetime-local" className="field py-2" value={launch} onChange={(e) => setLaunch(e.target.value)} />
        </label>
        <button type="button" className="btn btn-ghost min-h-11" onClick={() => void set('AUTO', true)} disabled={!!busy}>Save launch time and schedule</button>
      </div>
      {msg && <p className="mt-3 text-sm text-ash" role="status">{msg}</p>}
    </Card>
  );
}

function HintsManager({ token, hints, onChange }: { token: string; hints: AdminHint[]; onChange: () => void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (h: AdminHint, mode: AdminHint['mode']) => {
    setBusy(h.id);
    const text = drafts[h.id];
    await api.adminSetHint(token, h.id, mode, text != null && text !== h.text ? text : undefined);
    setBusy(null);
    setDrafts((d) => { const n = { ...d }; delete n[h.id]; return n; });
    onChange();
  };
  const stages = [1, 3, 4, 5];
  return (
    <Card title="Hints">
      <p className="mb-4 text-sm text-ash">Scheduled hints release at a fixed time after the stage first opened for any team. Release early, hide or rewrite any of them here. Changes reach players within a minute.</p>
      <div className="space-y-6">
        {stages.map((s) => (
          <div key={s}>
            <h3 className="mb-2 font-mono text-sm text-signal">Stage {String(s).padStart(2, '0')}</h3>
            <ul className="space-y-2">
              {hints.filter((h) => h.stage === s).map((h) => (
                <li key={h.id} className="grid gap-3 rounded-xl border border-line p-3 md:grid-cols-[3rem_1fr_15rem]">
                  <span className="font-mono text-sm text-ash">H{h.level}</span>
                  <textarea
                    className="field min-h-[3rem] py-2 font-sans text-sm"
                    value={drafts[h.id] ?? h.text}
                    onChange={(e) => setDrafts((d) => ({ ...d, [h.id]: e.target.value }))}
                    rows={2}
                    aria-label={`Text of stage ${s} hint ${h.level}`}
                  />
                  <div className="space-y-2">
                    <div className="text-xs">
                      {h.released ? <span className="text-emerald-400">Visible to teams</span> : h.mode === 'hidden' ? <span className="text-ash">Hidden</span> : <span className="text-ash">{h.releaseAt ? `Auto at ${clockTime(h.releaseAt, false)}` : `Auto, ${h.minutes} min after the stage opens`}</span>}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['auto', 'released', 'hidden'] as const).map((m) => (
                        <button key={m} type="button" disabled={busy === h.id} onClick={() => void save(h, m)} className={cx('rounded-full border px-3 py-1 text-xs', h.mode === m ? 'border-signal bg-signal/15' : 'border-line hover:border-ash')}>
                          {m === 'auto' ? 'Scheduled' : m === 'released' ? 'Release now' : 'Hide'}
                        </button>
                      ))}
                    </div>
                    {drafts[h.id] != null && drafts[h.id] !== h.text && <button type="button" className="text-xs underline" onClick={() => void save(h, h.mode)}>Save new text</button>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Teams({ token }: { token: string }) {
  const [teams, setTeams] = useState<AdminTeam[] | null>(null);
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    const r = await api.adminTeams(token);
    if (r.ok) setTeams(r.teams);
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => (teams ?? []).filter((t) => !q || t.teamId.toLowerCase().includes(q.toLowerCase()) || t.teamName.toLowerCase().includes(q.toLowerCase())), [teams, q]);
  const exportCsv = () => {
    if (!teams) return;
    download('missing-idea-results.csv', csv(teams.slice().sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9)).map((t) => ({
      Rank: t.rank ?? '', TeamID: t.teamId, TeamName: t.teamName, S1: t.s1, S3: t.s3, S4: t.s4, S5: t.s5, FinalTries: t.finalTries,
    }))));
  };
  return (
    <Card title="Teams" actions={
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} />
        <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={() => void load()}><RefreshCw size={14} /></button>
        <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={exportCsv} disabled={!teams}><Download size={14} /> Results CSV</button>
      </div>
    }>
      {!teams ? <Spinner /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-ash"><tr>{['Team ID', 'Team', 'Stage 1', 'Stage 3', 'Stage 4', 'Finished', 'Final tries', 'Rank'].map((h) => <th key={h} className="pb-2 pr-4 font-normal">{h}</th>)}</tr></thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.teamId} className="border-t border-line">
                  <td className="py-2 pr-4 font-mono">{t.teamId}</td>
                  <td className="py-2 pr-4">{t.teamName}</td>
                  {[t.s1, t.s3, t.s4, t.s5].map((v, i) => <td key={i} className="py-2 pr-4 font-mono text-xs">{v ? clockTime(v, i === 3) : <span className="text-[#555]">–</span>}</td>)}
                  <td className="py-2 pr-4 font-mono">{t.finalTries}</td>
                  <td className="py-2 pr-4 font-mono">{t.rank ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <p className="py-4 text-sm text-ash">No team matches “{q}”.</p>}
        </div>
      )}
    </Card>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative block">
      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ash" />
      <input className="field w-56 py-2 pl-8 font-sans text-sm" placeholder="Team ID or name" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Search by Team ID or team name" />
    </label>
  );
}

function Logs({ token }: { token: string }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; rows: LogRow[] } | null>(null);
  const [exporting, setExporting] = useState(false);
  const PER = 100;
  useEffect(() => {
    const id = setTimeout(() => { setQuery(q); setPage(0); }, 350);
    return () => clearTimeout(id);
  }, [q]);
  const load = useCallback(async () => {
    const r = await api.adminLogs(token, query, page * PER, PER);
    if (r.ok) setData(r);
  }, [token, query, page]);
  useEffect(() => { void load(); }, [load]);
  const exportAll = async () => {
    setExporting(true);
    const r = await api.adminLogs(token, query, 0, 20000);
    setExporting(false);
    if (r.ok) download('missing-idea-submissions.csv', csv(r.rows.map((l) => ({ Time: l.time, TeamID: l.teamId, TeamName: l.teamName ?? '', Stage: l.stage, Answer: l.answer, Timestamp: l.timestamp, Correct: l.correct }))));
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / PER)) : 1;
  return (
    <Card title="Submission log" actions={
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} />
        <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={() => void load()}><RefreshCw size={14} /></button>
        <button type="button" className="btn btn-ghost min-h-10 px-4 py-2 text-sm" onClick={() => void exportAll()} disabled={exporting}><Download size={14} /> {exporting ? 'Preparing…' : 'Log CSV'}</button>
      </div>
    }>
      {!data ? <Spinner /> : (
        <>
          <LogTable rows={data.rows} />
          <div className="mt-4 flex items-center justify-between text-sm text-ash">
            <span>{data.total} submissions{query ? ` matching “${query}”` : ''}</span>
            <div className="flex items-center gap-2">
              <button type="button" className="rounded-full border border-line px-3 py-1 disabled:opacity-40" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Newer</button>
              <span className="font-mono">{page + 1}/{pages}</span>
              <button type="button" className="rounded-full border border-line px-3 py-1 disabled:opacity-40" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Older</button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

function LogTable({ rows, compact }: { rows: LogRow[]; compact?: boolean }) {
  if (!rows.length) return <p className="text-sm text-ash">No submissions yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-ash"><tr>{['Time', 'Team', 'Stage', 'Answer', compact ? null : 'Timestamp', 'Result'].filter(Boolean).map((h) => <th key={h!} className="pb-2 pr-4 font-normal">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={i} className="border-t border-line align-top">
              <td className="py-2 pr-4 font-mono text-xs">{clockTime(l.time, false)}</td>
              <td className="py-2 pr-4"><span className="font-mono text-xs text-ash">{l.teamId}</span> {l.teamName}</td>
              <td className="py-2 pr-4 font-mono">{l.stage}</td>
              <td className="max-w-[18rem] break-words py-2 pr-4 font-mono text-xs">{l.answer}</td>
              {!compact && <td className="py-2 pr-4 font-mono text-xs">{l.timestamp}</td>}
              <td className="py-2 pr-4">
                <span className={cx('rounded-full px-2 py-0.5 font-mono text-[0.7rem]', l.correct === 'TRUE' ? 'bg-emerald-500/15 text-emerald-300' : l.correct === 'FALSE' ? 'bg-refuse/15 text-refuse' : 'bg-line text-ash')}>{l.correct}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
