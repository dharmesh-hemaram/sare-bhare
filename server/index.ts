import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import proxyaddr from 'proxy-addr';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { applyAction, getVariant, initialGame, VARIANTS } from '../shared/game.ts';
import type { GameAction, GameState, Player, VariantId } from '../shared/game.ts';

import { GameStorage, ServiceError, hashToken, newToken, seatForToken, type StoredRoom, type StoredSeat } from './storage.ts';
import { createIdentityVerifier, type VerifiedIdentity } from './identity.ts';

export interface RoomSnapshot {
  matchId: string;
  game: GameState;
  players: {
    P1: { name: string; connected: boolean };
    P2: { name: string; connected: boolean } | null;
  };
  rematch: Player[];
}

interface ServerOptions {
  distDir?: string;
  roomTtlMs?: number;
  maxRooms?: number;
  storage?: GameStorage;
  requireIdentity?: boolean;
  allowedOrigins?: string[];
  trustedProxies?: string[];
  verifyIdentity?: (provider: unknown, token: unknown) => Promise<VerifiedIdentity>;
}

const HttpError = ServiceError;

const MAX_BODY = 4096;
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

async function readJson(req: IncomingMessage, maxBody = MAX_BODY): Promise<Record<string, unknown>> {
  const type = req.headers['content-type']?.split(';')[0].trim();
  if (type !== 'application/json') throw new HttpError(415, 'Send JSON with Content-Type: application/json.');
  if (Number(req.headers['content-length']) > maxBody) {
    req.resume();
    throw new HttpError(413, 'The request is too large.');
  }
  const bytes = await new Promise<Buffer>((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let length = 0;
    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    };
    const onData = (chunk: Buffer) => {
      length += chunk.length;
      if (length > maxBody) {
        cleanup();
        req.resume();
        rejectBody(new HttpError(413, 'The request is too large.'));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      cleanup();
      resolveBody(Buffer.concat(chunks));
    };
    const onError = () => {
      cleanup();
      rejectBody(new HttpError(400, 'The request could not be read.'));
    };
    const onAborted = () => {
      cleanup();
      rejectBody(new HttpError(400, 'The request was interrupted.'));
    };
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
  try {
    const body: unknown = JSON.parse(bytes.toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Send a valid JSON object.');
  }
}

function playerName(input: unknown): string {
  if (typeof input !== 'string') throw new HttpError(400, 'Enter your name.');
  const name = input.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 24 || [...name].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
    throw new HttpError(400, 'Use a name between 1 and 24 characters.');
  }
  return name;
}

function parseVariant(input: unknown): VariantId {
  if (input === undefined) return 'nine';
  const variant = VARIANTS.find(candidate => candidate.id === input);
  if (!variant) throw new HttpError(400, 'Choose a supported game: three, six, nine, or twelve.');
  return variant.id;
}

function parseAction(input: unknown, state: GameState): GameAction {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'Choose a valid game action.');
  }
  const action = input as Record<string, unknown>;
  const position = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) < getVariant(state).points.length;
  if (action.type === 'place' && position(action.to)) return { type: 'place', to: action.to };
  if (action.type === 'move' && position(action.from) && position(action.to)) {
    return { type: 'move', from: action.from, to: action.to };
  }
  if (action.type === 'capture' && position(action.at)) return { type: 'capture', at: action.at };
  if (action.type === 'resign') return { type: 'resign' };
  throw new HttpError(400, 'Choose a valid game action.');
}

function makeSeat(name: string, playerId: string | null, accountToken: string | null) {
  const token = newToken();
  return { token, seat: { name, tokenHash: hashToken(token), playerId, sessionHash: accountToken ? hashToken(accountToken) : null } };
}

export function createGameServer(options: ServerOptions = {}) {
  const storage = options.storage ?? new GameStorage();
  const requireIdentity = options.requireIdentity ?? Boolean(storage.pool);
  const verifyIdentity = options.verifyIdentity ?? createIdentityVerifier({
    supabaseUrl: process.env.SUPABASE_URL,
    supabaseKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    crazyGamesId: process.env.CRAZYGAMES_GAME_ID,
  });
  const streams = new Map<string, Record<Player, Set<ServerResponse>>>();
  const streamSessions = new Map<ServerResponse, string>();
  const trustProxy = proxyaddr.compile(options.trustedProxies ?? []);
  let closing = false;
  const rateLimits = new Map<string, { count: number; reset: number }>();
  const distDir = options.distDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
  const ttl = options.roomTtlMs ?? 6 * 60 * 60 * 1000;
  const maxRooms = options.maxRooms ?? 1000;

  function snapshot(room: StoredRoom): RoomSnapshot {
    const live = streams.get(room.code);
    const publicSeat = (seat: StoredSeat, player: Player) => ({ name: seat.name, connected: Boolean(live?.[player].size) });
    return { matchId: room.matchId, game: room.game, players: {
      P1: publicSeat(room.players.P1, 'P1'), P2: room.players.P2 && publicSeat(room.players.P2, 'P2'),
    }, rematch: room.rematch };
  }
  function broadcast(room: StoredRoom) {
    const message = `data: ${JSON.stringify(snapshot(room))}\n\n`;
    const live = streams.get(room.code);
    for (const stream of [...live?.P1 ?? [], ...live?.P2 ?? []]) {
      if (!stream.destroyed && !stream.writableEnded) stream.write(message);
    }
  }
  function bearer(req: IncomingMessage) { return req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? null; }
  function limit(req: IncomingMessage, path: string, identity?: string) {
    const now = Date.now();
    for (const [key, value] of rateLimits) if (value.reset < now) rateLimits.delete(key);
    const address = identity ? undefined : proxyaddr(req, trustProxy);
    if (address && !isIP(address)) throw new HttpError(400, 'The proxy supplied an invalid client address.');
    const key = `${identity ?? `ip:${address}`}:${path.startsWith('/api/links') ? 'links' : 'writes'}`;
    const existing = rateLimits.get(key);
    const value = existing && existing.reset > now ? existing : { count: 0, reset: now + 60_000 };
    if (rateLimits.size >= 10_000 && !rateLimits.has(key)) throw new HttpError(503, 'The server is busy. Try again shortly.');
    value.count++;
    rateLimits.set(key, value);
    if (value.count > (path.startsWith('/api/links') ? 10 : 120)) throw new HttpError(429, 'Too many requests. Please wait a minute.');
  }
  async function accountForRequest(req: IncomingMessage, path: string) {
    let account;
    try { account = await storage.account(bearer(req)); }
    catch (error) {
      if (error instanceof HttpError && error.status === 401) limit(req, path);
      throw error;
    }
    limit(req, path, `player:${account.id}`);
    return account;
  }
  async function authorizeRequest(room: StoredRoom, token: string | null, req: IncomingMessage, path: string) {
    let result;
    try { result = await storage.authorizeSeat(room, token); }
    catch (error) {
      if (error instanceof HttpError && error.status === 401 && req.method === 'POST') limit(req, path);
      throw error;
    }
    if (req.method === 'POST') limit(req, path, result.seat.playerId ? `player:${result.seat.playerId}` : `seat:${result.seat.tokenHash}`);
    return result;
  }
  async function revokeStreams(sessionHash: string) {
    const affected: string[] = [];
    for (const [code, live] of streams) {
      let changed = false;
      for (const seat of Object.values(live)) {
        for (const stream of seat) {
          if (streamSessions.get(stream) !== sessionHash) continue;
          seat.delete(stream); streamSessions.delete(stream); stream.end(); changed = true;
        }
      }
      if (!live.P1.size && !live.P2.size) streams.delete(code);
      if (changed) affected.push(code);
    }
    for (const code of affected) {
      const room = await storage.room(code);
      if (room) broadcast(room);
    }
  }

  async function serveStatic(pathname: string, req: IncomingMessage, res: ServerResponse) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Use GET to open the game.');
    if (pathname === '/') {
      res.writeHead(302, { Location: '/sare-bhare/' });
      res.end();
      return;
    }
    if (pathname === '/sare-bhare') {
      res.writeHead(308, { Location: '/sare-bhare/' });
      res.end();
      return;
    }
    if (!pathname.startsWith('/sare-bhare/')) throw new HttpError(404, 'Page not found.');
    let relative: string;
    try {
      relative = decodeURIComponent(pathname.slice('/sare-bhare/'.length));
    } catch {
      throw new HttpError(400, 'Invalid page address.');
    }
    if (relative.includes('\0') || relative.includes('\\') || relative.split('/').some(segment => segment.startsWith('.'))) {
      throw new HttpError(404, 'Page not found.');
    }
    const file = resolve(distDir, relative || 'index.html');
    if (!file.startsWith(distDir + sep)) throw new HttpError(404, 'Page not found.');
    let info;
    try {
      info = await stat(file);
    } catch {
      throw new HttpError(404, 'Game files are unavailable. Run npm run build first.');
    }
    if (!info.isFile()) throw new HttpError(404, 'Page not found.');
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': pathname.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;
      const origin = req.headers.origin;
      if (origin && options.allowedOrigins?.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      } else if (origin && origin !== `https://${req.headers.host}` && origin !== `http://${req.headers.host}`) {
        throw new HttpError(403, 'This application origin is not allowed.');
      }
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      if (path === '/api/health' && req.method === 'GET') {
        await storage.health();
        json(res, 200, { ok: true });
        return;
      }
      if (!path.startsWith('/api/')) {
        await serveStatic(path, req, res);
        return;
      }
      if (path === '/api/auth/guest' && req.method === 'POST') {
        limit(req, path);
        const body = await readJson(req);
        json(res, 201, await storage.guest(playerName(body.name)));
        return;
      }
      if (path === '/api/auth/exchange' && req.method === 'POST') {
        limit(req, path);
        const body = await readJson(req, 16_384);
        const identity = await verifyIdentity(body.provider, body.token);
        json(res, 200, await storage.identity(identity.provider, identity.subject, identity.name));
        return;
      }
      if (path === '/api/me' && req.method === 'GET') {
        json(res, 200, await storage.account(bearer(req)));
        return;
      }
      if (path === '/api/auth/logout' && req.method === 'POST') {
        await accountForRequest(req, path);
        await readJson(req);
        await storage.logout(bearer(req)!);
        await revokeStreams(hashToken(bearer(req)!));
        json(res, 200, { ok: true });
        return;
      }
      if (path === '/api/me/rooms' && req.method === 'GET') {
        const account = await storage.account(bearer(req));
        json(res, 200, (await storage.playerRooms(account.id)).map(room => ({ code: room.code, snapshot: snapshot(room) })));
        return;
      }
      if (path === '/api/links' && req.method === 'POST') {
        const account = await accountForRequest(req, path);
        await readJson(req);
        json(res, 201, await storage.createLink(account.id));
        return;
      }
      if (path === '/api/links/claim' && req.method === 'POST') {
        const account = await accountForRequest(req, path);
        const body = await readJson(req);
        if (typeof body.code !== 'string' || !/^[A-F0-9]{12}$/.test(body.code)) throw new HttpError(400, 'Enter the 12-character linking code.');
        json(res, 200, await storage.claimLink(body.code, account.id));
        return;
      }
      const link = /^\/api\/links\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(\/confirm)?$/.exec(path);
      if (link && (req.method === 'GET' || (link[2] && req.method === 'POST'))) {
        const account = req.method === 'POST' ? await accountForRequest(req, path) : await storage.account(bearer(req));
        if (link[2]) {
          await readJson(req);
          await storage.confirmLink(link[1], account.id);
          json(res, 200, { ok: true });
        } else json(res, 200, await storage.linkStatus(link[1], account.id));
        return;
      }
      if (path === '/api/rooms' && req.method === 'POST') {
        const body = await readJson(req);
        const name = playerName(body.name);
        const variant = parseVariant(body.variant);
        const account = bearer(req) || requireIdentity ? await accountForRequest(req, path) : null;
        if (!account) limit(req, path);
        await storage.cleanup(ttl, [...streams.keys()]);
        if (await storage.countRooms() >= maxRooms) throw new HttpError(503, 'All rooms are busy. Please try again shortly.');
        let code: string;
        const { seat, token } = makeSeat(name, account?.id ?? null, account ? bearer(req) : null);
        let room: StoredRoom;
        do {
          code = [...randomBytes(6)].map(byte => ROOM_ALPHABET[byte % ROOM_ALPHABET.length]).join('');
          room = { code, matchId: randomUUID(), game: initialGame(variant), players: { P1: seat, P2: null }, rematch: [], touchedAt: Date.now(), receipts: {} };
        } while (!await storage.createRoom(room));
        json(res, 201, { code, token, player: 'P1', snapshot: snapshot(room) });
        return;
      }
      const match = /^\/api\/rooms\/([A-Z2-9]{6})\/(join|events|snapshot|action|rematch)$/.exec(path);
      if (!match) throw new HttpError(404, 'Room endpoint not found.');
      const [, code, endpoint] = match;
      const room = await storage.room(code);
      if (!room) throw new HttpError(404, 'This room has expired or does not exist. Create a new room.');
      if (endpoint === 'snapshot' && req.method === 'GET') {
        await authorizeRequest(room, bearer(req), req, path);
        json(res, 200, snapshot(room));
        return;
      }

      if (endpoint === 'join' && req.method === 'POST') {
        const body = await readJson(req);
        const name = playerName(body.name);
        const account = bearer(req) || requireIdentity ? await accountForRequest(req, path) : null;
        if (!account) limit(req, path);
        const { seat, token } = makeSeat(name, account?.id ?? null, account ? bearer(req) : null);
        const joined = await storage.mutateRoom(code, current => {
          const existing = account ? (['P1', 'P2'] as const).find(player => current.players[player]?.playerId === account.id) : undefined;
          const player = existing ?? 'P2';
          if (!existing && current.players.P2) throw new HttpError(409, 'This room already has two players.');
          current.players[player] = seat;
          current.touchedAt = Date.now();
          return { player, room: current, recovered: Boolean(existing) };
        });
        if (joined.recovered) for (const stream of streams.get(code)?.[joined.player] ?? []) stream.end();
        broadcast(joined.room);
        json(res, 201, { code, token, player: joined.player, snapshot: snapshot(joined.room) });
        return;
      }

      if (endpoint === 'events' && req.method === 'GET') {
        const supplied = bearer(req) ?? url.searchParams.get('token');
        const { player, seat } = await authorizeRequest(room, supplied, req, path);
        if ((streams.get(code)?.[player].size ?? 0) >= 4) throw new HttpError(429, 'Too many live connections for this seat. Close another game tab.');
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          'Referrer-Policy': 'no-referrer',
        });
        res.write('retry: 2000\n\n');
        const live = streams.get(code) ?? { P1: new Set<ServerResponse>(), P2: new Set<ServerResponse>() };
        live[player].add(res);
        if (seat.sessionHash) streamSessions.set(res, seat.sessionHash);
        streams.set(code, live);
        res.on('close', () => {
          streamSessions.delete(res);
          live[player].delete(res);
          if (!live.P1.size && !live.P2.size && streams.get(code) === live) streams.delete(code);
          if (closing) return;
          void storage.mutateRoom(code, current => { current.touchedAt = Date.now(); return current; })
            .then(broadcast).catch(error => console.error('Room disconnect update failed', error));
        });
        await storage.authorizeSeat(room, supplied);
        broadcast(room);
        return;
      }

      if ((endpoint === 'action' || endpoint === 'rematch') && req.method === 'POST') {
        const token = bearer(req);
        await authorizeRequest(room, token, req, path);
        const body = await readJson(req);
        const updated = await storage.mutateRoom(code, current => {
          const { player } = seatForToken(current, token);
          if (body.matchId !== undefined && body.matchId !== current.matchId) throw new HttpError(409, 'This match has ended. Restore the current board.');
          const requestId = body.requestId ?? randomUUID();
          if (typeof requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(requestId)) throw new HttpError(400, 'Send a valid request ID.');
          if (endpoint === 'action' && Object.hasOwn(current.receipts, requestId)) {
            const receipt = current.receipts[requestId];
            const action = parseAction(body.action, current.game);
            if (receipt.player !== player || !isDeepStrictEqual(receipt.action, action)) throw new HttpError(409, 'This request ID was already used for another action.');
            return current;
          }
          const live = streams.get(code);
          if (!current.players.P2 || !live?.P1.size || !live.P2.size) throw new HttpError(409, 'Waiting for both players to connect.');
          if (endpoint === 'action') {
            if (!Number.isInteger(body.revision) || body.revision !== current.game.revision) {
              throw new HttpError(409, 'The board has changed. Wait for it to sync and try again.');
            }
            const action = parseAction(body.action, current.game);
            try { current.game = applyAction(current.game, player, action); }
            catch (error) { throw new HttpError(400, error instanceof Error ? error.message : 'That move is not allowed.'); }
            current.receipts[requestId] = { player, action, revision: current.game.revision };
          } else {
            if (!current.game.winner && !current.game.draw) throw new HttpError(409, 'Finish this game before requesting a rematch.');
            if (!current.rematch.includes(player)) current.rematch.push(player);
            if (current.rematch.length === 2) {
              const nextRevision = current.game.revision + 1;
              current.game = initialGame(current.game.variant);
              current.game.revision = nextRevision;
              current.matchId = randomUUID();
              current.receipts = {};
              current.rematch = [];
            }
          }
          current.touchedAt = Date.now();
          return current;
        }, token);
        broadcast(updated);
        json(res, 200, snapshot(updated));
        return;
      }
      throw new HttpError(405, 'This request method is not supported.');
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error('Game request failed', error);
      json(res, status, { error: status === 500 ? 'The server could not process that request.' : (error as Error).message });
    }
  });

  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  let cleanupWork: Promise<void> = Promise.resolve();
  const heartbeat = setInterval(() => {
    for (const live of streams.values()) {
      for (const seat of Object.values(live)) {
        for (const stream of seat) {
          if (!stream.destroyed && !stream.writableEnded) stream.write(': heartbeat\n\n');
        }
      }
    }
    cleanupWork = (async () => {
      for (const sessionHash of new Set(streamSessions.values())) {
        if (!await storage.sessionActive(sessionHash)) await revokeStreams(sessionHash);
      }
      await storage.cleanup(ttl, [...streams.keys()]);
    })().catch(error => console.error('Room cleanup failed', error));
  }, 20_000);
  heartbeat.unref();
  let delivering = false;
  let deliveryWork: Promise<void> = Promise.resolve();
  const delivery = setInterval(() => {
    if (delivering) return;
    delivering = true;
    deliveryWork = storage.pendingOutbox().then(async events => {
      const codes = [...new Set(events.map(event => event.room_code))];
      for (const code of codes) {
        const room = await storage.room(code);
        if (room) broadcast(room);
      }
      await storage.acknowledgeOutbox(events.map(event => event.id));
    }).catch(error => console.error('Room notification delivery failed', error)).finally(() => { delivering = false; });
  }, 1000);
  delivery.unref();

  function close(): Promise<void> {
    closing = true;
    clearInterval(heartbeat);
    clearInterval(delivery);
    for (const live of streams.values()) {
      for (const seat of Object.values(live)) {
        for (const stream of seat) stream.end();
      }
    }
    return new Promise<void>((resolveClose, reject) => {
      server.close(error => error ? reject(error) : resolveClose());
      server.closeIdleConnections();
    }).then(() => Promise.all([cleanupWork, deliveryWork])).then(() => storage.close());
  }

  return { server, close };
}

const isEntryPoint = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isEntryPoint) {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? '0.0.0.0';
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
  if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL && process.env.ALLOW_EPHEMERAL_STORAGE !== 'true') {
    throw new Error('Production multiplayer requires DATABASE_URL and the Supabase migrations.');
  }
  const app = createGameServer({
    storage: new GameStorage(process.env.DATABASE_URL),
    allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',').map(origin => origin.trim()).filter(Boolean),
    trustedProxies: process.env.TRUSTED_PROXIES?.split(',').map(address => address.trim()).filter(Boolean),
  });
  if (!process.env.DATABASE_URL) console.warn('Using temporary in-memory multiplayer storage. Restarting ends rooms and guest sessions.');
  app.server.listen(port, host, () => {
    console.log(`Sare Bhare server is ready at http://localhost:${port}/sare-bhare/`);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void app.close().then(() => process.exit(0));
      setTimeout(() => process.exit(1), 5000).unref();
    });
  }
}
