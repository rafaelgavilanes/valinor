import type { SupabaseClient } from '@supabase/supabase-js';
import { normalize } from '../text/pt';
import { NameTakenError, type Account, type CharData, type CharRecord, type CharSummary, type Role, type Store } from './types';

interface CharRow {
  id: string;
  account_id: string;
  name: string;
  race: string;
  class: string;
  level: number;
  data: CharData;
}

function check<T>(result: { data: T; error: { message: string; code?: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/** Production store. Uses the secret key, which bypasses RLS; the browser never writes game data. */
export class SupabaseStore implements Store {
  constructor(private db: SupabaseClient) {}

  async getAccount(id: string): Promise<Account | null> {
    const row = check(await this.db.from('accounts').select('id, role, banned_at').eq('id', id).maybeSingle(), 'getAccount');
    return row ? { id: row.id, role: row.role as Role, banned: row.banned_at !== null } : null;
  }

  async createAccount(id: string, role: Role): Promise<Account> {
    check(await this.db.from('accounts').upsert({ id, role, last_seen_at: new Date().toISOString() }), 'createAccount');
    return { id, role, banned: false };
  }

  async setRole(id: string, role: Role): Promise<void> {
    check(await this.db.from('accounts').update({ role }).eq('id', id), 'setRole');
  }

  async touchAccount(id: string): Promise<void> {
    check(await this.db.from('accounts').update({ last_seen_at: new Date().toISOString() }).eq('id', id), 'touchAccount');
  }

  async isInvited(email: string): Promise<boolean> {
    const row = check(await this.db.from('invites').select('email').eq('email', email.toLowerCase()).maybeSingle(), 'isInvited');
    return row !== null;
  }

  async addInvite(email: string, byAccountId: string): Promise<void> {
    check(await this.db.from('invites').upsert({ email: email.toLowerCase(), invited_by: byAccountId }), 'addInvite');
  }

  async listCharacters(accountId: string): Promise<CharSummary[]> {
    const rows = check(
      await this.db.from('characters').select('id, name, race, class, level, gender:data->>gender').eq('account_id', accountId).is('deleted_at', null).order('created_at'),
      'listCharacters',
    );
    return ((rows ?? []) as unknown as Array<{ id: string; name: string; race: string; class: string; level: number; gender: string | null }>).map((r) => ({
      id: r.id,
      name: r.name,
      race: r.race,
      cls: r.class,
      level: r.level,
      gender: r.gender === 'f' ? 'f' : 'm',
    }));
  }

  async loadCharacter(id: string): Promise<CharRecord | null> {
    const row = check(
      await this.db.from('characters').select('id, account_id, name, race, class, level, data').eq('id', id).is('deleted_at', null).maybeSingle(),
      'loadCharacter',
    ) as CharRow | null;
    return row ? { id: row.id, accountId: row.account_id, name: row.name, race: row.race, cls: row.class, level: row.level, data: row.data } : null;
  }

  async isNameTaken(name: string): Promise<boolean> {
    const row = check(await this.db.from('characters').select('id').eq('name_key', normalize(name)).maybeSingle(), 'isNameTaken');
    return row !== null;
  }

  async createCharacter(rec: Omit<CharRecord, 'id'>): Promise<CharRecord> {
    const result = await this.db
      .from('characters')
      .insert({
        account_id: rec.accountId,
        name: rec.name,
        name_key: normalize(rec.name),
        race: rec.race,
        class: rec.cls,
        level: rec.level,
        data: rec.data,
        schema_version: rec.data.schemaVersion,
      })
      .select('id')
      .single();
    // 23505 = unique_violation: someone took the name between the check and the insert.
    if (result.error?.code === '23505') throw new NameTakenError();
    const row = check(result, 'createCharacter');
    return { ...rec, id: row!.id };
  }

  async saveCharacter(rec: CharRecord): Promise<void> {
    check(
      await this.db
        .from('characters')
        .update({ level: rec.level, data: rec.data, schema_version: rec.data.schemaVersion, updated_at: new Date().toISOString() })
        .eq('id', rec.id),
      'saveCharacter',
    );
  }

  /**
   * The row stays, marked as deleted, so that a mistake can still be undone by hand in the database.
   * Its name key gives way to the id, which frees the name for a new character.
   */
  async deleteCharacter(id: string, accountId: string): Promise<boolean> {
    const rows = check(
      await this.db
        .from('characters')
        .update({ deleted_at: new Date().toISOString(), name_key: `#${id}`, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('account_id', accountId)
        .is('deleted_at', null)
        .select('id'),
      'deleteCharacter',
    );
    return (rows ?? []).length > 0;
  }

  async logAdmin(accountId: string, character: string, command: string): Promise<void> {
    check(await this.db.from('admin_log').insert({ account_id: accountId, character_name: character, command }), 'logAdmin');
  }

  async close(): Promise<void> {}
}
