import { LIMITS } from '@aurinor/shared';
import { buildCommands } from './commands';
import { look } from './commands/look';
import { argWords, expandAlias, splitCommand } from './commands/parser';
import type { CommandRegistry } from './commands/registry';
import type { Config } from './config';
import type { GameData } from './data/schema';
import { GameLoop, PULSES } from './engine/loop';
import type { CharRecord, Role, Store } from './store/types';
import { cleanText, g } from './text/pt';
import { Player, type Sink } from './world/player';
import { World } from './world/world';

/** A connection that wants to know when its character leaves the world. */
export interface PlayerSink extends Sink {
  leftWorld?(): void;
}

/** Ties the world, the rules, the command table and persistence together. */
export class Game {
  readonly world: World;
  readonly loop = new GameLoop();
  readonly commands: CommandRegistry = buildCommands();
  private ticks = 0;

  constructor(
    public data: GameData,
    readonly store: Store,
    readonly config: Config,
  ) {
    this.world = new World(data);
    this.loop.every(1, () => this.pulse());
    this.loop.every(PULSES.tick, () => this.tick());
  }

  // ------------------------------------------------------------ time

  /** One command per player per pulse, then everything said during the pulse goes out. */
  private pulse(): void {
    for (const p of [...this.world.players.values()]) {
      const input = p.queue.shift();
      if (input !== undefined) this.execute(p, input);
    }
    this.dropLinkDead();
    this.world.flushAll();
  }

  private tick(): void {
    this.ticks++;
    for (const area of this.data.areas) {
      if (!area.reset || this.ticks % area.reset.everyTicks !== 0) continue;
      for (const mob of this.world.resetArea(area.id)) {
        this.world.toRoom(mob.room, mob.isNpc ? 'npc' : 'mob', `${mob.Name} chega.`);
        this.world.announceMob(mob, 'enter');
      }
    }
    for (const p of this.world.players.values()) {
      p.data.playedSeconds += 60;
      if (p.dirty) void this.save(p);
    }
  }

  private dropLinkDead(): void {
    const limit = Date.now() - this.config.linkDeadSeconds * 1000;
    for (const p of [...this.world.players.values()]) {
      if (p.linkDeadAt !== null && p.linkDeadAt < limit) void this.quit(p, `${p.name} some numa névoa.`);
    }
  }

  // ------------------------------------------------------------ commands

  /** Runs one line of player input. Never throws: a broken command must not take the pulse down. */
  execute(p: Player, input: string): void {
    const text = cleanText(input, LIMITS.commandLength);
    const parsed = splitCommand(expandAlias(text, p.data.aliases));
    if (!parsed) return;
    const def = this.commands.resolve(parsed.word, p.isAdmin);
    if (!def) {
      p.line('plain', 'Hã? Digite AJUDA para ver os comandos.');
      return;
    }
    if (p.data.position === 'sleeping' && !def.whileAsleep) {
      p.line('plain', 'Você está dormindo. Digite ACORDAR primeiro.');
      return;
    }
    const fail = (err: unknown): void => {
      console.error(`[cmd] ${def.name} failed`, err);
      if (!p.gone) p.line('bad', 'Algo deu errado com esse comando. O erro foi registrado.');
    };
    try {
      if (def.admin) void this.store.logAdmin(p.rec.accountId, p.name, text).catch((err) => console.error('[admin-log]', err));
      const result = def.run({ game: this, player: p, rest: parsed.rest, args: argWords(parsed.rest) });
      if (result instanceof Promise) result.catch(fail);
    } catch (err) {
      fail(err);
    }
  }

  // ------------------------------------------------------------ entering and leaving

  /** Puts a stored character into the world, bound to a connection. */
  enter(rec: CharRecord, role: Role, conn: PlayerSink): Player {
    const p = new Player(rec, role);
    p.conn = conn;
    // Nobody walks into the world asleep or mid-fight.
    rec.data.position = 'standing';
    this.world.add(p);
    this.world.toAll('system', `[${p.name} entrou em Aurinor.]`, [p]);
    this.world.toRoom(p.room, 'player', `${p.name} chega.`, [p]);
    this.world.announceEntity(p, 'enter');
    p.line('good', `${g(p.gender, 'Bem-vindo', 'Bem-vinda')} a Aurinor, ${p.name}. Digite AJUDA para ver os comandos.`);
    look(this, p);
    this.world.sendScene(p);
    p.send(this.world.vitalsView(p));
    this.broadcastWho();
    return p;
  }

  /** Binds a connection to a character that is already in the world: reconnection or another device. */
  attach(p: Player, conn: PlayerSink): void {
    const wasAway = p.linkDeadAt !== null;
    p.conn = conn;
    p.linkDeadAt = null;
    p.send({ t: 'text', lines: p.replay(), replay: true });
    this.world.sendScene(p);
    p.send(this.world.vitalsView(p));
    p.send({ t: 'who', online: this.world.players.size });
    if (wasAway) {
      this.world.toRoom(p.room, 'system', `${p.name} recuperou a conexão.`, [p]);
      this.world.announceEntity(p, 'update');
    }
    p.line('system', 'Você está de volta.');
  }

  /** The connection dropped. The character stays where it is for a while, as in any Diku. */
  detach(p: Player): void {
    if (p.gone) return;
    p.conn = null;
    p.linkDeadAt = Date.now();
    this.world.toRoom(p.room, 'system', `${p.name} perdeu a conexão.`, [p]);
    this.world.announceEntity(p, 'update');
    void this.save(p);
  }

  /** Takes the character out of the world and saves it. */
  async quit(p: Player, farewell: string): Promise<void> {
    if (p.gone) return;
    const conn = p.conn as PlayerSink | null;
    p.flush();
    this.world.toRoom(p.room, 'player', farewell, [p]);
    this.world.announceEntity(p, 'leave');
    this.world.remove(p);
    this.world.toAll('system', `[${p.name} saiu de Aurinor.]`);
    this.broadcastWho();
    await this.save(p);
    conn?.leftWorld?.();
  }

  async save(p: Player): Promise<void> {
    p.dirty = false;
    try {
      await this.store.saveCharacter(p.rec);
    } catch (err) {
      p.dirty = true;
      console.error(`[save] ${p.name}`, err);
    }
  }

  async saveAll(): Promise<void> {
    await Promise.all([...this.world.players.values()].map((p) => this.save(p)));
  }

  broadcastWho(): void {
    const msg = { t: 'who', online: this.world.players.size } as const;
    for (const p of this.world.players.values()) p.send(msg);
  }
}
