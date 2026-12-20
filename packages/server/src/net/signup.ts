import type { Config } from '../config';
import type { Store } from '../store/types';
import { EMAIL, PASSWORD, type AuthProvider } from './auth';

export interface SignupReply {
  status: number;
  body: { ok: true } | { error: string };
}

export type Signup = (ip: string, raw: string) => Promise<SignupReply>;

const WINDOW_MS = 10 * 60_000;
const PER_IP = 5;
const EVERYBODY = 40;

/**
 * Creating an account with e-mail and password, with no message to confirm it.
 * Only an administrator's e-mail, an invited e-mail or, with OPEN_SIGNUP, any e-mail may do it.
 */
export function makeSignup(config: Config, store: Store, auth: AuthProvider, now: () => number = Date.now): Signup {
  const tries: Array<{ ip: string; at: number }> = [];
  const refuse = (status: number, error: string): SignupReply => ({ status, body: { error } });

  return async (ip, raw) => {
    if (!auth.register) return refuse(404, 'Este servidor não cria contas com senha.');

    const since = now() - WINDOW_MS;
    while (tries.length && tries[0]!.at < since) tries.shift();
    if (tries.length >= EVERYBODY || tries.filter((t) => t.ip === ip).length >= PER_IP) {
      return refuse(429, 'Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo.');
    }
    tries.push({ ip, at: now() });

    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return refuse(400, 'Pedido inválido.');
    }
    const { email: rawEmail, password } = (input ?? {}) as { email?: unknown; password?: unknown };
    if (typeof rawEmail !== 'string' || typeof password !== 'string') return refuse(400, 'Pedido inválido.');
    const email = rawEmail.trim().toLowerCase();
    if (!EMAIL.test(email)) return refuse(400, 'Esse e-mail não parece certo. Confira e tente de novo.');
    if (password.length < PASSWORD.min) return refuse(400, `A senha precisa de pelo menos ${PASSWORD.min} caracteres.`);
    if (Buffer.byteLength(password) > PASSWORD.max) return refuse(400, 'A senha é comprida demais.');

    try {
      if (!(config.openSignup || config.adminEmails.includes(email) || (await store.isInvited(email)))) {
        return refuse(403, 'Este e-mail ainda não foi convidado. Peça um convite a quem administra o jogo.');
      }
      const result = await auth.register(email, password);
      if (result === 'exists') return refuse(409, 'Já existe uma conta com este e-mail. Entre com a senha; se esqueceu, peça a quem administra o jogo para redefinir.');
      if (result === 'weak') return refuse(400, 'Essa senha é fraca demais. Escolha outra, mais comprida.');
      return { status: 201, body: { ok: true } };
    } catch (err) {
      // Never the password, never the whole request: only what went wrong.
      console.error('[signup]', (err as Error).message);
      return refuse(502, 'Não deu para criar a conta agora. Tente de novo em instantes.');
    }
  };
}
