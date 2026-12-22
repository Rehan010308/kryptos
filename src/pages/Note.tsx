/**
 * THE CASE NOTES — the short pages between the stages.
 *
 * A stage used to end with an overlay and a button to somewhere else, which
 * read as five puzzles wired together. These pages replace that: each one is
 * a single page from the same case file, and each one answers the only three
 * questions a player should ever have at a hand-off —
 *
 *   what did I just find, why does it matter, and where do I go now.
 *
 * They are deliberately short. The Curator's own words come from the server's
 * reply to the answer that was just accepted, so the voice is the same voice
 * that has been talking all along; the framing around it is the case file's.
 *
 * Nothing on these pages is an answer, and nothing on them explains a
 * deduction. A note that is reloaded without its reply still reads correctly:
 * the framing stands on its own.
 */
import { useEffect } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { CASE_NOTES } from '../config';
import { useSession } from '../lib/session';
import { music } from '../lib/music';
import { Sigil, SplitText } from '../components/Brand';
import { CuratorReply } from '../components/HuntUI';
import { Page } from '../components/Layout';

export default function Note() {
  const { n } = useParams();
  const loc = useLocation();
  const { team } = useSession();
  const reduce = useReducedMotion();
  const note = CASE_NOTES[Number(n)];

  useEffect(() => { window.scrollTo(0, 0); }, [n]);
  // a discovery is the one moment the score is allowed to lift
  useEffect(() => { music.accent(); }, [n]);

  if (!note) return <Navigate to="/hunt" replace />;

  // The Curator's reply travels with the navigation; a reload loses it, and
  // the page is written so that it still makes sense without it.
  const lines = (loc.state as { lines?: string[] } | null)?.lines ?? null;
  const d = (s: number) => (reduce ? 0 : s);

  return (
    <Page className="relative px-5 pb-24 pt-32 md:px-10 md:pt-40" data-stage={note.stage}>
      <div className="accent-pool pointer-events-none absolute left-1/2 top-[18%] h-[46vmin] w-[46vmin] -translate-x-1/2 opacity-70" aria-hidden />

      <article className="relative mx-auto max-w-2xl">
        <motion.header
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: d(0.7), ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="flex items-center gap-4">
            <Sigil className="h-4 w-4" />
            <span className="eyebrow text-[0.62rem]">{note.kicker}</span>
            <span className="accent-rule hidden flex-1 sm:block" />
          </div>
          <SplitText as="h1" text={note.title} className="display mt-6" delay={0.18} key={note.title} />
        </motion.header>

        {lines && (
          <motion.div
            className="mt-9"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: d(0.8), delay: d(0.25) }}
          >
            <CuratorReply lines={lines} tone="right" instant />
          </motion.div>
        )}

        <motion.div
          className="mt-9 space-y-5 text-[1.04rem] leading-relaxed text-paper/85"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: d(0.8), delay: d(lines ? 0.45 : 0.2) }}
        >
          {note.body.map((para, i) => <p key={i}>{para}</p>)}
        </motion.div>

        <motion.div
          className="mt-11 flex flex-wrap items-center gap-4"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: d(0.7), delay: d(lines ? 0.65 : 0.4) }}
        >
          <Link to={note.to} className="btn btn-primary">
            {note.cta} <ArrowRight size={16} />
          </Link>
          {note.aside && <span className="text-sm text-ash">{note.aside}</span>}
        </motion.div>

        <motion.footer
          className="mt-16 flex items-center gap-4 border-t border-line-soft pt-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: d(0.6), delay: d(0.8) }}
        >
          <span className="eyebrow text-[0.56rem] text-ash-dim">Case file 001 · note {String(note.index).padStart(2, '0')} of 03</span>
          <span className="rule flex-1" />
          {team && <span className="font-mono text-[0.62rem] text-ash-dim">{team.teamName}</span>}
        </motion.footer>
      </article>
    </Page>
  );
}
