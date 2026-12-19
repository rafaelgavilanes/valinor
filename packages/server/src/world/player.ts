import { LIMITS, type ServerMsg, type TextClass, type TextLine } from '@aurinor/shared';
import type { CharData, CharRecord, Role } from '../store/types';
import type { Gender } from '../text/pt';
import type { Room } from './world';

/** Whatever carries messages to a client. A WebSocket connection in production, an array in tests. */
export interface Sink {
  send(msg: ServerMsg): void;
}

/** A character that is in the world right now. */
export class Player {
  room!: Room;
  conn: Sink | null = null;
  /** Timestamp of the connection drop, while the character waits in the world for the player to return. */
  linkDeadAt: number | null = null;
  /** Commands waiting for their pulse. */
  queue: string[] = [];
  /** Name of whoever last whispered to this player, for `responder`. */
  lastTell: string | null = null;
  /** Next line each talkative creature will say to this player, by creature definition. */
  readonly talked = new Map<string, number>();
  dirty = false;
  /** Set once the character has left the world, so that late async work can tell. */
  gone = false;
  readonly enteredAt = Date.now();
  private out: TextLine[] = [];
  private history: TextLine[] = [];

  constructor(
    public rec: CharRecord,
    public role: Role,
  ) {}

  get id(): string {
    return this.rec.id;
  }
  get name(): string {
    return this.rec.name;
  }
  /** Grammatical gender for the texts about this character. */
  get gender(): Gender {
    return this.rec.data.gender ?? 'm';
  }
  get data(): CharData {
    return this.rec.data;
  }
  get isAdmin(): boolean {
    return this.role === 'admin';
  }

  /** Queues a line of text. Lines go out together when the pulse ends. */
  line(c: TextClass, s: string): void {
    this.out.push({ c, s });
  }

  send(msg: ServerMsg): void {
    this.conn?.send(msg);
  }

  flush(): void {
    if (!this.out.length) return;
    const lines = this.out;
    this.out = [];
    this.history.push(...lines);
    if (this.history.length > LIMITS.replayLines) this.history.splice(0, this.history.length - LIMITS.replayLines);
    this.send({ t: 'text', lines });
  }

  /** Lines to show again after a reconnection, including what happened while away. */
  replay(): TextLine[] {
    this.flush();
    return this.history.slice();
  }
}
