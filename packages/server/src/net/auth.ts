import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Identity {
  userId: string;
  email: string;
}

export interface AuthProvider {
  /** Resolves the identity behind a token, or null when the token is not valid. */
  verify(token: string): Promise<Identity | null>;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}$/;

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
}
