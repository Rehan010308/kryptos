import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Eye, FileSearch } from 'lucide-react';
import { api } from '../lib/api';
import { asset, config, STAGE_BRIEFS, STAGE_TITLES } from '../config';
import { useSession } from '../lib/session';
import type { StageContent } from '../lib/types';
import { Spinner } from '../components/Brand';
import { AnswerForm, CuratorReply, HintPanel, StageGate, StageTracker, SuccessPanel } from '../components/HuntUI';
import { CaseHeader, EvidenceBoard, NEXT_STEP, Objective, Transmission } from '../components/Investigation';
import { CipherDesk } from '../components/CipherDesk';
import { Page } from '../components/Layout';
import { EvidencePlayer, VideoPlayer, parseVideo } from '../components/VideoPlayer';




export default function Recording() {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <Page className="px-5 pb-24 pt-32 md:px-10 md:pt-36" data-stage="2">
      <StageGate stage={2}>
        <RecordingInner />
      </StageGate>
    </Page>
  );
}

function RecordingInner() {
  const { token, team } = useSession();
  const [content, setContent] = useState<StageContent[2] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [transmission, setTransmission] = useState<string[] | null>(null);
  const [seen, setSeen] = useState(0);
  const [foundCipher, setFoundCipher] = useState(false);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    api.stage(token, 2).then((r) => {
      if (!alive) return;
      if (r.ok) setContent(r.content);
      else setErr(r.message);
    });
    return () => { alive = false; };
  }, [token]);

  const solved = !!team?.solved['3'];
  const url = content?.videoUrl || config.recordingUrl;
  const local = parseVideo(url).kind === 'file';
  const src = local && !/^https?:/i.test(url) ? asset(url) : url;
  const intro = (content as { intro?: string[] } | null)?.intro ?? [
    'The recovered recording was taken from the Curator’s laptop. Nothing on that screen was accidental.',
    'Watch carefully. The recording contains more than one piece of evidence.',
  ];

  // The cipher checkpoint reveals itself once the player has watched past the
  // point where the note is typed, or they can open it themselves at any time.
  const cipherReached = foundCipher || seen >= 62 || solved;

  return (
    <div className="mx-auto max-w-[86rem]">
      <CaseHeader
        stage={2}
        title={STAGE_TITLES[2]}
        lead={STAGE_BRIEFS[2]}
        team={team}
        aside={<StageTracker team={team} active={2} />}
      />

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.78fr)]">
        <div className="min-w-0 space-y-10">
          {/* the briefing */}
          <section className="panel p-6 md:p-8">
            <div className="flex items-center gap-2.5">
              <FileSearch size={16} className="text-signal" />
              <span className="eyebrow">Evidence 01 — screen capture</span>
            </div>
            <div className="prose-curator mt-4 space-y-3 text-[0.98rem] text-paper/90">
              {intro.map((l, i) => <p key={i}>{l}</p>)}
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-4">
              {[
                ['Source', 'curator-laptop'],
                ['Recovered', '23:41'],
                ['Length', '2:00'],
                ['Viewings', 'unlimited'],
              ].map(([k, v]) => (
                <div key={k} className="bg-void/70 px-4 py-3">
                  <dt className="eyebrow text-[0.6rem]">{k}</dt>
                  <dd className="mt-1 font-mono text-sm text-paper">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* the player */}
          {content ? (
            local ? (
              <EvidencePlayer src={src} poster={asset(config.recordingPoster)} onTimeUpdate={(t) => setSeen((s) => Math.max(s, t))} />
            ) : (
              <VideoPlayer url={url} />
            )
          ) : err ? (
            <CuratorReply lines={[err]} tone="wrong" />
          ) : (
            <div className="panel flex aspect-video items-center justify-center"><Spinner label="Recovering the file" /></div>
          )}

          <p className="font-mono text-lg leading-relaxed text-paper/90 md:text-xl">
            “{content?.caption ?? 'I do not write in English. I write in a language only the bridge understands.'}”
          </p>

          {/* stage 3 */}
          <motion.section
            id="cipher"
            aria-labelledby="checkpoint-title"
            data-stage="3"
            className="panel scroll-mt-28 p-6 md:p-8"
            initial={false}
            animate={{ opacity: cipherReached ? 1 : 0.65 }}
          >
            <div className="flex items-center gap-3">
              <span className="stage-chip"><span className="stage-chip-dot" />Stage 03</span>
              <span className="accent-rule hidden w-14 sm:block" />
              <span className="eyebrow text-[0.62rem]">{solved ? 'cleared' : 'active'}</span>
            </div>
            <h2 id="checkpoint-title" className="mt-3 font-display text-[1.9rem] leading-tight tracking-[0.015em] md:text-[2.6rem]">{STAGE_TITLES[3]}</h2>
            <p className="mt-3 max-w-2xl text-ash">
              The Curator marks everything the same way: a phi, and a number from one to four. Four slips, four pieces of one
              sentence. Three of them pass through this recording; the fourth was never on this laptop. Put what you recover on the
              desk below, in the order the marks give you, and the note stuck to the Curator's screen will tell you what to do next.
            </p>
            <p className="mt-2 max-w-2xl text-sm text-ash-dim">
              Nothing you type here is submitted. Capitals, spaces and punctuation never matter in your answer.
            </p>

            {!cipherReached && (
              <button
                type="button"
                onClick={() => setFoundCipher(true)}
                className="mt-5 inline-flex items-center gap-2 text-sm text-ash underline decoration-signal underline-offset-4 hover:text-paper"
              >
                <Eye size={14} /> I have already copied the slips down
              </button>
            )}

            {cipherReached && (
              <div className="mt-6 space-y-6">
                <CipherDesk />
                {solved ? (
                  <SuccessPanel
                    lines={transmission ?? ['You read me. Our lineup has a seat nobody filled, and you have already watched me find it.']}
                    action={<Link to="/speakers" className="btn btn-primary">Go to the Speakers page <ArrowRight size={16} /></Link>}
                  />
                ) : (
                  <AnswerForm
                    stage={3}
                    large
                    fields={[{ name: 'answer', label: 'The decoded message', placeholder: 'Type the message in plain English' }]}
                    submitLabel="Check the message"
                    onCorrect={(r) => setTransmission(r.message)}
                  />
                )}
              </div>
            )}
          </motion.section>
        </div>

        <div className="space-y-6">
          <Objective team={team} stage={solved ? 4 : 3} />
          <EvidenceBoard team={team} />
          {!solved && <HintPanel stage={3} />}
        </div>
      </div>

      <Transmission
        open={!!transmission}
        lines={transmission ?? []}
        next={NEXT_STEP.speakers}
        onClose={() => setTransmission(null)}
      />
    </div>
  );
}
