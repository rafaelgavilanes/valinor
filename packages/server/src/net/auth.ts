import { createHash, randomInt } from 'node:crypto';
import type { SupabaseClient, User } from '@supabase/supabase-js';

export interface Identity {
  userId: string;
  email: string;
}

export interface AuthProvider {
  /** Resolves the identity behind a token, or null when the token is not valid. */
  verify(token: string): Promise<Identity | null>;
  /** Only where accounts have passwords: creates the login for an e-mail. 'exists' when somebody already owns it. */
  register?(email: string, password: string): Promise<'created' | 'exists' | 'weak'>;
  /** Only where accounts have passwords: gives the account a new random password and returns it, or null when there is no such account. */
  resetPassword?(email: string): Promise<string | null>;
}

export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}$/;
/** bcrypt, which keeps the passwords, reads no further than 72 bytes. */
export const PASSWORD = { min: 8, max: 72 };

/** Twelve characters that are hard to mistake for one another when read aloud or copied by hand. */
export function randomPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const pick = (): string => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join('');
  return `${pick()}-${pick()}-${pick()}`;
}

/**
 * Development login: the token is "dev:<email>" and is trusted as is.
 * The server refuses to start with this provider when NODE_ENV=production.
 */
export class DevAuth implements AuthProvider {
  async verify(token: string): Promise<Identity | null> {
    if (!token.startsWith('dev:')) return null;
    const email = token.slice(4).trim().toLowerCase();
    if (!EMAIL.test(email)) return null;
    const h = createHash('sha256').update(email).digest('hex');
    // Shaped like a UUID so that both stores accept it.
    const userId = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
    return { userId, email };
  }
}

/** Asks Supabase Auth who owns the access token. */
export class SupabaseAuth implements AuthProvider {
  constructor(private db: SupabaseClient) {}

  async verify(token: string): Promise<Identity | null> {
    const { data, error } = await this.db.auth.getUser(token);
    if (error || !data.user?.email) return null;
    return { userId: data.user.id, email: data.user.email.toLowerCase() };
  }

  /** The login is created already confirmed: no message is sent, so no mail server is needed. */
  async register(email: string, password: string): Promise<'created' | 'exists' | 'weak'> {
    const { error } = await this.db.auth.admin.createUser({ email, password, email_confirm: true });
    if (!error) return 'created';
    if (error.code === 'weak_password') return 'weak';
    if (error.code !== 'email_exists' && !/already (been )?registered/i.test(error.message)) throw error;
    // A login nobody ever finished (asked for by e-mail and never confirmed) has no owner yet: it takes this password.
    const user = await this.find(email);
    if (!user || user.email_confirmed_at || user.last_sign_in_at) return 'exists';
    const fixed = await this.db.auth.admin.updateUserById(user.id, { password, email_confirm: true });
    if (fixed.error?.code === 'weak_password') return 'weak';
    if (fixed.error) throw fixed.error;
    return 'created';
  }

  async resetPassword(email: string): Promise<string | null> {
    const user = await this.find(email);
    if (!user) return null;
    const password = randomPassword();
    const { error } = await this.db.auth.admin.updateUserById(user.id, { password, email_confirm: true });
    if (error) throw error;
    return password;
  }

  /** The admin API has no search by e-mail; a game among friends has few enough logins to read them all. */
  private async find(email: string): Promise<User | null> {
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await this.db.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const found = data.users.find((u) => u.email?.toLowerCase() === email);
      if (found) return found;
      if (data.users.length < 200) return null;
    }
    return null;
  }
}
