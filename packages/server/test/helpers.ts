import path from 'node:path';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg, type TextMsg } from '@aurinor/shared';
import { vi } from 'vitest';
import { loadConfig, type Config } from '../src/config';
import { loadGameData } from '../src/data/loader';
import { Game } from '../src/game';
import { DevAuth } from '../src/net/auth';
import { Gateway, type Connection } from '../src/net/gateway';
import { FileStore } from '../src/store/fileStore';

export const DATA_DIR = path.resolve('data');

/** A controllable clock, so that rate limits and timeouts do not depend on how fast the test runs. */
export const clock = {
  now: 1_800_000_000_000,
  install(): void {
    vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
  },
  advance(ms: number): void {
    clock.now += ms;
  },
};

export const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/**
 * A game on the real data files. Characters start in the temple unless `startRoom` says
 * otherwise, so that tests about the engine do not depend on where the school puts newcomers.
 */
export function makeGame(overrides: Partial<Config> = {}, startRoom: string | null = 'valdoren:temple') {
  const { data } = loadGameData(DATA_DIR);
  if (startRoom) data.tables.creation.startRoom = startRoom;
  const store = new FileStore();
  const config: Config = { ...loadConfig({ AUTH_MODE: 'dev', DATA_DIR }), ...overrides };
  const game = new Game(data, store, config);
  const gateway = new Gateway(game, new DevAuth());
  return { game, gateway, store };
}

/** A player's device, without the network: frames go straight into the gateway. */
export class TestClient {
  msgs: ServerMsg[] = [];
  closed = false;
  conn: Connection;

  constructor(
    private gateway: Gateway,
    private game: Game,
    ip = '10.0.0.1',
  ) {
    this.conn = gateway.open(
      {
        send: (data) => this.msgs.push(JSON.parse(data) as ServerMsg),
        close: () => {
          this.closed = true;
          gateway.close(this.conn);
        },
      },
      ip,
    );
  }

  raw(data: string): void {
    this.gateway.receive(this.conn, data);
  }

  async send(msg: ClientMsg): Promise<void> {
    clock.advance(250);
    this.raw(JSON.stringify(msg));
    await settle();
    this.game.loop.step();
    await settle();
  }

  hello(email: string): Promise<void> {
    return this.send({ t: 'hello', protocol: PROTOCOL_VERSION, token: `dev:${email}` });
  }

  cmd(text: string): Promise<void> {
    return this.send({ t: 'cmd', text });
  }

  /** Logs in and creates a character with the recommended attributes. */
  async create(email: string, name: string, race = 'human', cls = 'warrior', gender = 'ele'): Promise<void> {
    await this.hello(email);
    for (const text of ['novo', name, gender, race, cls, 'recomendado', 'pronto', 'criar']) await this.cmd(text);
  }

  drop(): void {
    this.closed = true;
    this.gateway.close(this.conn);
  }

  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    return this.msgs.findLast((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
  }

  /** Every line of game text received so far. */
  text(): string[] {
    // A card carries its lines of plain text in one piece; here they are read one by one, as a text-only screen shows them.
    return this.msgs.filter((m): m is TextMsg => m.t === 'text').flatMap((m) => m.lines.flatMap((l) => (l.card ? l.s.split('\n') : [l.s])));
  }

  clear(): void {
    this.msgs = [];
  }
}
