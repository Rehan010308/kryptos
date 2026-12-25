/**
 * The evidence player.
 *
 * A real <video> element wrapped in the case-file chrome, with everything an
 * investigator needs: play/pause, replay, accurate seeking, ±1 frame and ±5 s
 * stepping, speed, fullscreen, keyboard shortcuts and a progress bar that is
 * usable with a thumb. It is deliberately never autoplaying and never muted
 * behind the player's back.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX,
} from 'lucide-react';
import { cx, timecode } from '../lib/util';
import { music } from '../lib/music';
import { Sigil, Spinner } from './Brand';
import { ForensicWatermark } from './Watermark';

export const FRAME = 1 / 30;

/**
 * A note on what the protections below can and cannot do.
 *
 * They remove the easy paths: no download button, no native context menu, no
 * picture-in-picture, no file path printed anywhere in the interface, and — when
 * the recording is served from a private Storage bucket — a URL that expires in
 * two hours and is only ever handed to a participant who has crossed the bridge.
 *
 * They do not, and cannot, stop a screen recorder or a phone pointed at the
 * monitor. The browser has no mechanism for that. What covers the gap is the
 * design of the puzzle: the recording alone is not enough to finish, because
 * the shift it uses comes off the bridge, the order it needs comes off the
 * cursor, and the final moment has to be worked out from three numbers
 * collected in three different stages. And every frame carries the watermark of
 * whoever it was played for.
 */

type Source = { kind: 'youtube'; id: string } | { kind: 'drive'; id: string } | { kind: 'file'; url: string } | { kind: 'none' };

export function parseVideo(url: string): Source {
  const u = (url || '').trim();
  if (!u) return { kind: 'none' };
  const yt = u.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  if (yt) return { kind: 'youtube', id: yt[1] };
  const drive = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/);
  if (drive) return { kind: 'drive', id: drive[1] };
  return { kind: 'file', url: u };
}

const SPEEDS = [0.25, 0.5, 1, 1.5];

/** Whatever happens, the score comes back when this player goes away. */
function useUnduckOnUnmount() {
  useEffect(() => () => { music.duck(1); }, []);
}

export function EvidencePlayer({
  src, poster, label = 'curator-laptop', onTimeUpdate,
}: {
  src: string;
  poster?: string;
  label?: string;
  onTimeUpdate?: (t: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [muted, setMuted] = useState(false);
  useUnduckOnUnmount();
  const [rate, setRate] = useState(1);
  const [full, setFull] = useState(false);
  const [plays, setPlays] = useState(0);
  const reduce = useReducedMotion();

  /*
   * The page passes onTimeUpdate as an inline arrow, so holding it in a ref is
   * what stops the animation loop below from being cancelled and restarted on
   * every render of the page — which, with the competition clock ticking, is
   * once a second.
   */
  const onTime = useRef(onTimeUpdate);
  onTime.current = onTimeUpdate;

  /* keep the clock smooth while playing, without a timer when paused */
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let raf = 0;
    const tick = () => {
      setT(v.currentTime);
      onTime.current?.(v.currentTime);
      raf = requestAnimationFrame(tick);
    };
    if (playing) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const seek = useCallback((to: number) => {
    const v = video.current;
    if (!v || !isFinite(v.duration)) return;
    v.currentTime = Math.min(v.duration, Math.max(0, to));
    setT(v.currentTime);
    onTime.current?.(v.currentTime);
  }, []);

  const step = useCallback((d: number) => {
    const v = video.current;
    if (!v) return;
    v.pause();
    seek(v.currentTime + d);
  }, [seek]);

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play(); else v.pause();
  }, []);

  const replay = useCallback(() => {
    seek(0);
    void video.current?.play();
  }, [seek]);

  /* keyboard, only while the player has focus inside it */
  useEffect(() => {
    const el = shell.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (!el.contains(document.activeElement) && document.activeElement !== document.body) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const map: Record<string, () => void> = {
        ' ': toggle,
        k: toggle,
        ArrowLeft: () => step(-5),
        ArrowRight: () => step(5),
        ',': () => step(-FRAME),
        '.': () => step(FRAME),
        j: () => step(-10),
        l: () => step(10),
        f: () => void toggleFull(),
        m: () => setMuted((m) => !m),
      };
      const fn = map[e.key];
      if (fn) { e.preventDefault(); fn(); }
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggle, step]);

  const toggleFull = useCallback(async () => {
    const el = shell.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch { /* fullscreen refused: not worth interrupting the player */ }
  }, []);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const v = video.current;
    if (v) { v.muted = muted; v.playbackRate = rate; }
  }, [muted, rate]);

  const pct = duration ? (t / duration) * 100 : 0;
  const bufPct = duration ? (buffered / duration) * 100 : 0;

  if (failed) {
    return (
      <div className="panel flex aspect-video flex-col items-center justify-center gap-4 p-6 text-center">
        <Sigil className="h-12 w-12 opacity-80" />
        <p className="max-w-md font-mono text-sm text-ash">
          The recording could not be recovered. Reload the page, and tell the organisers if it happens again.
        </p>
      </div>
    );
  }

  return (
    <div ref={shell} className={cx('relative', full && 'flex h-screen w-screen flex-col justify-center bg-black')} tabIndex={-1}>
      {/* The capture carries its own REC badge, so the chrome only labels the source. */}
      <div className="panel panel-live relative overflow-hidden rounded-2xl">
        <div className="pointer-events-none absolute right-4 top-3 z-20 font-mono text-[0.66rem] uppercase tracking-[0.22em] text-paper/45">
          {label}
        </div>
        <div className="relative aspect-video w-full bg-black">
          <video
            ref={video}
            src={src}
            poster={poster}
            className="absolute inset-0 h-full w-full"
            playsInline
            preload="metadata"
            controlsList="nodownload noplaybackrate noremoteplayback"
            disablePictureInPicture
            disableRemotePlayback
            // Right-clicking a <video> offers "Save video as" in most browsers.
            // The custom controls below cover everything the native menu does
            // that a player actually needs, so nothing is lost by refusing it.
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => {
              setDuration(e.currentTarget.duration);
              setReady(true);
              // a recovered laptop recording, not a trailer: start it low
              e.currentTarget.volume = 0.55;
            }}
            // the score gets out of the recording's way, and comes back after
            onPlay={() => { setPlaying(true); setPlays((p) => p + 1); music.duck(0.12); }}
            onPause={() => { setPlaying(false); music.duck(1); }}
            onEnded={() => { setPlaying(false); music.duck(1); }}
            onTimeUpdate={(e) => { if (!playing) { setT(e.currentTarget.currentTime); onTimeUpdate?.(e.currentTarget.currentTime); } }}
            onProgress={(e) => {
              const v = e.currentTarget;
              if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1));
            }}
            onError={() => setFailed(true)}
            onClick={toggle}
          />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/70">
              <Spinner label="Recovering the file" />
            </div>
          )}
          {ready && !playing && t === 0 && (
            <button
              type="button"
              onClick={toggle}
              className="absolute inset-0 flex items-center justify-center bg-black/45 transition-colors hover:bg-black/35"
              aria-label="Play the recording"
            >
              <motion.span
                className="flex h-20 w-20 items-center justify-center rounded-full bg-signal shadow-[0_0_60px_-10px_rgba(224,31,61,0.6)]"
                whileHover={reduce ? undefined : { scale: 1.06 }}
                whileTap={{ scale: 0.97 }}
              >
                <Play size={26} className="ml-1 fill-paper text-paper" />
              </motion.span>
            </button>
          )}
          <ForensicWatermark />
          <div className="scanlines pointer-events-none absolute inset-0 opacity-60" aria-hidden />
        </div>
      </div>

      {/* ---------------------------------------------------------- controls */}
      <div className={cx('mt-3', full && 'px-6')}>
        {/* scrubber */}
        <div className="relative h-8">
          <div className="filmstrip absolute inset-x-0 top-3 h-2 rounded-full bg-line/70" aria-hidden />
          <div className="absolute inset-x-0 top-3 h-2 overflow-hidden rounded-full" aria-hidden>
            <div className="h-full bg-paper/15" style={{ width: `${bufPct}%` }} />
          </div>
          <div className="absolute inset-x-0 top-3 h-2 overflow-hidden rounded-full" aria-hidden>
            <div className="h-full bg-signal" style={{ width: `${pct}%` }} />
          </div>
          <div
            className="pointer-events-none absolute top-[0.35rem] h-5 w-5 -translate-x-1/2 rounded-full border-2 border-signal bg-void shadow-[0_0_18px_rgba(224,31,61,0.55)]"
            style={{ left: `${pct}%` }}
            aria-hidden
          />
          <input
            type="range"
            min={0}
            max={duration || 120}
            step={FRAME}
            value={t}
            onChange={(e) => seek(Number(e.target.value))}
            disabled={!ready}
            className="absolute inset-x-0 top-0 h-8 w-full cursor-pointer appearance-none bg-transparent opacity-0"
            aria-label="Seek within the recording"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <Btn onClick={() => step(-5)} label="Back 5 seconds"><ChevronsLeft size={18} /></Btn>
            <Btn onClick={() => step(-FRAME)} label="Back one frame"><ChevronLeft size={18} /></Btn>
            <button
              type="button"
              onClick={toggle}
              disabled={!ready}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-signal text-void transition-shadow hover:shadow-[0_0_30px_-6px_rgba(224,31,61,0.6)] disabled:opacity-40"
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? <Pause size={19} className="fill-paper" /> : <Play size={19} className="ml-0.5 fill-paper" />}
            </button>
            <Btn onClick={() => step(FRAME)} label="Forward one frame"><ChevronRight size={18} /></Btn>
            <Btn onClick={() => step(5)} label="Forward 5 seconds"><ChevronsRight size={18} /></Btn>
            <Btn onClick={replay} label="Replay from the start"><RotateCcw size={16} /></Btn>
          </div>

          <div className="flex items-center gap-3">
            <div className="font-mono text-sm tabular-nums text-paper">
              {timecode(t, true)}
              <span className="text-ash"> / {timecode(duration || 120)}</span>
            </div>
            <Btn onClick={() => setMuted((m) => !m)} label={muted ? 'Unmute' : 'Mute'}>
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </Btn>
            <button
              type="button"
              onClick={() => setRate(SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length])}
              className="inline-flex h-11 min-w-12 items-center justify-center rounded-full border border-line px-3 font-mono text-xs text-ash transition-colors hover:border-paper hover:text-paper"
              aria-label={`Playback speed, currently ${rate} times`}
            >
              {rate}×
            </button>
            <Btn onClick={toggleFull} label={full ? 'Leave fullscreen' : 'Fullscreen'}>
              {full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </Btn>
          </div>
        </div>

        <p className="mt-3 font-mono text-[0.72rem] leading-relaxed text-ash">
          {plays === 0
            ? 'Watch it once at full speed first. Then watch it again: some things are on screen for less than half a second.'
            : plays === 1
              ? 'Once is not enough. Slow it down, or step frame by frame with the single-arrow buttons.'
              : `Viewings: ${plays}. Keyboard: space to play, , and . to step one frame, ← → for five seconds, f for fullscreen.`}
        </p>
      </div>
    </div>
  );
}

function Btn({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-11 min-w-11 items-center justify-center rounded-full border border-line px-3 text-ash transition-colors hover:border-paper hover:text-paper disabled:opacity-40"
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

/** Kept for deployments whose backend points at YouTube or Drive instead of a file. */
export function VideoPlayer({ url, poster }: { url: string; poster?: string }) {
  const src = parseVideo(url);
  if (src.kind === 'file') return <EvidencePlayer src={src.url} poster={poster} />;
  if (src.kind === 'youtube') {
    return (
      <div className="panel overflow-hidden rounded-2xl">
        <div className="relative aspect-video w-full">
          <iframe
            className="absolute inset-0 h-full w-full"
            src={`https://www.youtube-nocookie.com/embed/${src.id}?rel=0&modestbranding=1&playsinline=1`}
            title="The Curator's recording"
            allow="encrypted-media; picture-in-picture; fullscreen"
          />
        </div>
      </div>
    );
  }
  if (src.kind === 'drive') {
    return (
      <div className="panel overflow-hidden rounded-2xl">
        <div className="relative aspect-video w-full">
          <iframe className="absolute inset-0 h-full w-full" src={`https://drive.google.com/file/d/${src.id}/preview`} title="The Curator's recording" allow="autoplay; fullscreen" />
        </div>
      </div>
    );
  }
  return (
    <div className="panel flex aspect-video flex-col items-center justify-center gap-4 p-6 text-center">
      <Sigil className="h-12 w-12 opacity-80" />
      <p className="max-w-md font-mono text-sm text-ash">The recording is still being recovered. Refresh in a minute. If this persists, tell the organisers.</p>
    </div>
  );
}
