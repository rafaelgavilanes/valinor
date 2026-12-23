import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { normalize } from '../text/pt';
import { NameTakenError, type Account, type CharRecord, type CharSummary, type Role, type Store } from './types';

interface Shape {
  accounts: Record<string, Account>;
  invites: string[];
  characters: Record<string, CharRecord>;
  adminLog: Array<{ accountId: string; character: string; command: string; at: string }>;
}

/** JSON-file store for development and tests. Pass no path to keep everything in memory. */
export class FileStore implements Store {
  private db: Shape = { accounts: {}, invites: [], characters: {}, adminLog: [] };
  private timer: NodeJS.Timeout | null = null;

  constructor(private file?: string) {
    if (file && existsSync(file)) {
      this.db = { ...this.db, ...(JSON.parse(readFileSync(file, 'utf8')) as Partial<Shape>) };
    }
  }

  private changed(): void {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => this.flush(), 200);
  }

  private flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.file) return;
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.db, null, 1));
    renameSync(tmp, this.file);
  }

  async getAccount(id: string): Promise<Account | null> {
    return this.db.accounts[id] ?? null;
  }

  async createAccount(id: string, role: Role): Promise<Account> {
    const account: Account = { id, role, banned: false };
    this.db.accounts[id] = account;
    this.changed();
    return account;
  }

  async setRole(id: string, role: Role): Promise<void> {
    const account = this.db.accounts[id];
    if (account) account.role = role;
    this.changed();
  }

  async touchAccount(): Promise<void> {}

  async isInvited(email: string): Promise<boolean> {
    return this.db.invites.includes(email.toLowerCase());
  }

  async addInvite(email: string): Promise<void> {
    const e = email.toLowerCase();
    if (!this.db.invites.includes(e)) this.db.invites.push(e);
    this.changed();
  }

  async listCharacters(accountId: string): Promise<CharSummary[]> {
    return Object.values(this.db.characters)
      .filter((c) => c.accountId === accountId)
      .map(({ id, name, race, cls, level, data }) => ({ id, name, race, cls, level, gender: data.gender }));
  }

  async loadCharacter(id: string): Promise<CharRecord | null> {
    const rec = this.db.characters[id];
    return rec ? structuredClone(rec) : null;
  }

  async isNameTaken(name: string): Promise<boolean> {
    const key = normalize(name);
    return Object.values(this.db.characters).some((c) => normalize(c.name) === key);
  }

  async createCharacter(rec: Omit<CharRecord, 'id'>): Promise<CharRecord> {
    if (await this.isNameTaken(rec.name)) throw new NameTakenError();
    const created: CharRecord = { ...structuredClone(rec), id: randomUUID() };
    this.db.characters[created.id] = created;
    this.changed();
    return structuredClone(created);
  }

  async saveCharacter(rec: CharRecord): Promise<void> {
    this.db.characters[rec.id] = structuredClone(rec);
    this.changed();
  }

  async deleteCharacter(id: string, accountId: string): Promise<boolean> {
    if (this.db.characters[id]?.accountId !== accountId) return false;
    delete this.db.characters[id];
    this.changed();
    return true;
  }

  async logAdmin(accountId: string, character: string, command: string): Promise<void> {
    this.db.adminLog.push({ accountId, character, command, at: new Date().toISOString() });
    this.changed();
  }

  async close(): Promise<void> {
    this.flush();
  }
}
