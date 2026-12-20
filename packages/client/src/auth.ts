import type { ClientConfig } from '@aurinor/shared';

/** What the rest of the client needs from a login method. */
export interface Auth {
  /** A valid access token, or null when there is no session. */
  token(): Promise<string | null>;
  /** True when the account has a password: the screen asks for it and offers to create an account. */
  passwords: boolean;
  /** Enters with an account that exists. */
  login(email: string, password: string): Promise<void>;
  /** Creates the account and enters. */
  signup(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  /** Text shown above the e-mail field. */
  intro: string;
}

const DEV_KEY = 'aurinor.dev-email';

/** Development login: any e-mail enters, without a mailbox. Only offered when the server says so. */
function devAuth(): Auth {
  return {
    intro: 'Servidor de desenvolvimento: qualquer e-mail entra, sem confirmação.',
    async token() {
      const email = localStorage.getItem(DEV_KEY);
      return email ? `dev:${email}` : null;
    },
    passwords: false,
    async login(email) {
      localStorage.setItem(DEV_KEY, email);
    },
    async signup(email) {
      localStorage.setItem(DEV_KEY, email);
    },
    async logout() {
      localStorage.removeItem(DEV_KEY);
    },
  };
}

function translate(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials') || m.includes('invalid_credentials')) return 'E-mail ou senha incorretos. Se ainda não tem conta, toque em Criar conta.';
  if (m.includes('rate limit') || m.includes('security purposes') || m.includes('too many')) return 'Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.';
  if (m.includes('not confirmed')) return 'Esta conta ainda não foi liberada. Toque em Criar conta e use o mesmo e-mail.';
  return 'Não deu certo agora. Tente de novo em instantes.';
}

async function supabaseAuth(config: ClientConfig): Promise<Auth> {
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(config.supabaseUrl!, config.supabaseKey!, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const login = async (email: string, password: string): Promise<void> => {
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) throw new Error(translate(`${error.code ?? ''} ${error.message}`));
  };
  return {
    intro: 'Entre com o seu e-mail e a sua senha.',
    passwords: true,
    async token() {
      const { data } = await db.auth.getSession();
      return data.session?.access_token ?? null;
    },
    login,
    async signup(email, password) {
      // The game server creates the login: it knows who was invited, and no confirmation message is involved.
      let reply: Response;
      try {
        reply = await fetch('/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
      } catch {
        throw new Error('Sem conexão com o servidor. Tente de novo em instantes.');
      }
      if (!reply.ok) {
        const body = (await reply.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Não deu para criar a conta agora. Tente de novo em instantes.');
      }
      await login(email, password);
    },
    async logout() {
      await db.auth.signOut();
    },
  };
}

export async function createAuth(config: ClientConfig): Promise<Auth> {
  return config.authMode === 'supabase' ? supabaseAuth(config) : devAuth();
}
