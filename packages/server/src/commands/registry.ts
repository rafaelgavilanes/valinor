import type { Game } from '../game';
import type { Player } from '../world/player';

export interface Ctx {
  game: Game;
  player: Player;
  /** Text after the command word, as typed. Use for speech. */
  rest: string;
  /** Normalized words after the command, without articles. Use for targets. */
  args: string[];
}

export interface CommandDef {
  /** Canonical name, in Portuguese, without accents. */
  name: string;
  /** Other full words that run this command, including the Diku family's English ones. */
  aliases?: string[];
  admin?: boolean;
  /** True for the few commands that work while the character sleeps. */
  whileAsleep?: boolean;
  /** True for the very few that work while the character lies fainted. */
  whileFainted?: boolean;
  run(ctx: Ctx): void | Promise<void>;
}

/**
 * Command table. Registration order is priority order: when an abbreviation
 * fits more than one command, the one registered first wins ("n" is always norte).
 */
export class CommandRegistry {
  private defs: CommandDef[] = [];
  private exact = new Map<string, CommandDef>();

  add(...defs: CommandDef[]): void {
    for (const def of defs) {
      for (const word of [def.name, ...(def.aliases ?? [])]) {
        if (this.exact.has(word)) throw new Error(`Command word "${word}" is registered twice.`);
        this.exact.set(word, def);
      }
      this.defs.push(def);
    }
  }

  all(): readonly CommandDef[] {
    return this.defs;
  }

  /** Every word that names a command. Character names may not collide with these. */
  words(): string[] {
    return [...this.exact.keys()];
  }

  /** The command with exactly this word, with no guessing from its beginning. */
  whole(word: string, isAdmin: boolean): CommandDef | null {
    const exact = this.exact.get(word);
    return exact && (isAdmin || !exact.admin) ? exact : null;
  }

  resolve(word: string, isAdmin: boolean): CommandDef | null {
    if (!word) return null;
    const exact = this.exact.get(word);
    if (exact && (isAdmin || !exact.admin)) return exact;
    for (const def of this.defs) {
      if (def.admin && !isAdmin) continue;
      if (def.name.startsWith(word)) return def;
    }
    for (const def of this.defs) {
      if (def.admin && !isAdmin) continue;
      if (def.aliases?.some((a) => a.length > 2 && a.startsWith(word))) return def;
    }
    return null;
  }
}
