import path from 'node:path';
import { z } from 'zod';
import { EMAIL } from './net/auth';

/** A setting the person who runs the server has to fix. `main.ts` prints it without a stack trace. */
export class ConfigError extends Error {}

const flag = z
  .string()
  .optional()
  .transform((v) => v === '1' || v === 'true');

const list = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default('0.0.0.0'),
  AUTH_MODE: z.enum(['dev', 'supabase']).default('dev'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  ADMIN_EMAILS: list,
  OPEN_SIGNUP: flag,
  ALLOWED_ORIGINS: list,
  TRUST_PROXY: flag,
  DATA_DIR: z.string().default('data'),
  CLIENT_DIR: z.string().default('packages/client/dist'),
  DEV_STORE_FILE: z.string().default('.data/dev-store.json'),
});

export interface Config {
  production: boolean;
  port: number;
  host: string;
  authMode: 'dev' | 'supabase';
  supabase?: { url: string; publishableKey: string; secretKey: string };
  adminEmails: string[];
  openSignup: boolean;
  allowedOrigins: string[];
  trustProxy: boolean;
  dataDir: string;
  clientDir: string;
  devStoreFile: string;
  /** Seconds a character stays in the world after its connection drops. */
  linkDeadSeconds: number;
  maxConnectionsPerIp: number;
}

/** Panels differ on quotes and stray spaces around a pasted value; the server does not care about either. */
function tidy(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    out[name] = value?.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  }
  return out;
}

/** Says what is wrong with the secret key without ever printing it. */
function secretKeyProblem(key: string): string {
  const where = 'A certa começa com "sb_secret_" e fica em Supabase → Settings → API Keys, na parte "Secret keys".';
  if (/^sb_publishable_/.test(key)) return `SUPABASE_SECRET_KEY está com a chave publicável (a que começa com "sb_publishable_"). ${where}`;
  if (/cole-aqui/i.test(key)) return `SUPABASE_SECRET_KEY ainda está com o texto de exemplo. ${where}`;
  if (/^https?:/i.test(key)) return `SUPABASE_SECRET_KEY está com um endereço, não com uma chave. ${where}`;
  return `SUPABASE_SECRET_KEY não é uma chave secreta do Supabase (o valor tem ${key.length} caracteres e não começa com "sb_secret_"). ${where}`;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = envSchema.parse(tidy(env));
  const production = e.NODE_ENV === 'production';
  if (production && e.AUTH_MODE === 'dev') {
    throw new Error('AUTH_MODE=dev is refused when NODE_ENV=production.');
  }
  let supabase: Config['supabase'];
  if (e.AUTH_MODE === 'supabase') {
    if (!e.SUPABASE_URL || !e.SUPABASE_PUBLISHABLE_KEY || !e.SUPABASE_SECRET_KEY) {
      throw new Error('AUTH_MODE=supabase needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.');
    }
    // A placeholder left in the panel would only show up later, as a login that never works.
    if (!/^(sb_secret_|eyJ)/.test(e.SUPABASE_SECRET_KEY)) {
      throw new ConfigError(secretKeyProblem(e.SUPABASE_SECRET_KEY));
    }
    if (!e.ADMIN_EMAILS.length && !e.OPEN_SIGNUP) {
      throw new ConfigError('ADMIN_EMAILS está vazio: ninguém conseguiria criar conta. Ponha nele o e-mail de quem administra o jogo.');
    }
    supabase = { url: e.SUPABASE_URL, publishableKey: e.SUPABASE_PUBLISHABLE_KEY, secretKey: e.SUPABASE_SECRET_KEY };
  }
  const notEmail = e.ADMIN_EMAILS.find((a) => !EMAIL.test(a));
  if (notEmail) throw new ConfigError(`ADMIN_EMAILS tem "${notEmail}", que não é um e-mail. Use os e-mails de quem administra o jogo, separados por vírgula.`);
  return {
    production,
    port: e.PORT,
    host: e.HOST,
    authMode: e.AUTH_MODE,
    supabase,
    adminEmails: e.ADMIN_EMAILS,
    // Dev mode has no mailbox to protect, so anyone may enter.
    openSignup: e.OPEN_SIGNUP || e.AUTH_MODE === 'dev',
    allowedOrigins: e.ALLOWED_ORIGINS,
    trustProxy: e.TRUST_PROXY,
    dataDir: path.resolve(e.DATA_DIR),
    clientDir: path.resolve(e.CLIENT_DIR),
    devStoreFile: path.resolve(e.DEV_STORE_FILE),
    linkDeadSeconds: 180,
    maxConnectionsPerIp: 8,
  };
}
