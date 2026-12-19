import type { ClientConfig } from '@aurinor/shared';

/** What the rest of the client needs from a login method. */
export interface Auth {
  /** A valid access token, or null when there is no session. */
  token(): Promise<string | null>;
  /** Starts a login for this e-mail. Resolves to 'code' when the player must now type the code from the e-mail. */
  begin(email: string): Promise<'done' | 'code'>;
  /** Finishes a login with the 6-digit code. */
  verify(email: string, code: string): Promise<void>;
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
    async begin(email) {
      localStorage.setItem(DEV_KEY, email);
      return 'done';
    },
    async verify() {},
    async logout() {
      localStorage.removeItem(DEV_KEY);
    },
  };
}

function translate(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('rate limit') || m.includes('security purposes')) return 'Muitos pedidos em pouco tempo. Espere um minuto e tente de novo.';
  if (m.includes('expired') || m.includes('invalid')) return 'Código errado ou vencido. Confira ou peça outro.';
  if (m.includes('not authorized') || m.includes('signups not allowed')) return 'Este e-mail não pode receber o link. Fale com quem administra o jogo.';
  return 'Não deu certo agora. Tente de novo em instantes.';
}

async function supabaseAuth(config: ClientConfig): Promise<Auth> {
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(config.supabaseUrl!, config.supabaseKey!, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  return {
    intro: 'Digite seu e-mail. Você recebe um link e um código para entrar, sem senha.',
    async token() {
      const { data } = await db.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async begin(email) {
      const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin, shouldCreateUser: true } });
      if (error) throw new Error(translate(error.message));
      return 'code';
    },
    async verify(email, code) {
      const { error } = await db.auth.verifyOtp({ email, token: code, type: 'email' });
      if (error) throw new Error(translate(error.message));
    },
    async logout() {
      await db.auth.signOut();
    },
  };
}

export async function createAuth(config: ClientConfig): Promise<Auth> {
  return config.authMode === 'supabase' ? supabaseAuth(config) : devAuth();
}
