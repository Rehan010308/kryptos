import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
/* The page is set in these four and nothing else. */
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/cormorant-garamond';
/* Cormorant carries no Greek, so the Φ in the wordmark falls through to this. */
import '@fontsource-variable/eb-garamond';
import '@fontsource-variable/jetbrains-mono';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
