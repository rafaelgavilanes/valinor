import { createClient } from '@supabase/supabase-js';
import { ConfigError, type Config } from './config';
import { loadGameData } from './data/loader';
import { Game } from './game';
import { DevAuth, SupabaseAuth, type AuthProvider } from './net/auth';
import { Gateway } from './net/gateway';
import { startServer, type RunningServer } from './net/server';
import { makeSignup } from './net/signup';
import { FileStore } from './store/fileStore';
import { keepAwake } from './store/keepAwake';
import { SupabaseStore } from './store/supabaseStore';
import type { Store } from './store/types';

export interface App {
  game: Game;
  gateway: Gateway;
  server: RunningServer;
  /** Saves everyone, says goodbye and stops. */
  stop(reason?: string): Promise<void>;
}

/** Builds and starts the whole server. `main.ts` calls this; so do the simulation and the tests. */
export async function startApp(config: Config, overrides: { store?: Store; onStopped?: () => void } = {}): Promise<App> {
  const { data, warnings } = loadGameData(config.dataDir);
  for (const w of warnings) console.warn(`[data] aviso — ${w.where}: ${w.message}`);

  let store: Store;
  let auth: AuthProvider;
  let stopKeepAwake = (): void => {};
  if (config.authMode === 'supabase') {
    const db = createClient(config.supabase!.url, config.supabase!.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
    store = overrides.store ?? new SupabaseStore(db);
    auth = new SupabaseAuth(db);
    if (!overrides.store) {
      // Better to stop here, with the reason in the log, than to open the doors and fail at every login.
      await store.isInvited('probe@example.invalid').catch((err: Error) => {
        throw new ConfigError(`O Supabase recusou o servidor do jogo (${err.message}). Confira SUPABASE_URL e SUPABASE_SECRET_KEY: a chave secreta começa com "sb_secret_" e fica em Supabase → Settings → API Keys.`);
      });
      stopKeepAwake = keepAwake(store);
    }
  } else {
    store = overrides.store ?? new FileStore(config.devStoreFile);
    auth = new DevAuth();
  }

  const game = new Game(data, store, config);
  if (auth.resetPassword) game.resetPassword = (email) => auth.resetPassword!(email);
  const gateway = new Gateway(game, auth);
  const server = await startServer(config, gateway, auth.register ? makeSignup(config, store, auth) : undefined);
  game.loop.start();

  const app: App = {
    game,
    gateway,
    server,
    async stop(reason = 'O servidor está sendo reiniciado. Volte em um minuto.') {
      game.loop.stop();
      stopKeepAwake();
      game.world.toAll('title', `*** ${reason} ***`);
      game.world.flushAll();
      await game.saveAll();
      gateway.shutdown(reason);
      await server.close();
      await store.close();
    },
  };
  // DESLIGAR, typed by an administrator inside the game.
  game.onShutdown = (reason) => {
    void app.stop(reason).then(
      () => overrides.onStopped?.(),
      (err) => {
        console.error('[shutdown]', err);
        overrides.onStopped?.();
      },
    );
  };
  return app;
}
