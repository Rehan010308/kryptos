import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Menu, Volume2, VolumeX, X } from 'lucide-react';
import { config } from '../config';
import { DEMO } from '../lib/api';
import { stageDone, useSession } from '../lib/session';
import { sound } from '../lib/sound';
import { music } from '../lib/music';
import type { TeamState } from '../lib/types';
import { cx } from '../lib/util';
import { Sigil, Wordmark } from './Brand';
import { CompetitionClock } from './Competition';

/**
 * The sound control: one button that mutes the score, and a panel behind it
 * holding the score's volume and the interface clicks as a separate switch.
 *
 * The recording's own volume is deliberately not in here. It belongs to the
 * player, which has its own control, and the score ducks underneath it on its
 * own so the two never need to be balanced by hand.
 */
export function SoundToggle({ className }: { className?: string }) {
  const [musicOn, setMusicOn] = useState(music.enabled);
  const [vol, setVol] = useState(music.volume);
  const [fx, setFx] = useState(sound.enabled);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => music.subscribe(() => { setMusicOn(music.enabled); setVol(music.volume); }), []);
  useEffect(() => { const un = sound.subscribe(setFx); return () => { un(); }; }, []);

  // click away, or escape, closes it
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div ref={wrap} className={cx('relative', className)}>
      <button
        type="button"
        onClick={() => { music.setEnabled(!musicOn); setOpen(true); }}
        onContextMenu={(e) => { e.preventDefault(); setOpen((o) => !o); }}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-ash transition-colors hover:border-signal/50 hover:text-paper"
        aria-pressed={musicOn}
        aria-label={musicOn ? 'Mute the soundtrack' : 'Unmute the soundtrack'}
        title={musicOn ? 'Sound on' : 'Sound off'}
      >
        {musicOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
      </button>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="absolute -bottom-0.5 -right-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/10 bg-void text-ash transition-colors hover:border-signal/50 hover:text-paper"
        aria-label="Sound settings"
        aria-expanded={open}
      >
        <ChevronDown size={10} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="panel absolute right-0 top-12 z-50 w-64 p-4"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            role="group"
            aria-label="Sound settings"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="eyebrow text-[0.58rem]">Soundtrack</span>
              <button
                type="button"
                onClick={() => music.setEnabled(!musicOn)}
                className={cx('rounded-full border px-2.5 py-0.5 font-mono text-[0.6rem] transition-colors', musicOn ? 'border-signal/50 text-signal-soft' : 'border-line text-ash')}
              >
                {musicOn ? 'ON' : 'OFF'}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(vol * 100)}
              onChange={(e) => music.setVolume(Number(e.target.value) / 100)}
              disabled={!musicOn}
              className="mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-full accent-[#e01f3d] disabled:opacity-40"
              style={{ background: `linear-gradient(to right, var(--color-signal) ${vol * 100}%, rgba(246,239,232,0.1) ${vol * 100}%)` }}
              aria-label="Soundtrack volume"
            />
            <p className="mt-2 text-[0.68rem] leading-snug text-ash-dim">
              The score steps back on its own while the recording is playing.
            </p>

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-line-soft pt-3">
              <span className="eyebrow text-[0.58rem]">Interface clicks</span>
              <button
                type="button"
                onClick={() => sound.setEnabled(!fx)}
                className={cx('rounded-full border px-2.5 py-0.5 font-mono text-[0.6rem] transition-colors', fx ? 'border-signal/50 text-signal-soft' : 'border-line text-ash')}
              >
                {fx ? 'ON' : 'OFF'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Five tiny marks: solved stages take the metal. */
function StageDots({ team }: { team: TeamState }) {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {[1, 2, 3, 4, 5].map((s) => (
        <span key={s} className={cx('h-1 w-1 rounded-full transition-colors', stageDone(team, s) ? 'bg-gold shadow-[0_0_8px_var(--color-gold-glow)]' : team.unlocked.includes(s) ? 'bg-ash/70' : 'bg-paper/15')} />
      ))}
    </span>
  );
}

const ALL_LINKS = [
  { to: '/hunt', label: 'The hunt', end: true, needs: 0 },
  { to: '/hunt/recording', label: 'Evidence', needs: 2 },
  { to: '/speakers', label: 'Speakers', needs: 4 },
  { to: '/hunt/leaderboard', label: 'Leaderboard', needs: 0 },
];

export function Nav() {
  const { team, live, authed } = useSession();
  // Never advertise a door the player cannot open yet. In the competition,
  // somebody who has not started yet needs the entry page more than anything
  // else, so it takes the first slot until they have.
  const links = [
    ...(live && (!authed || !team?.competition) ? [{ to: '/join', label: 'Enter', end: true, needs: 0 }] : []),
    ...ALL_LINKS.filter((l) => !l.needs || !!team?.unlocked.includes(l.needs)),
  ];
  const [open, setOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const navigate = useNavigate();
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const goSession = () => navigate('/hunt', { state: { scrollTo: 'session' } });

  return (
    <header
      className={cx(
        'fixed inset-x-0 top-0 z-50 transition-all duration-700',
        solid ? 'border-b border-white/[0.07] bg-void/70 backdrop-blur-2xl' : 'border-b border-transparent',
      )}
    >
      <div className="mx-auto flex max-w-[86rem] items-center justify-between gap-4 px-5 py-4 md:px-10">
        <Link to="/hunt" className="group flex items-center gap-3" aria-label={`${config.brandPlain}, home`}>
          <Sigil className="h-[1.05rem] w-[1.05rem] transition-opacity duration-500 group-hover:opacity-70" strokeWidth={5} />
          <Wordmark className="text-[1.02rem]" />
        </Link>

        <nav className="hidden items-center gap-7 lg:flex" aria-label="Main">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) => cx('relative py-1 text-[0.875rem] transition-colors duration-300', isActive ? 'text-paper' : 'text-ash hover:text-paper')}
            >
              {({ isActive }) => (
                <span className="relative">
                  {l.label}
                  {isActive && <motion.span layoutId="nav-underline" className="absolute -bottom-1.5 left-0 right-0 h-px bg-signal/80" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <CompetitionClock className="hidden sm:inline-flex" />
          {team && (
            <button
              type="button"
              onClick={goSession}
              className="hidden items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.03] py-1.5 pl-4 pr-3.5 text-[0.82rem] text-paper/90 backdrop-blur transition-colors hover:border-white/25 md:flex"
              title="Your session and progress"
            >
              <span className="max-w-[12rem] truncate">{team.teamName}</span>
              <StageDots team={team} />
            </button>
          )}
          <SoundToggle />
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-ash transition-colors hover:border-white/35 hover:text-paper lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
          >
            <Menu size={17} />
          </button>
        </div>
      </div>

      <div className="flex justify-center pb-2 sm:hidden">
        <CompetitionClock compact />
      </div>

      {/* The header carries a backdrop filter, which would make it the containing
          block for any fixed child, so the menu is portalled to the body. */}
      {createPortal(
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[55] flex flex-col bg-void px-6 pb-10 pt-4 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
          >
            <div className="flex items-center justify-between">
              <Wordmark className="text-[1.02rem]" />
              <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-ash" onClick={() => setOpen(false)} aria-label="Close menu">
                <X size={17} />
              </button>
            </div>
            <nav className="mt-16 flex flex-col" aria-label="Mobile">
              {links.map((l, i) => (
                <motion.div key={l.to} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 * i, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
                  <NavLink to={l.to} end={l.end} className={({ isActive }) => cx('block border-b border-white/[0.06] py-5 font-display text-[2.1rem] leading-none transition-colors', isActive ? 'text-paper' : 'text-ash')}>
                    {l.label}
                  </NavLink>
                </motion.div>
              ))}
            </nav>
            <div className="mt-auto">
              {team && (
                <div className="panel-flush flex items-center justify-between gap-4 p-4">
                  <div className="min-w-0">
                    <div className="eyebrow">Playing as</div>
                    <div className="mt-1 truncate font-medium">{team.teamName}</div>
                  </div>
                  <button type="button" className="btn btn-ghost min-h-10 shrink-0 px-4 py-2 text-sm" onClick={goSession}>Session</button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}
    </header>
  );
}

export function StatusRibbon() {
  const { status, statusError } = useSession();
  let text = '';
  if (DEMO && status?.state === 'paused') text = 'Testing mode — the hunt is PAUSED, so submissions are refused. Change it in the organiser panel.';
  else if (DEMO && status?.state === 'ended') text = 'Testing mode — the hunt is set to ENDED. Change it in the organiser panel.';
  else if (DEMO) text = 'Testing mode — no sign-in, no server. Answers are validated in this browser and your progress is saved here.';
  else if (statusError) text = 'We cannot reach the server right now. Retrying automatically.';
  else if (status?.state === 'paused') text = 'The competition is paused by the organisers. Submissions will reopen shortly.';
  else if (status?.state === 'ended') text = 'The competition has ended. The leaderboard is final.';
  if (!text) return null;
  return (
    <div
      className="fixed inset-x-0 top-[3.55rem] z-40 flex items-center justify-center gap-2.5 border-y border-white/[0.06] bg-white/[0.025] px-5 py-1.5 text-center text-[0.68rem] leading-snug text-ash backdrop-blur-xl md:text-[0.72rem]"
      role="status"
    >
      <span className="hidden h-1 w-1 shrink-0 rounded-full bg-signal/80 sm:block" />
      <span>{text}</span>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="relative z-10 border-t border-white/[0.07] bg-void">
      <div className="mx-auto grid max-w-[86rem] gap-12 px-5 py-20 md:grid-cols-[1.5fr_1fr_1fr] md:px-10">
        <div>
          <Wordmark className="text-[1.6rem]" />
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-ash">{config.caseNumber} · {config.caseName}. {config.licenseLine}</p>
          <p className="mt-6 text-sm text-ash">
            Questions during the event: <a className="link" href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
          </p>
        </div>
        <div>
          <h2 className="eyebrow">Organising team</h2>
          <ul className="mt-5 space-y-2.5 text-sm text-ash">
            {config.organisingTeam.map((p, i) => (
              <li key={i}><span className="text-paper">{p.name}</span>, {p.role}</li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="eyebrow">Elsewhere</h2>
          <ul className="mt-5 space-y-2.5 text-sm text-ash">
            <li><Link className="transition-colors hover:text-paper" to="/speakers">The speaker lineup</Link></li>
            <li><Link className="transition-colors hover:text-paper" to="/hunt/leaderboard">Live leaderboard</Link></li>
            <li><a className="transition-colors hover:text-paper" href={config.talksUrl} target="_blank" rel="noreferrer">Talks on ted.com</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-[86rem] flex-col gap-2 px-5 py-6 text-xs text-ash-dim md:flex-row md:items-center md:justify-between md:px-10">
          <span>© {new Date().getFullYear()} {config.copyrightHolder}. All rights reserved.</span>
          <span className="tracking-[0.12em]">The Curator is watching.</span>
        </div>
      </div>
    </footer>
  );
}

/** Wraps each page: a soft rise in, a fade out. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.main
      id="main"
      className={cx('relative z-10', className)}
      initial={{ opacity: 0, y: 14, scale: 0.994, filter: 'blur(10px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -10, scale: 0.997, filter: 'blur(6px)' }}
      transition={{ duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
    >
      <span className="page-scan" aria-hidden />
      {children}
    </motion.main>
  );
}

export function SkipLink() {
  return (
    <a href="#main" className="sr-only z-[80] rounded-full bg-paper px-4 py-2 text-void focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
      Skip to content
    </a>
  );
}
