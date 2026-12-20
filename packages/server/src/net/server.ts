import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import { LIMITS, PROTOCOL_VERSION, type ClientConfig } from '@aurinor/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Config } from '../config';
import type { Gateway } from './gateway';
import type { Signup } from './signup';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

/** An e-mail and a password fit in far less than this. */
const SIGNUP_BYTES = 2048;

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    // The last entry is the one written by the proxy right in front of the server (Traefik, on EasyPanel);
    // anything before it came from the visitor and proves nothing.
    const fwd = req.headers['x-forwarded-for'];
    const last = (Array.isArray(fwd) ? fwd.join(',') : (fwd ?? '')).split(',').pop()!.trim();
    if (last) return last;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

/** Browsers always send Origin on WebSocket handshakes; it must be the game's own address. */
function originAllowed(req: IncomingMessage, config: Config): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Not a browser: there is no page that could be abusing a player's session.
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  if (host === req.headers.host) return true;
  if (config.allowedOrigins.includes(origin.toLowerCase())) return true;
  return !config.production && /^(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)(:\d+)?$/.test(host);
}

export interface RunningServer {
  http: Server;
  close(): Promise<void>;
}

export function startServer(config: Config, gateway: Gateway, signup?: Signup): Promise<RunningServer> {
  const clientConfig: ClientConfig = {
    game: 'Aurinor',
    protocol: PROTOCOL_VERSION,
    authMode: config.authMode,
    ...(config.supabase ? { supabaseUrl: config.supabase.url, supabaseKey: config.supabase.publishableKey } : {}),
  };
  const connectSrc = ["'self'", 'ws:', 'wss:', ...(config.supabase ? [config.supabase.url] : [])].join(' ');
  const csp = `default-src 'self'; connect-src ${connectSrc}; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`;

  const serveFile = (res: ServerResponse, file: string, cache: string): void => {
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': cache,
      'content-security-policy': csp,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    });
    createReadStream(file).pipe(res);
  };

  const http = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (req.method === 'POST' && url.pathname === '/auth/signup' && signup) {
      // Only the game's own page may ask, and only with a small JSON body.
      const json = (status: number, body: unknown): void => {
        res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body));
      };
      if (!req.headers.origin || !originAllowed(req, config)) return json(403, { error: 'Pedido recusado.' });
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return json(415, { error: 'Pedido inválido.' });
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > SIGNUP_BYTES) {
          json(413, { error: 'Pedido grande demais.' });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (size > SIGNUP_BYTES) return;
        signup(clientIp(req, config.trustProxy), Buffer.concat(chunks).toString('utf8')).then(
          (reply) => json(reply.status, reply.body),
          () => json(500, { error: 'Não deu certo agora. Tente de novo em instantes.' }),
        );
      });
      req.on('error', () => undefined);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
      return;
    }
    if (url.pathname === '/config.json') {
      res.writeHead(200, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }).end(JSON.stringify(clientConfig));
      return;
    }
    // Static client. The resolved path must stay inside the client directory.
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const wanted = path.normalize(path.join(config.clientDir, pathname === '/' ? 'index.html' : pathname));
    if (wanted.startsWith(config.clientDir + path.sep) && existsSync(wanted) && statSync(wanted).isFile()) {
      serveFile(res, wanted, pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    } else {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Não encontrado.');
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.frameBytes });
  const perIp = new Map<string, number>();
  const alive = new WeakSet<WebSocket>();

  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const ip = clientIp(req, config.trustProxy);
    const refuse = (status: string): void => {
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    if (url.pathname !== '/ws') return refuse('404 Not Found');
    if (!originAllowed(req, config)) return refuse('403 Forbidden');
    if ((perIp.get(ip) ?? 0) >= config.maxConnectionsPerIp) return refuse('429 Too Many Requests');

    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
      alive.add(ws);
      const conn = gateway.open({ send: (data) => ws.readyState === ws.OPEN && ws.send(data), close: () => ws.close() }, ip);
      ws.on('pong', () => alive.add(ws));
      ws.on('message', (data, isBinary) => {
        if (isBinary) return ws.close(1003);
        gateway.receive(conn, data.toString());
      });
      ws.on('close', () => {
        const n = (perIp.get(ip) ?? 1) - 1;
        if (n <= 0) perIp.delete(ip);
        else perIp.set(ip, n);
        gateway.close(conn);
      });
      ws.on('error', () => ws.terminate());
    });
  });

  // Drops connections that stopped answering, so their characters go link-dead instead of lingering as ghosts.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref();

  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(config.port, config.host, () => {
      resolve({
        http,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(heartbeat);
            for (const ws of wss.clients) ws.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}
