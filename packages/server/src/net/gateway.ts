import { LIMITS, PROTOCOL_VERSION, type ByeReason, type MenuMsg, type PadButton, type Prefs, type ServerMsg } from '@aurinor/shared';
import { z } from 'zod';
import { creationInput, creationMenu, startCreation, type Creation } from '../account/creation';
import type { GameData } from '../data/schema';
import type { Game, PlayerSink } from '../game';
import { NameTakenError, type Account, type CharSummary } from '../store/types';
import { cleanText, kindName, normalize } from '../text/pt';
import type { Player } from '../world/player';
import type { AuthProvider, Identity } from './auth';

const clientMsg = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), protocol: z.number().int(), token: z.string().min(1).max(4096) }),
  z.object({ t: z.literal('cmd'), text: z.string().max(LIMITS.commandLength * 2), step: z.number().int().min(0).max(1_000_000).optional() }),
  z.object({ t: z.literal('ping'), ts: z.number() }),
  z.object({
    t: z.literal('prefs'),
    prefs: z
      .object({
        pad: z
          .object({
            dirs: z.boolean(),
            list: z.array(z.object({ label: z.string().max(LIMITS.padLabel * 2), cmd: z.string().max(LIMITS.padCommand * 2) }).strict()).max(LIMITS.padButtons),
          })
          .strict()
          .optional(),
        padClosed: z.boolean().optional(),
        questOpen: z.boolean().optional(),
        sound: z.boolean().optional(),
        vibrate: z.boolean().optional(),
      })
      .strict(),
  }),
]);

/**
 * Preferences as they are stored: every text cleaned like any other text a player sends, and capped.
 * A command that ends in a space keeps it: that is how a button says "leave this in the field".
 */
export function cleanPrefs(raw: Prefs): Prefs {
  const out: Prefs = {};
  if (raw.pad) {
    const list: PadButton[] = [];
    for (const item of raw.pad.list) {
      const label = cleanText(item.label, LIMITS.padLabel);
      const typed = cleanText(item.cmd, LIMITS.padCommand);
      const cmd = typed && /\s$/.test(item.cmd) && typed.length < LIMITS.padCommand ? `${typed} ` : typed;
      if (label && typed) list.push({ label, cmd });
    }
    out.pad = { dirs: raw.pad.dirs, list };
  }
  for (const key of ['padClosed', 'questOpen', 'sound', 'vibrate'] as const) if (raw[key] !== undefined) out[key] = raw[key];
  return out;
}

/** The socket under a connection. Kept minimal so tests can stand in for it. */
export interface Transport {
  send(data: string): void;
  close(): void;
}

type State = 'hello' | 'account' | 'creating' | 'playing' | 'closed';

const HELLO_TIMEOUT_MS = 10_000;
const FLOOD_STRIKES = 60;

export class Connection implements PlayerSink {
  state: State = 'hello';
  identity?: Identity;
  account?: Account;
  player?: Player;
  creation?: Creation;
  chars: CharSummary[] = [];
  /** Set while the account menu is asking which character to delete, and then for its name. */
  deleting?: { id?: string; error?: string };
  /** True while an async step (login, database) is running; input is ignored meanwhile. */
  busy = false;
  private tokens: number = LIMITS.commandsPerSecond;
  private refilledAt = Date.now();
  private strikes = 0;
  private helloTimer: NodeJS.Timeout;

  constructor(
    private gateway: Gateway,
    private transport: Transport,
    readonly ip: string,
  ) {
    this.helloTimer = setTimeout(() => {
      if (this.state === 'hello') this.bye('protocol', 'A conexão demorou demais para se identificar.');
    }, HELLO_TIMEOUT_MS);
    this.helloTimer.unref();
  }

  send(msg: ServerMsg): void {
    if (!this.isClosed) this.transport.send(JSON.stringify(msg));
  }

  bye(reason: ByeReason, text: string): void {
    this.send({ t: 'bye', reason, text });
    this.transport.close();
  }

  /** Token bucket. Returns false when the client is sending faster than allowed. */
  allow(): 'ok' | 'slow' | 'flood' {
    const now = Date.now();
    this.tokens = Math.min(LIMITS.commandsPerSecond * 1.5, this.tokens + ((now - this.refilledAt) / 1000) * LIMITS.commandsPerSecond);
    this.refilledAt = now;
    if (this.tokens >= 1) {
      this.tokens -= 1;
      this.strikes = Math.max(0, this.strikes - 0.2);
      return 'ok';
    }
    this.strikes++;
    return this.strikes > FLOOD_STRIKES ? 'flood' : 'slow';
  }

  leftWorld(): void {
    this.player = undefined;
    void this.gateway.showAccountMenu(this);
  }

  /** A getter, so that checks after an await are not narrowed away by the compiler. */
  get isClosed(): boolean {
    return this.state === 'closed';
  }

  closed(): void {
    this.state = 'closed';
    clearTimeout(this.helloTimer);
  }
}

/** Speaks the protocol: turns frames into logins, menu answers and queued commands. */
export class Gateway {
  /** One live connection per account: a second login replaces the first. */
  private byAccount = new Map<string, Connection>();
  readonly connections = new Set<Connection>();

  constructor(
    private game: Game,
    private auth: AuthProvider,
  ) {}

  open(transport: Transport, ip: string): Connection {
    const conn = new Connection(this, transport, ip);
    this.connections.add(conn);
    return conn;
  }

  close(conn: Connection): void {
    if (conn.isClosed) return;
    conn.closed();
    this.connections.delete(conn);
    if (conn.account && this.byAccount.get(conn.account.id) === conn) this.byAccount.delete(conn.account.id);
    if (conn.player) {
      this.game.detach(conn.player);
      conn.player = undefined;
    }
  }

  receive(conn: Connection, raw: string): void {
    if (conn.isClosed) return;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return conn.bye('protocol', 'Mensagem inválida.');
    }
    const parsed = clientMsg.safeParse(json);
    if (!parsed.success) return conn.bye('protocol', 'Mensagem inválida.');
    const msg = parsed.data;

    if (msg.t === 'ping') return conn.send({ t: 'pong', ts: msg.ts });

    const rate = conn.allow();
    if (rate === 'flood') return conn.bye('flood', 'Você foi desconectado por mandar comandos demais.');
    if (rate === 'slow') return conn.send({ t: 'text', lines: [{ c: 'system', s: 'Calma! Você está mandando comandos rápido demais.' }] });

    if (msg.t === 'hello') {
      if (conn.state !== 'hello' || conn.busy) return conn.bye('protocol', 'Identificação repetida.');
      return this.guard(conn, () => this.hello(conn, msg.protocol, msg.token));
    }
    if (conn.busy) return;

    if (msg.t === 'prefs') {
      // Only a character in the world has somewhere to keep them.
      const p = conn.state === 'playing' ? conn.player : null;
      if (!p) return;
      p.data.prefs = cleanPrefs(msg.prefs);
      p.dirty = true;
      return;
    }

    const text = cleanText(msg.text, LIMITS.commandLength);
    if (!text) return;
    switch (conn.state) {
      case 'playing': {
        const p = conn.player!;
        if (p.queue.length >= LIMITS.commandQueue) return conn.send({ t: 'text', lines: [{ c: 'system', s: 'Fila de comandos cheia. Espere um instante.' }] });
        p.queue.push(msg.step === undefined ? { text } : { text, step: msg.step });
        return;
      }
      case 'account':
        return this.guard(conn, () => this.accountInput(conn, text));
      case 'creating':
        return this.guard(conn, () => this.creationStep(conn, text));
      default:
        return conn.bye('protocol', 'Identifique-se primeiro.');
    }
  }

  /** Runs an async step for a connection, ignoring its input until the step ends. */
  private guard(conn: Connection, step: () => Promise<void>): void {
    conn.busy = true;
    step()
      .catch((err) => {
        console.error('[gateway]', err);
        conn.bye('error', 'O servidor teve um problema. Tente entrar de novo em instantes.');
      })
      .finally(() => {
        conn.busy = false;
      });
  }

  private async hello(conn: Connection, protocol: number, token: string): Promise<void> {
    if (protocol !== PROTOCOL_VERSION) return conn.bye('protocol', 'Seu jogo está desatualizado. Recarregue a página.');
    const identity = await this.auth.verify(token);
    if (conn.isClosed) return;
    if (!identity) return conn.bye('auth', 'Sua sessão expirou. Entre de novo.');

    const { store, config } = this.game;
    const isAdminEmail = config.adminEmails.includes(identity.email);
    let account = await store.getAccount(identity.userId);
    if (!account) {
      if (!(config.openSignup || isAdminEmail || (await store.isInvited(identity.email)))) {
        return conn.bye('not-invited', 'Este e-mail ainda não foi convidado. Peça um convite a quem administra o jogo.');
      }
      account = await store.createAccount(identity.userId, isAdminEmail ? 'admin' : 'player');
    } else {
      if (account.banned) return conn.bye('banned', 'Esta conta está suspensa.');
      if (isAdminEmail && account.role !== 'admin') {
        await store.setRole(account.id, 'admin');
        account.role = 'admin';
      }
      void store.touchAccount(account.id).catch(() => {});
    }
    if (conn.isClosed) return;

    conn.identity = identity;
    conn.account = account;
    conn.send({ t: 'welcome', protocol: PROTOCOL_VERSION, game: 'Aurinor', role: account.role });

    // A new login takes over: the older connection is told and dropped, the character stays put.
    const previous = this.byAccount.get(account.id);
    let active: Player | undefined;
    if (previous && previous !== conn) {
      active = previous.player;
      previous.player = undefined;
      previous.bye('replaced', 'Você entrou em outro aparelho. Esta sessão foi encerrada.');
    }
    this.byAccount.set(account.id, conn);
    active ??= [...this.game.world.players.values()].find((p) => p.rec.accountId === account.id);
    if (active) {
      active.role = account.role;
      conn.player = active;
      conn.state = 'playing';
      this.game.attach(active, conn);
      return;
    }
    await this.showAccountMenu(conn);
  }

  async showAccountMenu(conn: Connection): Promise<void> {
    if (conn.isClosed || !conn.account) return;
    conn.state = 'account';
    conn.creation = undefined;
    conn.deleting = undefined;
    conn.chars = await this.game.store.listCharacters(conn.account.id);
    const { data } = this.game;
    const max = data.tables.charactersPerAccount;
    const menu: MenuMsg = {
      t: 'menu',
      id: 'account',
      title: 'Aurinor',
      lines: conn.chars.length ? ['Com quem você vai jogar?'] : ['Você ainda não tem personagem. Vamos criar o primeiro.'],
      options: [
        ...conn.chars.map((c, i) => ({
          cmd: String(i + 1),
          label: c.name,
          hint: this.describe(c),
        })),
        ...(conn.chars.length ? [{ cmd: 'apagar', label: 'Apagar personagem', hint: 'Para quem você não quer mais. Pede o nome antes de apagar.' }] : []),
        { cmd: 'novo', label: 'Criar personagem', primary: conn.chars.length === 0, disabled: conn.chars.length >= max, ...(conn.chars.length >= max ? { hint: `O limite é de ${max} personagens por conta.` } : {}) },
      ],
    };
    conn.send(menu);
  }

  private describe(c: CharSummary): string {
    const { data } = this.game;
    return `${kindName(data.races[c.race], c.gender, c.race)} ${kindName(data.classes[c.cls], c.gender, c.cls)}, nível ${c.level}`;
  }

  /** The two questions before a character is deleted: which one, and its name written out. */
  private deleteMenu(conn: Connection): MenuMsg {
    const del = conn.deleting!;
    const back = { cmd: 'voltar', label: 'Voltar' };
    const chosen = conn.chars.find((c) => c.id === del.id);
    if (!chosen) {
      return {
        t: 'menu',
        id: 'delete-pick',
        title: 'Apagar personagem',
        lines: ['Qual personagem você quer apagar?'],
        options: [...conn.chars.map((c, i) => ({ cmd: String(i + 1), label: c.name, hint: this.describe(c) })), back],
      };
    }
    return {
      t: 'menu',
      id: 'delete-confirm',
      title: `Apagar ${chosen.name}?`,
      lines: [
        `${chosen.name}, ${this.describe(chosen)}.`,
        'Não tem volta: somem o personagem, o que ele carrega e o que guardou no banco e no baú.',
        `Para confirmar, escreva o nome: ${chosen.name}.`,
      ],
      ...(del.error ? { error: del.error } : {}),
      options: [back],
      input: { placeholder: 'Nome do personagem', maxLength: 12 },
    };
  }

  private async deleteStep(conn: Connection, text: string): Promise<void> {
    const del = conn.deleting!;
    const word = normalize(text);
    const chosen = conn.chars.find((c) => c.id === del.id);
    if (!chosen) {
      if (word === 'voltar') return this.showAccountMenu(conn);
      const picked = /^\d+$/.test(word) ? conn.chars[Number(word) - 1] : conn.chars.find((c) => normalize(c.name) === word);
      if (picked) del.id = picked.id;
      return conn.send(this.deleteMenu(conn));
    }
    if (word === 'voltar') {
      // With one character there was no list to go back to.
      if (conn.chars.length === 1) return this.showAccountMenu(conn);
      conn.deleting = {};
      return conn.send(this.deleteMenu(conn));
    }
    if (word !== normalize(chosen.name)) {
      del.error = 'O nome não confere. Nada foi apagado.';
      return conn.send(this.deleteMenu(conn));
    }
    // Still in the world, in another window or waiting out a lost connection: it leaves first.
    const inWorld = this.game.world.players.get(chosen.id);
    if (inWorld) await this.game.quit(inWorld, `${inWorld.name} deixa Aurinor.`);
    const done = await this.game.store.deleteCharacter(chosen.id, conn.account!.id);
    if (done) console.log(`[conta] ${chosen.name} (${chosen.id}) foi apagado pelo dono.`);
    await this.showAccountMenu(conn);
  }

  private async accountInput(conn: Connection, text: string): Promise<void> {
    if (conn.deleting) return this.deleteStep(conn, text);
    const word = normalize(text);
    if ((word === 'apagar' || word === 'deletar') && conn.chars.length) {
      conn.deleting = conn.chars.length === 1 ? { id: conn.chars[0]!.id } : {};
      return conn.send(this.deleteMenu(conn));
    }
    if (word === 'novo' || word === 'criar') {
      if (conn.chars.length >= this.game.data.tables.charactersPerAccount) return this.showAccountMenu(conn);
      conn.creation = startCreation();
      conn.state = 'creating';
      conn.send(creationMenu(conn.creation, this.game.data));
      return;
    }
    const chosen = /^\d+$/.test(word) ? conn.chars[Number(word) - 1] : conn.chars.find((c) => normalize(c.name).startsWith(word));
    if (!chosen) return this.showAccountMenu(conn);
    await this.enterWorld(conn, chosen.id);
  }

  private async creationStep(conn: Connection, text: string): Promise<void> {
    const creation = conn.creation!;
    const { store, data, commands } = this.game;
    const result = await creationInput(creation, text, data, { isNameTaken: (n) => store.isNameTaken(n), commandWords: [...commands.words(), ...residentWords(data)] });
    if (conn.isClosed) return;
    if (result.kind === 'cancel') return this.showAccountMenu(conn);
    if (result.kind === 'continue') return conn.send(creationMenu(creation, data));

    // The limit is checked again here: two tabs could otherwise each create a character.
    if ((await store.listCharacters(conn.account!.id)).length >= data.tables.charactersPerAccount) return this.showAccountMenu(conn);
    try {
      const rec = await store.createCharacter({ accountId: conn.account!.id, level: 1, ...result.character });
      await this.enterWorld(conn, rec.id);
    } catch (err) {
      if (!(err instanceof NameTakenError)) throw err;
      creation.step = 'name';
      creation.error = `Alguém acabou de pegar o nome ${creation.name}. Escolha outro.`;
      conn.send(creationMenu(creation, data));
    }
  }

  private async enterWorld(conn: Connection, characterId: string): Promise<void> {
    const rec = await this.game.store.loadCharacter(characterId);
    if (conn.isClosed) return;
    // The record must belong to this account, whatever the client asked for.
    if (!rec || rec.accountId !== conn.account!.id) return this.showAccountMenu(conn);
    conn.creation = undefined;
    conn.state = 'playing';
    conn.player = this.game.world.players.get(rec.id) ?? this.game.enter(rec, conn.account!.role, conn);
    if (conn.player.conn !== conn) this.game.attach(conn.player, conn);
  }

  /** Tells everyone the server is going away and closes every connection. */
  shutdown(text: string): void {
    for (const conn of [...this.connections]) conn.bye('shutdown', text);
  }
}

/** Words that name the world's own creatures: no player may take them as a name. */
function residentWords(data: GameData): string[] {
  const words = new Set<string>();
  for (const area of data.areas) for (const mob of Object.values(area.mobs)) for (const k of mob.keywords) words.add(normalize(k));
  // A skill is used by typing its name, so nobody is called by one.
  for (const skill of Object.values(data.skills)) for (const k of [skill.name, ...skill.aliases]) words.add(normalize(k).split(/\s+/)[0]!);
  // The same goes for gestures, and for the words that stand for "nobody" and "everybody" in a command.
  for (const [id, social] of Object.entries(data.socials)) for (const k of [id, ...social.aliases]) words.add(normalize(k));
  for (const k of ['tudo', 'todos', 'ninguem', 'mim', 'grupo']) words.add(k);
  return [...words];
}
