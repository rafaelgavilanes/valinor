import { LIMITS } from '@aurinor/shared';
import { buildCommands } from './commands';
import { look } from './commands/look';
import { argWords, expandAlias, splitCommand } from './commands/parser';
import type { CommandRegistry } from './commands/registry';
import { doSocial, findSocial } from './commands/social';
import type { Config } from './config';
import { DataError, loadGameData, type Problem } from './data/loader';
import type { GameData } from './data/schema';
import { combatRound, stopFighting, hurt } from './engine/combat';
import { restoreCorpses, stowCorpses } from './engine/corpses';
import { GameLoop, PULSE_MS, PULSES } from './engine/loop';
import { assistRound, leaveWorld } from './engine/group';
import { aggression, hunt, wander } from './engine/mobs';
import { faintRound, isFainted, mayWake } from './engine/faint';
import { onEnter, questMark, questsView } from './engine/quests';
import { hasFound } from './engine/once';
import { petView } from './engine/pets';
import { findSkill, useSkill } from './engine/skills';
import type { Rng } from './engine/rules';
import { worldTick } from './engine/tick';
import { upgradeCharData } from './store/migrate';
import type { CharRecord, Role, Store } from './store/types';
import { cleanText, g } from './text/pt';
import { EQUIP_POSITIONS, type Item } from './world/item';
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
  /** Every die the game rolls comes from here. Tests swap it for a fixed sequence. */
  rng: Rng = Math.random;
  /** World ticks (one a minute) since the server came up. */
  ticks = 0;
  /** Set by whoever runs the process: what a shutdown asked from inside the game does. */
  onShutdown: ((reason: string) => void) | null = null;
  /** Set where accounts have passwords: gives an account a new random password, or null when the e-mail has none. */
  resetPassword: ((email: string) => Promise<string | null>) | null = null;
  /** Pulses left until the shutdown an administrator asked for. */
  private shutdownIn: number | null = null;

  constructor(
    public data: GameData,
    readonly store: Store,
    readonly config: Config,
  ) {
    this.world = new World(data);
    this.world.onPlace = (p, room) => onEnter(this, p, room);
    this.world.questMark = (viewer, mobKey) => questMark(this, viewer, mobKey);
    this.world.petView = (owner, viewer) => petView(this, owner, viewer);
    this.world.foundBy = (viewer, item) => hasFound(this, viewer, item);
    this.world.questsView = (p) => questsView(this, p);
    this.loop.every(PULSES.round, () => this.round());
    this.loop.every(PULSES.mobile, () => wander(this));
    this.loop.every(PULSES.hunt, () => hunt(this));
    this.loop.every(Math.round((data.tables.faint.seconds * 1000) / PULSE_MS), () => faintRound(this));
    this.loop.every(PULSES.tick, () => this.tick());
    // Last, so that whatever the other tasks wrote goes out in the same pulse.
    this.loop.every(1, () => this.pulse());
  }

  // ------------------------------------------------------------ administration

  /**
   * Reads every data file again and swaps the world for the new one, with everybody inside.
   * With errors in the files nothing changes, and the errors come back.
   */
  reload(): { problems: Problem[] } | { rooms: number; warnings: Problem[] } {
    let loaded: ReturnType<typeof loadGameData>;
    try {
      loaded = loadGameData(this.config.dataDir);
    } catch (err) {
      if (err instanceof DataError) return { problems: err.problems };
      throw err;
    }
    this.data = loaded.data;
    this.world.build(loaded.data);
    for (const p of this.world.players.values()) {
      p.offered = null;
      p.questsDirty = true;
      p.skillsDirty = true;
      p.vitalsDirty = true;
      this.world.sendScene(p);
    }
    return { rooms: this.world.rooms.size, warnings: loaded.warnings };
  }

  /** Starts the countdown to a shutdown, or calls it off with null. */
  scheduleShutdown(minutes: number | null): void {
    this.shutdownIn = minutes === null ? null : Math.max(1, Math.round((minutes * 60_000) / PULSE_MS));
  }

  get shutdownPending(): boolean {
    return this.shutdownIn !== null;
  }

  private countdown(): void {
    if (this.shutdownIn === null) return;
    const left = --this.shutdownIn;
    const seconds = Math.round((left * PULSE_MS) / 1000);
    const perSecond = 1000 / PULSE_MS;
    if (left <= 0) {
      this.shutdownIn = null;
      this.onShutdown?.('O servidor está sendo reiniciado. Volte em um minuto.');
      return;
    }
    if (left % perSecond !== 0) return;
    if (seconds % 60 === 0) this.world.toAll('title', `*** O servidor reinicia em ${seconds / 60} minuto${seconds === 60 ? '' : 's'}. Procure um lugar seguro. ***`);
    else if (seconds === 30 || seconds === 10) this.world.toAll('title', `*** O servidor reinicia em ${seconds} segundos. ***`);
  }

  // ------------------------------------------------------------ time

  /** One command per player per pulse, then everything said during the pulse goes out. */
  private pulse(): void {
    const steps: Array<[Player, number, boolean]> = [];
    for (const p of [...this.world.players.values()]) {
      // A skill or spell takes its time: what was typed meanwhile waits in line.
      if (p.wait > 0) {
        p.wait--;
        continue;
      }
      const input = p.queue.shift();
      if (input === undefined) continue;
      const from = p.room.id;
      this.execute(p, input.text);
      // A step of a path: the client waits to hear whether it moved before sending the next one.
      if (input.step !== undefined) steps.push([p, input.step, p.room.id !== from]);
    }
    this.dropLinkDead();
    this.countdown();
    this.world.flushAll();
    // After the text, so that the reason a step failed is on the screen before the path is called off.
    for (const [p, n, moved] of steps) if (!p.gone) p.send({ t: 'step', n, moved });
  }

  /** One round: blows are traded, and creatures pick their prey. */
  round(): void {
    combatRound(this);
    assistRound(this);
    aggression(this);
    for (const p of this.world.players.values()) {
      if (p.fighting) continue;
      if (p.dazed > 0) p.dazed--;
      else if (p.steady > 0) p.steady--;
    }
  }

  private tick(): void {
    this.ticks++;
    worldTick(this);
    for (const area of this.data.areas) {
      if (!area.reset || this.ticks % area.reset.everyTicks !== 0) continue;
      const { mobs, rooms } = this.world.resetArea(area.id);
      for (const mob of mobs) {
        this.world.toRoom(mob.room, mob.isNpc ? 'npc' : 'mob', `${mob.Name} chega.`);
        this.world.announceMob(mob, 'enter');
      }
      for (const room of rooms) this.world.refreshRoom(room);
    }
    for (const p of this.world.players.values()) if (p.dirty) void this.save(p);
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
    p.lastInputAt = Date.now();
    const expanded = expandAlias(text, p.data.aliases);
    const parsed = splitCommand(expanded);
    if (!parsed) return;
    // A whole command word wins, then a whole skill name of the character's class, then the beginning of a command,
    // then the beginning of one of its skills. A skill of another class answers last, only to say whose it is.
    let words = [parsed.word, ...argWords(parsed.rest)];
    // ACENDER is how a torch is lit, and ACENDER FOGUEIRA is the trade of the campfire.
    if (words[0] === 'acender' && /^fog/.test(words[1] ?? '')) words = words.slice(1);
    const word = words[0]!;
    const kinds: Array<'skill' | 'spell' | 'passive'> = ['skill', 'spell', 'passive'];
    let def = this.commands.whole(word, p.isAdmin);
    let skill = def ? null : findSkill(this, p, words, kinds, true, true);
    // A gesture answers to its whole word before anything is guessed from a beginning, and to its beginning last of all.
    let social = def || skill ? null : findSocial(this, word, true);
    if (!def && !skill && !social) def = this.commands.resolve(word, p.isAdmin);
    if (!def && !skill && !social) skill = findSkill(this, p, words, kinds, false, true);
    if (!def && !skill && !social) social = findSocial(this, word);
    if (!def && !skill && !social) skill = findSkill(this, p, words, kinds, true);
    if (!def && !skill && !social) {
      p.line('plain', 'Hã? Digite AJUDA para ver os comandos.');
      return;
    }
    if (def?.name !== 'repetir') p.lastCommand = text;
    if (p.data.position === 'sleeping' && !def?.whileAsleep && !def?.admin) {
      p.line('plain', 'Você está dormindo. Digite ACORDAR primeiro.');
      return;
    }
    if (isFainted(p) && !def?.whileFainted && !def?.admin) {
      p.line('bad', mayWake(this, p) ? 'Você está sem sentidos. Com sorte, logo volta a si.' : 'Você está sem sentidos. Só um socorro salva você, ou DESISTIR.', [{ cmd: 'desistir', label: 'Desistir' }]);
      return;
    }
    if (skill) {
      try {
        useSkill(this, p, skill.id, skill.def, words.slice(skill.used));
      } catch (err) {
        console.error(`[skill] ${skill.id} failed`, err);
        if (!p.gone) p.line('bad', 'Algo deu errado com essa perícia. O erro foi registrado.');
      }
      return;
    }
    if (social) {
      doSocial(this, p, social.def, argWords(parsed.rest));
      return;
    }
    if (!def) return;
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
    upgradeCharData(rec.data, this.data.tables, rec.cls, this.data.skills, rec.level);
    const p = new Player(rec, role);
    p.conn = conn;
    // Nobody walks into the world asleep or mid-fight.
    rec.data.position = 'standing';
    rec.data.hp = Math.max(1, rec.data.hp);
    p.inventory = rec.data.inventory.map((s) => this.world.loadItem(s)).filter((i): i is Item => i !== null);
    for (const pos of EQUIP_POSITIONS) {
      const saved = rec.data.equipment[pos];
      const item = saved ? this.world.loadItem(saved) : null;
      if (item) p.equipment[pos] = item;
    }
    this.world.add(p);
    restoreCorpses(this, p);
    this.world.toAll('system', `[${p.name} entrou em Aurinor.]`, [p]);
    this.world.toRoom(p.room, 'player', `${p.name} chega.`, [p]);
    this.world.announceEntity(p, 'enter');
    p.line('good', `${g(p.gender, 'Bem-vindo', 'Bem-vinda')} a Aurinor, ${p.name}. Digite AJUDA para ver os comandos.`);
    look(this, p);
    this.world.sendScene(p);
    p.send(this.world.vitalsView(p));
    p.send({ t: 'prefs', prefs: p.data.prefs ?? null });
    p.skillsDirty = true;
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
    p.send(this.world.skillsView(p));
    p.send({ t: 'prefs', prefs: p.data.prefs ?? null });
    p.groupDirty = true;
    p.questsSent = '';
    p.questsDirty = true;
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
    // Leaving is no way out of a deep wound.
    if (isFainted(p) && !mayWake(this, p)) hurt(this, p, p.maxHp * 10, null, true);
    const conn = p.conn as PlayerSink | null;
    p.flush();
    const room = p.room;
    leaveWorld(this, p);
    // Whoever was fighting the character lowers the weapon.
    stopFighting(this, p);
    for (const mob of room.mobs) if (mob.fighting === p) stopFighting(this, mob);
    this.world.toRoom(room, 'player', farewell, [p]);
    this.world.announceEntity(p, 'leave');
    this.world.remove(p);
    stowCorpses(this, p);
    if (room.def.dark) this.world.relight(room);
    this.world.toAll('system', `[${p.name} saiu de Aurinor.]`);
    this.broadcastWho();
    await this.save(p);
    conn?.leftWorld?.();
  }

  async save(p: Player): Promise<void> {
    p.dirty = false;
    p.sync();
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
