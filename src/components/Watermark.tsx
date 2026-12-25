/**
 * FORENSIC WATERMARK.
 *
 * A line of text burned over the recording, unique to the participant who is
 * watching it: their team name, a short form of their session id, and the event
 * code. It drifts between a handful of anchor points every twenty seconds so
 * that no single crop of the frame is free of it for long, and so that a leaked
 * copy carries, in several places, the identity of the account it was played
 * under.
 *
 * What this is honestly for: if a recording of the recording turns up
 * somewhere, it can be traced back to one account. It is not, and cannot be, a
 * way to stop someone pointing a phone at the screen — nothing in a browser
 * can do that, and this file does not pretend to. It raises the cost and
 * removes the anonymity, which is the whole of what is achievable here.
 *
 * The anchors deliberately avoid the middle of the frame, where the browser
 * window and the four cards the Curator opens are, and the vertical band where
 * the note is stuck to the bezel. A clue the player cannot read is a bug.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSession } from '../lib/session';
import { config } from '../config';
import { cx } from '../lib/util';

/** Edge positions only. The centre of the frame is where the evidence is. */
const ANCHORS = [
  'left-[3%] top-[6%]',
  'right-[3%] top-[6%]',
  'right-[4%] bottom-[8%]',
  'left-[4%] bottom-[8%]',
  'left-[3%] top-1/2 -translate-y-1/2',
  'right-[3%] top-1/2 -translate-y-1/2',
] as const;

const MOVE_EVERY_MS = 20000;

export function ForensicWatermark({ className }: { className?: string }) {
  const { team } = useSession();
  const [slot, setSlot] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSlot((s) => (s + 1) % ANCHORS.length), MOVE_EVERY_MS);
    return () => clearInterval(id);
  }, []);

  const mark = useMemo(() => {
    const name = (team?.teamName ?? 'UNIDENTIFIED').toUpperCase().slice(0, 28);
    // A short form of the session id is enough to identify the attempt without
    // putting a full uuid on screen.
    const ref = (team?.competition?.sessionId ?? team?.teamId ?? '')
      .replace(/-/g, '')
      .slice(0, 8)
      .toUpperCase();
    return [config.brandPlain, name, ref].filter(Boolean).join(' · ');
  }, [team?.teamName, team?.competition?.sessionId, team?.teamId]);

  // Two layers: a faint standing mark in the corner the viewer learns to ignore,
  // and the drifting one. Together they survive most casual cropping.
  return (
    <div className={cx('pointer-events-none absolute inset-0 select-none overflow-hidden', className)} aria-hidden>
      <span
        className={cx(
          'absolute whitespace-nowrap font-mono text-[0.58rem] uppercase tracking-[0.22em] text-paper/[0.17] transition-all duration-[2500ms] ease-in-out md:text-[0.66rem]',
          ANCHORS[slot],
        )}
        style={{ textShadow: '0 1px 2px rgba(0,0,0,0.65)' }}
      >
        {mark}
      </span>
      <span
        className="absolute bottom-[3%] left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[0.5rem] uppercase tracking-[0.3em] text-paper/[0.1] md:text-[0.56rem]"
        style={{ textShadow: '0 1px 2px rgba(0,0,0,0.6)' }}
      >
        {mark}
      </span>
    </div>
  );
}
