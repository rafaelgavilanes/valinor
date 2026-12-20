import type { AddressInfo } from 'node:net';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseAuth, type AuthProvider } from '../src/net/auth';
import { startServer, type RunningServer } from '../src/net/server';
import { loadConfig } from '../src/config';
import { makeSignup } from '../src/net/signup';
import { clock, makeGame, settle, TestClient } from './helpers';

/** A login provider that keeps the passwords in a map, as the real one keeps them far away. */
function fakeAuth() {
  const logins = new Map<string, string>();
  const auth: AuthProvider = {
    async verify() {
      return null;
    },
    async register(email, password) {
      if (logins.has(email)) return 'exists';
      logins.set(email, password);
      return 'created';
    },
    async resetPassword(email) {
      if (!logins.has(email)) return null;
      logins.set(email, 'nova-senha-1234');
      return 'nova-senha-1234';
    },
  };
  return { auth, logins };
}

const body = (email: unknown, password: unknown): string => JSON.stringify({ email, password });

describe('creating an account with e-mail and password', () => {
  it('is only for the invited, the administrators and, with open signup, everybody', async () => {
    const { game, store } = makeGame({ adminEmails: ['chefe@example.com'], openSignup: false });
    const { auth, logins } = fakeAuth();
    const signup = makeSignup(game.config, store, auth);

    const stranger = await signup('10.0.0.1', body('ana@example.com', 'segredo-comprido'));
    expect(stranger.status).toBe(403);
    expect(stranger.body).toEqual({ error: 'Este e-mail ainda não foi convidado. Peça um convite a quem administra o jogo.' });
    expect(logins.size).toBe(0);

    await store.addInvite('ana@example.com');
    expect((await signup('10.0.0.1', body('  Ana@Example.com ', 'segredo-comprido'))).status).toBe(201);
    expect(logins.get('ana@example.com')).toBe('segredo-comprido');
    expect((await signup('10.0.0.2', body('chefe@example.com', 'outra-senha-boa'))).status).toBe(201);

    const open = makeSignup({ ...game.config, openSignup: true }, store, auth);
    expect((await open('10.0.0.3', body('beto@example.com', 'mais-uma-senha'))).status).toBe(201);
  });

  it('does not hand an e-mail that has an owner to somebody else', async () => {
    const { game, store } = makeGame({ openSignup: true });
    const { auth, logins } = fakeAuth();
    const signup = makeSignup(game.config, store, auth);
    await signup('10.0.0.1', body('ana@example.com', 'a-primeira-senha'));
    const again = await signup('10.0.0.2', body('ana@example.com', 'senha-do-intruso'));
    expect(again.status).toBe(409);
    expect(logins.get('ana@example.com')).toBe('a-primeira-senha');
  });

  it('refuses what is not an e-mail and a password of a sane size', async () => {
    const { game, store } = makeGame({ openSignup: true });
    const { auth, logins } = fakeAuth();
    const signup = makeSignup(game.config, store, auth);
    const tries: Array<[string, string]> = [
      ['isto não é JSON', '10.0.1.1'],
      [body('ana@example.com', 'curta'), '10.0.1.2'],
      [body('ana@example.com', 'x'.repeat(73)), '10.0.1.3'],
      [body('sem-arroba', 'segredo-comprido'), '10.0.1.4'],
      [body(['ana@example.com'], 'segredo-comprido'), '10.0.1.5'],
      [body('ana@example.com', { $ne: '' }), '10.0.1.6'],
      ['null', '10.0.1.7'],
    ];
    for (const [raw, ip] of tries) expect((await signup(ip, raw)).status, raw).toBe(400);
    expect(logins.size).toBe(0);
  });

  it('limits how often one address may try, and lets it try again later', async () => {
    const { game, store } = makeGame({ openSignup: true });
    const { auth } = fakeAuth();
    let now = 1_000_000;
    const signup = makeSignup(game.config, store, auth, () => now);
    for (let i = 0; i < 5; i++) expect((await signup('10.0.0.9', body(`p${i}@example.com`, 'segredo-comprido'))).status).toBe(201);
    expect((await signup('10.0.0.9', body('p5@example.com', 'segredo-comprido'))).status).toBe(429);
    expect((await signup('10.0.0.10', body('p6@example.com', 'segredo-comprido'))).status).toBe(201);
    now += 11 * 60_000;
    expect((await signup('10.0.0.9', body('p5@example.com', 'segredo-comprido'))).status).toBe(201);
  });

  it('never writes the password in the log when the provider fails', async () => {
    const { game, store } = makeGame({ openSignup: true });
    const auth: AuthProvider = {
      verify: async () => null,
      register: async () => {
        throw new Error('o provedor caiu');
      },
    };
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reply = await makeSignup(game.config, store, auth)('10.0.0.1', body('ana@example.com', 'segredo-que-nao-vaza'));
    expect(reply.status).toBe(502);
    expect(JSON.stringify(log.mock.calls)).not.toContain('segredo-que-nao-vaza');
    log.mockRestore();
  });
});

describe('the signup address of the web server', () => {
  let server: RunningServer | null = null;
  afterEach(async () => {
    await server?.close();
    server = null;
  });

  async function serve(withSignup = true) {
    const { game, gateway, store } = makeGame({ openSignup: true, port: 0, host: '127.0.0.1' });
    const { auth, logins } = fakeAuth();
    server = await startServer(game.config, gateway, withSignup ? makeSignup(game.config, store, auth) : undefined);
    const port = (server.http.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;
    const post = (init: { origin?: string; type?: string; body?: string }) =>
      fetch(`${base}/auth/signup`, {
        method: 'POST',
        headers: { ...(init.origin ? { origin: init.origin } : {}), 'content-type': init.type ?? 'application/json' },
        body: init.body ?? body('ana@example.com', 'segredo-comprido'),
      });
    return { base, post, logins };
  }

  it('creates the account for the game page, and for nobody else', async () => {
    const { base, post, logins } = await serve();
    expect((await post({})).status).toBe(403);
    expect((await post({ origin: 'https://outro-site.example.org' })).status).toBe(403);
    expect(logins.size).toBe(0);
    const ok = await post({ origin: base });
    expect(ok.status).toBe(201);
    expect(await ok.json()).toEqual({ ok: true });
    expect(logins.get('ana@example.com')).toBe('segredo-comprido');
  });

  it('wants a small JSON body', async () => {
    const { base, post, logins } = await serve();
    expect((await post({ origin: base, type: 'text/plain' })).status).toBe(415);
    const big = await post({ origin: base, body: body('ana@example.com', 'x'.repeat(5000)) }).then(
      (r) => r.status,
      () => 413,
    );
    expect(big).toBe(413);
    expect(logins.size).toBe(0);
  });

  it('does not exist on a server without passwords', async () => {
    const { base, post } = await serve(false);
    expect((await post({ origin: base })).status).toBe(405);
  });
});

/** The slice of the Supabase admin API the login provider uses. */
function fakeSupabase(users: Array<{ id: string; email: string; email_confirmed_at?: string; last_sign_in_at?: string }>) {
  const calls: Array<[string, unknown]> = [];
  const admin = {
    async createUser(input: { email: string; password: string; email_confirm: boolean }) {
      calls.push(['createUser', input]);
      if (users.some((u) => u.email === input.email)) return { data: { user: null }, error: { code: 'email_exists', message: 'A user with this email address has already been registered' } };
      users.push({ id: `u${users.length + 1}`, email: input.email, email_confirmed_at: 'now' });
      return { data: { user: users.at(-1) }, error: null };
    },
    async updateUserById(id: string, input: { password: string; email_confirm: boolean }) {
      calls.push(['updateUserById', { id, ...input }]);
      const user = users.find((u) => u.id === id)!;
      user.email_confirmed_at = 'now';
      return { data: { user }, error: null };
    },
    async listUsers() {
      return { data: { users }, error: null };
    },
  };
  return { db: { auth: { admin } } as unknown as SupabaseClient, calls, users };
}

describe('the Supabase login provider', () => {
  it('creates a confirmed login, so that no message has to be sent', async () => {
    const { db, calls } = fakeSupabase([]);
    expect(await new SupabaseAuth(db).register('ana@example.com', 'segredo-comprido')).toBe('created');
    expect(calls).toEqual([['createUser', { email: 'ana@example.com', password: 'segredo-comprido', email_confirm: true }]]);
  });

  it('gives a password to a login that was asked for by e-mail and never confirmed', async () => {
    const { db, calls } = fakeSupabase([{ id: 'u1', email: 'ana@example.com' }]);
    expect(await new SupabaseAuth(db).register('ana@example.com', 'segredo-comprido')).toBe('created');
    expect(calls.at(-1)).toEqual(['updateUserById', { id: 'u1', password: 'segredo-comprido', email_confirm: true }]);
  });

  it('leaves alone a login that already has an owner', async () => {
    const { db, calls } = fakeSupabase([{ id: 'u1', email: 'ana@example.com', email_confirmed_at: '2026-12-20', last_sign_in_at: '2026-12-20' }]);
    expect(await new SupabaseAuth(db).register('ana@example.com', 'senha-do-intruso')).toBe('exists');
    expect(calls.some(([name]) => name === 'updateUserById')).toBe(false);
  });

  it('gives a new random password to an account that exists, and nothing to one that does not', async () => {
    const { db, calls } = fakeSupabase([{ id: 'u1', email: 'ana@example.com', email_confirmed_at: '2026-12-20' }]);
    const auth = new SupabaseAuth(db);
    expect(await auth.resetPassword('ninguem@example.com')).toBeNull();
    const password = await auth.resetPassword('ana@example.com');
    expect(password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(calls.at(-1)).toEqual(['updateUserById', { id: 'u1', password, email_confirm: true }]);
    expect(await auth.resetPassword('ana@example.com')).not.toBe(password);
  });
});

describe('REDEFINIR', () => {
  beforeEach(() => clock.install());
  afterEach(() => vi.restoreAllMocks());

  async function chief() {
    const made = makeGame({ adminEmails: ['chefe@example.com'] }, 'valdoren:square');
    const admin = new TestClient(made.gateway, made.game, '10.0.0.1');
    await admin.create('chefe@example.com', 'Chefe');
    const player = new TestClient(made.gateway, made.game, '10.0.0.2');
    await player.create('ana@example.com', 'Ana');
    admin.clear();
    player.clear();
    return { ...made, admin, player };
  }

  it('shows the new password to the administrator only, and keeps it out of the admin log', async () => {
    const { game, admin, player, store } = await chief();
    const { auth } = fakeAuth();
    await auth.register!('ana@example.com', 'senha-esquecida');
    game.resetPassword = (email) => auth.resetPassword!(email);
    const logged: string[] = [];
    const logAdmin = store.logAdmin.bind(store);
    store.logAdmin = async (accountId, name, command) => {
      logged.push(command);
      return logAdmin(accountId, name, command);
    };

    await admin.cmd('redefinir Ana@Example.com');
    await settle();
    game.loop.step();
    expect(admin.text()).toContain('Senha nova de ana@example.com: nova-senha-1234');
    expect(player.text().join(' ')).not.toContain('nova-senha-1234');
    expect(logged.join(' ')).toContain('redefinir');
    expect(logged.join(' ')).not.toContain('nova-senha-1234');

    admin.clear();
    await admin.cmd('redefinir ninguem@example.com');
    await settle();
    game.loop.step();
    expect(admin.text()).toContain('Não há conta com o e-mail ninguem@example.com.');
  });

  it('is not a command for players, and says so where nobody has a password', async () => {
    const { admin, player } = await chief();
    await player.cmd('redefinir chefe@example.com');
    expect(player.text().join(' ')).toContain('Hã? Digite AJUDA');
    await admin.cmd('redefinir ana@example.com');
    expect(admin.text()).toContain('Este servidor não usa senha: qualquer e-mail entra.');
  });
});

describe('settings left as placeholders', () => {
  const base = { AUTH_MODE: 'supabase', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', SUPABASE_SECRET_KEY: 'sb_secret_x', ADMIN_EMAILS: 'rafa@example.com' };

  it('accepts real-looking settings', () => {
    expect(loadConfig(base).adminEmails).toEqual(['rafa@example.com']);
  });

  it('refuses a secret key that is not one', () => {
    expect(() => loadConfig({ ...base, SUPABASE_SECRET_KEY: 'cole-aqui-a-chave-secreta' })).toThrow(/SUPABASE_SECRET_KEY/);
  });

  it('says what kind of wrong value the secret key has, without printing it', () => {
    expect(() => loadConfig({ ...base, SUPABASE_SECRET_KEY: 'sb_publishable_abc' })).toThrow(/chave publicável/);
    expect(() => loadConfig({ ...base, SUPABASE_SECRET_KEY: 'cole-aqui-a-chave-secreta' })).toThrow(/texto de exemplo/);
    expect(() => loadConfig({ ...base, SUPABASE_SECRET_KEY: 'minha-senha-do-banco' })).toThrow(/tem 20 caracteres/);
    try {
      loadConfig({ ...base, SUPABASE_SECRET_KEY: 'minha-senha-do-banco' });
    } catch (err) {
      expect((err as Error).message).not.toContain('minha-senha');
    }
  });

  it('forgives quotes and spaces around pasted values', () => {
    const config = loadConfig({ ...base, SUPABASE_SECRET_KEY: ' "sb_secret_x" ', ADMIN_EMAILS: "'Rafa@Example.com' " });
    expect(config.supabase?.secretKey).toBe('sb_secret_x');
    expect(config.adminEmails).toEqual(['rafa@example.com']);
  });

  it('refuses an administrator that is not an e-mail', () => {
    expect(() => loadConfig({ ...base, ADMIN_EMAILS: 'seu-email' })).toThrow(/ADMIN_EMAILS tem "seu-email"/);
  });

  it('refuses a closed game with no administrator', () => {
    expect(() => loadConfig({ ...base, ADMIN_EMAILS: '' })).toThrow(/ADMIN_EMAILS está vazio/);
    expect(loadConfig({ ...base, ADMIN_EMAILS: '', OPEN_SIGNUP: '1' }).openSignup).toBe(true);
  });
});
