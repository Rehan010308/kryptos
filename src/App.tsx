import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { config } from './config';
import { SessionProvider, useSession } from './lib/session';
import { movementFor, music } from './lib/music';
import { Atmosphere, Cursor } from './components/Atmosphere';
import { Footer, Nav, SkipLink, StatusRibbon } from './components/Layout';
import { Spinner } from './components/Brand';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Overture } from './components/Overture';
import { StageRail } from './components/Investigation';
import { TestPanel } from './components/TestPanel';
import Hunt from './pages/Hunt';

const Join = lazy(() => import('./pages/Join'));
const Recording = lazy(() => import('./pages/Recording'));
const Note = lazy(() => import('./pages/Note'));
const Speakers = lazy(() => import('./pages/Speakers'));
const Confession = lazy(() => import('./pages/Confession'));
const Leaderboard = lazy(() => import('./pages/Leaderboard'));
const Organiser = lazy(() => import('./pages/Organiser'));
const NotFound = lazy(() => import('./pages/NotFound'));

/** The rail needs the session, so it lives inside the provider. */
function Rail() {
  const { team } = useSession();
  const loc = useLocation();
  if (loc.pathname.startsWith('/organiser')) return null;
  const active = loc.pathname.startsWith('/hunt/recording') ? 2
    : loc.pathname.startsWith('/speakers') ? 4
      : loc.pathname.startsWith('/hunt/confession') ? 5
        : undefined;
  return <StageRail team={team} active={active} />;
}

/** Starts the score once, on the first interaction the browser will accept. */
function Score() {
  const loc = useLocation();
  useEffect(() => {
    const go = () => music.start();
    const opts = { once: true, passive: true } as AddEventListenerOptions;
    window.addEventListener('pointerdown', go, opts);
    window.addEventListener('keydown', go, opts);
    return () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
  }, []);
  useEffect(() => { music.setMovement(movementFor(loc.pathname)); }, [loc.pathname]);
  return null;
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <AnimatePresence mode="wait">
        <Suspense fallback={<div className="flex min-h-[80vh] items-center justify-center"><Spinner label="Opening" /></div>}>
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Navigate to="/hunt" replace />} />
            <Route path="/join" element={<Join />} />
            <Route path="/hunt" element={<Hunt />} />
            <Route path="/hunt/recording" element={<Recording />} />
            <Route path="/hunt/note/:n" element={<Note />} />
            <Route path="/speakers" element={<Speakers />} />
            <Route path="/hunt/confession" element={<Confession />} />
            <Route path="/hunt/leaderboard" element={<Leaderboard />} />
            <Route path="/organiser" element={<Organiser />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </AnimatePresence>
    </ErrorBoundary>
  );
}

function Router({ children }: { children: ReactNode }) {
  return config.router === 'hash'
    ? <HashRouter>{children}</HashRouter>
    : <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>{children}</BrowserRouter>;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Router>
        <SessionProvider>
          <SkipLink />
          <Atmosphere />
          <Cursor />
          <Overture />
          <Score />
          <Nav />
          <StatusRibbon />
          <Rail />
          <AnimatedRoutes />
          <Footer />
          <TestPanel />
        </SessionProvider>
      </Router>
    </MotionConfig>
  );
}
