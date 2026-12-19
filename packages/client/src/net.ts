import { PROTOCOL_VERSION, type ByeMsg, type ClientMsg, type ServerMsg } from '@aurinor/shared';

export type LinkStatus = 'connecting' | 'online' | 'offline';

export interface SocketHandlers {
  /** Supplies a fresh access token for each connection attempt, or null when the player must log in again. */
  token(): Promise<string | null>;
  message(msg: ServerMsg): void;
  status(status: LinkStatus): void;
  /** The server said goodbye for a reason that retrying will not fix. */
  ended(bye: ByeMsg): void;
}

/** Reasons after which the client must not reconnect by itself. */
const FINAL: ReadonlySet<ByeMsg['reason']> = new Set(['auth', 'not-invited', 'banned', 'replaced', 'protocol', 'flood']);

/** WebSocket link to the game server, with automatic reconnection. */
export class GameSocket {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private timer: number | undefined;
  private pingTimer: number | undefined;
  private stopped = true;

  constructor(private handlers: SocketHandlers) {
    document.addEventListener('visibilitychange', () => {
      // Phones suspend sockets in the background; come back at once instead of waiting for the backoff.
      if (document.visibilityState === 'visible' && !this.stopped && !this.ws) this.connectNow();
    });
    window.addEventListener('online', () => {
      if (!this.stopped && !this.ws) this.connectNow();
    });
  }

  start(): void {
    this.stopped = false;
    this.connectNow();
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.timer);
    window.clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
  }

  send(msg: ClientMsg): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  private connectNow(): void {
    window.clearTimeout(this.timer);
    void this.connect();
  }

  private async connect(): Promise<void> {
    if (this.stopped || this.ws) return;
    this.handlers.status('connecting');
    const token = await this.handlers.token().catch(() => null);
    if (this.stopped || this.ws) return;
    if (!token) {
      this.stopped = true;
      this.handlers.ended({ t: 'bye', reason: 'auth', text: 'Sua sessão expirou. Entre de novo.' });
      return;
    }
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    let bye: ByeMsg | null = null;

    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', protocol: PROTOCOL_VERSION, token } satisfies ClientMsg));
      this.pingTimer = window.setInterval(() => this.send({ t: 'ping', ts: Date.now() }), 20_000);
    };
    ws.onmessage = (event) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(event.data)) as ServerMsg;
      } catch {
        return;
      }
      if (msg.t === 'welcome') {
        this.attempt = 0;
        this.handlers.status('online');
      }
      if (msg.t === 'bye') bye = msg;
      this.handlers.message(msg);
    };
    ws.onclose = () => {
      window.clearInterval(this.pingTimer);
      if (this.ws === ws) this.ws = null;
      if (this.stopped) return;
      if (bye && FINAL.has(bye.reason)) {
        this.stopped = true;
        this.handlers.ended(bye);
        return;
      }
      this.handlers.status('offline');
      const delay = Math.min(15_000, 1000 * 2 ** Math.min(this.attempt++, 4)) + Math.random() * 500;
      this.timer = window.setTimeout(() => void this.connect(), delay);
    };
  }
}
