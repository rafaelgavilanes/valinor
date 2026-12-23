import type { Store } from './types';

/** Four small reads a day. */
export const KEEP_AWAKE_MS = 6 * 60 * 60 * 1000;

/**
 * Supabase pauses a free project that goes about a week with too little use of the database,
 * and a paused project lets nobody in. The game only touches the database when someone plays,
 * so a quiet week would close the doors: this reads one row every few hours to keep it awake.
 * Returns the function that stops it.
 */
export function keepAwake(store: Pick<Store, 'isInvited'>, everyMs = KEEP_AWAKE_MS): () => void {
  const timer = setInterval(() => {
    store.isInvited('probe@example.invalid').catch((err: Error) => console.warn(`[banco] a leitura que mantém o projeto acordado falhou: ${err.message}`));
  }, everyMs);
  // Never the reason the process stays alive.
  timer.unref();
  return () => clearInterval(timer);
}
