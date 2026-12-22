/**
 * Organiser testing utilities. Everything in here is inert unless the site was
 * built without an Apps Script URL (see TESTING in lib/api.ts), so the live
 * participant build never ships a testing panel or a validation log.
 */
import { TESTING } from './api';
import { load, store } from './util';

export { TESTING };

export interface ValidationEntry {
  id: number;
  at: string;
  /** 1, 3, 4 or 5 for an answer; 'path' for a speaker click sequence. */
  stage: number | 'path';
  answer: string;
  time?: string;
  verdict: 'correct' | 'wrong' | 'rejected';
  message: string;
}

const LOG_LIMIT = 40;
const PANEL_KEY = 'mi-test-panel';
let seq = 0;
let entries: ValidationEntry[] = [];
const listeners = new Set<(e: ValidationEntry[]) => void>();

function emit() {
  const snapshot = entries;
  listeners.forEach((l) => l(snapshot));
}

/** Records one validation result so the organiser panel can show what happened. */
export function logValidation(e: Omit<ValidationEntry, 'id' | 'at'>) {
  if (!TESTING) return;
  entries = [{ ...e, id: ++seq, at: new Date().toISOString() }, ...entries].slice(0, LOG_LIMIT);
  emit();
}

export function clearValidations() {
  entries = [];
  emit();
}

export function subscribeValidations(fn: (e: ValidationEntry[]) => void) {
  listeners.add(fn);
  fn(entries);
  return () => { listeners.delete(fn); };
}

/** The panel remembers whether it was open, so a refresh mid-test keeps it. */
export const panelOpen = {
  get(): boolean {
    return load(PANEL_KEY) === 'open';
  },
  set(open: boolean) {
    store(PANEL_KEY, open ? 'open' : null);
  },
};
