import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createGameServer, type RoomSnapshot } from './index.ts';
import { randomUUID } from 'node:crypto';
import { GameStorage } from './storage.ts';

interface Session {
  code: string;
  token: string;
  player: 'P1' | 'P2';
  snapshot: RoomSnapshot;
}
interface PlayerSession { account: { id: string; name: string }; token: string }
async function readResponse<T>(response: Response): Promise<T> { return await response.json() as T; }

async function start(options?: Parameters<typeof createGameServer>[0]) {
  const app = createGameServer(options);
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const address = app.server.address();
  assert.ok(address && typeof address !== 'string');
  return { ...app, base: `http://127.0.0.1:${address.port}` };
}

async function post(base: string, path: string, body: unknown, token?: string) {
  return fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

  test('player identities link with source confirmation and recover the same seat on another device', async t => {
    const app = await start({
      requireIdentity: true,
      verifyIdentity: async (provider, token) => {
        assert.equal(provider, 'supabase');
        assert.equal(token, 'verified-test-token');
        return { provider: 'supabase', subject: 'standalone-user', name: 'Standalone' };
      },
    });
    t.after(() => app.close());
    assert.equal((await post(app.base, '/api/rooms', { name: 'Source' })).status, 401);
    const source = await readResponse<PlayerSession>(await post(app.base, '/api/auth/guest', { name: 'Source' }));
    const destination = await readResponse<PlayerSession>(await post(app.base, '/api/auth/exchange', { provider: 'supabase', token: 'verified-test-token' }));
    assert.notEqual(source.account.id, destination.account.id);
    const host = await (await post(app.base, '/api/rooms', { name: 'Source' }, source.token)).json() as Session;
    const link = await readResponse<{ id: string; code: string }>(await post(app.base, '/api/links', {}, source.token));
    assert.equal((await post(app.base, `/api/links/${link.id}/confirm`, {}, source.token)).status, 409);
    assert.equal((await post(app.base, '/api/links/claim', { code: link.code }, source.token)).status, 400);
    assert.equal((await post(app.base, '/api/links/claim', { code: link.code }, destination.token)).status, 200);
    assert.equal((await post(app.base, `/api/links/${link.id}/confirm`, {}, destination.token)).status, 409);
    const status = await fetch(`${app.base}/api/links/${link.id}`, { headers: { Authorization: `Bearer ${source.token}` } });
    assert.equal((await readResponse<{ destination: { id: string } }>(status)).destination.id, destination.account.id);
    assert.equal((await post(app.base, `/api/links/${link.id}/confirm`, {}, source.token)).status, 200);
    assert.equal((await post(app.base, `/api/links/${link.id}/confirm`, {}, source.token)).status, 409);
    const recovered = await fetch(`${app.base}/api/me`, { headers: { Authorization: `Bearer ${destination.token}` } });
    assert.equal((await readResponse<{ id: string }>(recovered)).id, source.account.id);
    const repeatedLogin = await readResponse<PlayerSession>(await post(app.base, '/api/auth/exchange', { provider: 'supabase', token: 'verified-test-token' }));
    assert.equal(repeatedLogin.account.id, source.account.id);
    const rooms = await fetch(`${app.base}/api/me/rooms`, { headers: { Authorization: `Bearer ${destination.token}` } });
    assert.equal((await readResponse<{ code: string }[]>(rooms))[0].code, host.code);
    const resumed = await post(app.base, `/api/rooms/${host.code}/join`, { name: 'Source' }, destination.token);
    assert.equal(resumed.status, 201);
    const seat = await resumed.json() as Session;
    assert.equal(seat.player, 'P1');
    assert.equal(seat.snapshot.players.P2, null, 'Recovery must not occupy the opposing seat');
    assert.notEqual(seat.token, host.token);
    const oldSeat = await fetch(`${app.base}/api/rooms/${host.code}/snapshot`, { headers: { Authorization: `Bearer ${host.token}` } });
    assert.equal(oldSeat.status, 401);
    assert.equal((await post(app.base, '/api/auth/logout', {}, destination.token)).status, 200);
    assert.equal((await fetch(`${app.base}/api/me`, { headers: { Authorization: `Bearer ${destination.token}` } })).status, 401);
  });

  test('linking does not merge a destination with match history', async t => {
    const storage = new GameStorage();
    const app = await start({ storage, requireIdentity: true });
    t.after(() => app.close());
    const source = await storage.guest('Source');
    const destination = await storage.guest('Destination');
    await post(app.base, '/api/rooms', { name: 'Destination' }, destination.token);
    const link = await storage.createLink(source.account.id);
    await storage.claimLink(link.code, destination.account.id);
    await assert.rejects(storage.confirmLink(link.id, source.account.id), /destination has games/);
    assert.equal((await storage.account(destination.token)).id, destination.account.id);
  });

  test('action retries are idempotent and conflicting requests cannot advance the board twice', async t => {
    const app = await start();
    t.after(() => app.close());
    const p1 = await (await post(app.base, '/api/rooms', { name: 'One' })).json() as Session;
    const p2 = await (await post(app.base, `/api/rooms/${p1.code}/join`, { name: 'Two' })).json() as Session;
    const host = await stream(app.base, p1);
    const guest = await stream(app.base, p2);
    t.after(host.abort); t.after(guest.abort);
    await host.until(value => value.players.P2?.connected === true);
    const body = { action: { type: 'place', to: 0 }, revision: 0, requestId: randomUUID(), matchId: p1.snapshot.matchId };
    const first = await post(app.base, `/api/rooms/${p1.code}/action`, body, p1.token);
    assert.equal(first.status, 200);
    const accepted = await first.json() as RoomSnapshot;
    assert.equal((await post(app.base, `/api/rooms/${p1.code}/action`, { ...body, action: { type: 'place', to: 1 } }, p1.token)).status, 409);
    guest.abort();
    await host.until(value => value.players.P2?.connected === false);
    const retry = await post(app.base, `/api/rooms/${p1.code}/action`, body, p1.token);
    assert.equal(retry.status, 200, 'An already committed action is acknowledged even after disconnect');
    assert.deepEqual((await readResponse<RoomSnapshot>(retry)).game, accepted.game);
    const snapshot = await fetch(`${app.base}/api/rooms/${p1.code}/snapshot`, { headers: { Authorization: `Bearer ${p1.token}` } });
    assert.equal((await readResponse<RoomSnapshot>(snapshot)).game.revision, 1);
  });

  test('cross-origin API access is explicit, never a wildcard', async t => {
    const app = await start({ allowedOrigins: ['https://game.example'] });
    t.after(() => app.close());
    const allowed = await fetch(`${app.base}/api/health`, { headers: { Origin: 'https://game.example' } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://game.example');
    const denied = await fetch(`${app.base}/api/health`, { headers: { Origin: 'https://other.example' } });
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
  });

async function stream(base: string, session: Session) {
  const controller = new AbortController();
  const response = await fetch(`${base}/api/rooms/${session.code}/events?token=${session.token}`, { signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  async function until(predicate: (snapshot: RoomSnapshot) => boolean) {
    const deadline = setTimeout(() => controller.abort(), 4000);
    try {
      while (true) {
        const split = buffer.indexOf('\n\n');
        if (split >= 0) {
          const event = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          const line = event.split('\n').find(item => item.startsWith('data: '));
          if (!line) continue;
          const value = JSON.parse(line.slice(6)) as RoomSnapshot;
          if (predicate(value)) return value;
        } else {
          const chunk = await reader.read();
          assert.equal(chunk.done, false, 'The event stream should remain open');
          buffer += decoder.decode(chunk.value, { stream: true });
        }
      }
    } finally {
      clearTimeout(deadline);
    }
  }
  async function ended() {
    const deadline = setTimeout(() => controller.abort(), 4000);
    try { while (!(await reader.read()).done) { /* Drain snapshots until the server revokes the stream. */ } }
    finally { clearTimeout(deadline); }
  }
  return { until, ended, abort: () => controller.abort() };
}

test('sign-out revokes issued seats and streams without revoking another device', async t => {
  const storage = new GameStorage();
  const app = await start({ storage, requireIdentity: true });
  t.after(() => app.close());
  const device = await storage.identity('supabase', 'same-player', 'One');
  const otherDevice = await storage.identity('supabase', 'same-player', 'One');
  const opponent = await storage.guest('Two');
  const hostSeat = await readResponse<Session>(await post(app.base, '/api/rooms', { name: 'One' }, device.token));
  const opponentSeat = await readResponse<Session>(await post(app.base, `/api/rooms/${hostSeat.code}/join`, { name: 'Two' }, opponent.token));
  const separateSeat = await readResponse<Session>(await post(app.base, '/api/rooms', { name: 'One' }, otherDevice.token));
  const host = await stream(app.base, hostSeat);
  const hostTab = await stream(app.base, hostSeat);
  const guest = await stream(app.base, opponentSeat);
  const separateHost = await stream(app.base, separateSeat);
  t.after(host.abort); t.after(hostTab.abort); t.after(guest.abort); t.after(separateHost.abort);
  await host.until(value => value.players.P2?.connected === true);
  assert.equal((await post(app.base, '/api/auth/logout', {}, device.token)).status, 200);
  const get = (path: string, token: string) => fetch(app.base + path, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await get('/api/me', device.token)).status, 401);
  assert.equal((await get(`/api/rooms/${hostSeat.code}/snapshot`, hostSeat.token)).status, 401);
  assert.equal((await get(`/api/rooms/${hostSeat.code}/events`, hostSeat.token)).status, 401);
  assert.equal((await post(app.base, `/api/rooms/${hostSeat.code}/action`, {
    action: { type: 'resign' }, revision: 0, matchId: hostSeat.snapshot.matchId,
  }, hostSeat.token)).status, 401);
  assert.equal((await post(app.base, `/api/rooms/${hostSeat.code}/rematch`, {}, hostSeat.token)).status, 401);
  await Promise.all([host.ended(), hostTab.ended()]);
  await guest.until(value => value.players.P1.connected === false);
  assert.equal((await get('/api/me', otherDevice.token)).status, 200);
  const otherSnapshot = await get(`/api/rooms/${separateSeat.code}/snapshot`, separateSeat.token);
  assert.equal(otherSnapshot.status, 200);
  assert.equal((await readResponse<RoomSnapshot>(otherSnapshot)).players.P1.connected, true);
  assert.equal((await get(`/api/rooms/${hostSeat.code}/snapshot`, opponentSeat.token)).status, 200);
});

test('authenticated rate limits isolate players behind the same proxy', async t => {
  const storage = new GameStorage();
  const app = await start({ storage, requireIdentity: true });
  t.after(() => app.close());
  const a = await storage.identity('supabase', 'rate-player', 'A');
  const anotherSession = await storage.identity('supabase', 'rate-player', 'A');
  const b = await storage.guest('B');
  for (let index = 0; index < 10; index++) assert.equal((await post(app.base, '/api/links', {}, a.token)).status, 201);
  assert.equal((await post(app.base, '/api/links', {}, a.token)).status, 429);
  assert.equal((await post(app.base, '/api/links', {}, anotherSession.token)).status, 429, 'Changing sessions must not reset the same player quota');
  assert.equal((await post(app.base, '/api/links', {}, b.token)).status, 201);
});

test('forwarded addresses separate clients only through explicitly trusted proxy hops', async t => {
  for (const trusted of [false, true]) {
    const app = await start({ trustedProxies: trusted ? ['127.0.0.1/32', '::1/128'] : [] });
    t.after(() => app.close());
    const forwardedPost = (address: string, name: string) => fetch(`${app.base}/api/auth/guest`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': address }, body: JSON.stringify({ name }),
    });
    for (let index = 0; index < 120; index++) assert.equal((await forwardedPost('192.0.2.1', '')).status, 400);
    assert.equal((await forwardedPost('192.0.2.1', '')).status, 429);
    assert.equal((await forwardedPost('192.0.2.2', 'B')).status, trusted ? 201 : 429);
    if (trusted) assert.equal((await forwardedPost('192.0.2.99, 192.0.2.1', '')).status, 429, 'The nearest untrusted hop must win over a spoofed leftmost address');
  }
});

test('rooms enforce seats, turns, revisions, presence, and mutual rematches', async t => {
  const app = await start();
  t.after(() => app.close());
  const created = await post(app.base, '/api/rooms', { name: '  Amber  Player ' });
  assert.equal(created.status, 201);
  const p1 = await created.json() as Session;
  assert.match(p1.code, /^[A-Z2-9]{6}$/);
  assert.equal(p1.snapshot.game.variant, 'nine', 'Omitting a variant keeps the original game');
  assert.equal(p1.snapshot.players.P1.name, 'Amber Player');
  assert.equal(JSON.stringify(p1.snapshot).includes(p1.token), false, 'Snapshots must never expose seat tokens');
  const host = await stream(app.base, p1);
  t.after(host.abort);
  await host.until(value => value.players.P1.connected);

  const waitingMove = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 0 }, revision: 0 }, p1.token);
  assert.equal(waitingMove.status, 409);
  const joined = await post(app.base, `/api/rooms/${p1.code}/join`, { name: 'Ivory' });
  assert.equal(joined.status, 201);
  const p2 = await joined.json() as Session;
  const guest = await stream(app.base, p2);
  t.after(guest.abort);
  await host.until(value => value.players.P2?.connected === true);
  const third = await post(app.base, `/api/rooms/${p1.code}/join`, { name: 'Third' });
  assert.equal(third.status, 409);

  const unauthorized = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 0 }, revision: 0 });
  assert.equal(unauthorized.status, 401);
  const wrongTurn = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 0 }, revision: 0 }, p2.token);
  assert.equal(wrongTurn.status, 400);
  const first = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 0 }, revision: 0 }, p1.token);
  assert.equal(first.status, 200);
  let current = await first.json() as RoomSnapshot;
  assert.equal(current.game.board[0], 'P1');
  assert.equal(current.game.turn, 'P2');
  await guest.until(value => value.game.revision === current.game.revision);

  const stale = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 1 }, revision: 0 }, p2.token);
  assert.equal(stale.status, 409);
  const second = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 1 }, revision: current.game.revision }, p2.token);
  assert.equal(second.status, 200);
  current = await second.json() as RoomSnapshot;

  guest.abort();
  await host.until(value => value.players.P2?.connected === false);
  const disconnected = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 2 }, revision: current.game.revision }, p1.token);
  assert.equal(disconnected.status, 409);
  const reconnected = await stream(app.base, p2);
  t.after(reconnected.abort);
  await host.until(value => value.players.P2?.connected === true);
  const resumed = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'place', to: 2 }, revision: current.game.revision }, p1.token);
  assert.equal(resumed.status, 200);
  current = await resumed.json() as RoomSnapshot;

  const resigned = await post(app.base, `/api/rooms/${p1.code}/action`, { action: { type: 'resign' }, revision: current.game.revision }, p2.token);
  assert.equal(resigned.status, 200);
  current = await resigned.json() as RoomSnapshot;
  assert.equal(current.game.winner, 'P1');
  const terminalRevision = current.game.revision;
  const vote = await post(app.base, `/api/rooms/${p1.code}/rematch`, {}, p1.token);
  assert.equal(vote.status, 200);
  const voteState = await vote.json() as RoomSnapshot;
  assert.deepEqual(voteState.rematch, ['P1']);
  assert.equal(voteState.game.winner, 'P1');
  const rematch = await post(app.base, `/api/rooms/${p1.code}/rematch`, {}, p2.token);
  assert.equal(rematch.status, 200);
  current = await rematch.json() as RoomSnapshot;
  assert.equal(current.game.winner, null);
  assert.equal(current.game.board.every(cell => cell === null), true);
  assert.ok(current.game.revision > terminalRevision, 'New games must invalidate old actions');
  assert.deepEqual(current.rematch, []);
});

test('a room fixes its variant and preserves it after a three-stone win and rematch', async t => {
  const app = await start();
  t.after(() => app.close());
  const created = await post(app.base, '/api/rooms', { name: 'Amber', variant: 'three' });
  assert.equal(created.status, 201);
  const p1 = await created.json() as Session;
  assert.equal(p1.snapshot.game.variant, 'three');
  assert.equal(p1.snapshot.game.board.length, 9);
  const host = await stream(app.base, p1);
  t.after(host.abort);
  const joined = await post(app.base, `/api/rooms/${p1.code}/join`, { name: 'Ivory', variant: 'twelve' });
  assert.equal(joined.status, 201);
  const p2 = await joined.json() as Session;
  assert.equal(p2.snapshot.game.variant, 'three', 'Joining cannot change the host-selected game');
  const guest = await stream(app.base, p2);
  t.after(guest.abort);
  await host.until(value => value.players.P2?.connected === true);

  const outsideBoard = await post(app.base, `/api/rooms/${p1.code}/action`, {
    action: { type: 'place', to: 20 }, revision: 0,
  }, p1.token);
  assert.equal(outsideBoard.status, 400);

  let current = p1.snapshot;
  for (const [session, to] of [[p1, 0], [p2, 3], [p1, 1], [p2, 4], [p1, 2]] as const) {
    const response = await post(app.base, `/api/rooms/${p1.code}/action`, {
      action: { type: 'place', to }, revision: current.game.revision,
    }, session.token);
    assert.equal(response.status, 200);
    current = await response.json() as RoomSnapshot;
  }
  assert.equal(current.game.winner, 'P1');
  assert.equal(current.game.capturePending, false, 'Three-stone games win directly without a capture step');
  assert.equal(current.game.variant, 'three');
  await guest.until(value => value.game.winner === 'P1');
  const lastRevision = current.game.revision;
  assert.equal((await post(app.base, `/api/rooms/${p1.code}/rematch`, {}, p1.token)).status, 200);
  const rematch = await post(app.base, `/api/rooms/${p1.code}/rematch`, {}, p2.token);
  assert.equal(rematch.status, 200);
  current = await rematch.json() as RoomSnapshot;
  assert.equal(current.game.variant, 'three');
  assert.equal(current.game.board.length, 9);
  assert.equal(current.game.board.every(point => point === null), true);
  assert.equal(current.game.winner, null);
  assert.deepEqual(current.game.placed, { P1: 0, P2: 0 });
  assert.ok(current.game.revision > lastRevision);
});

test('room variants come only from the supported registry', async t => {
  const app = await start();
  t.after(() => app.close());
  for (const variant of ['unknown', 'constructor', '__proto__', '', 3, null, {}]) {
    const response = await post(app.base, '/api/rooms', { name: 'Player', variant });
    assert.equal(response.status, 400);
  }
  for (const [variant, points] of [['six', 16], ['nine', 24], ['twelve', 24]] as const) {
    const response = await post(app.base, '/api/rooms', { name: 'Player', variant });
    assert.equal(response.status, 201);
    const session = await response.json() as Session;
    assert.equal(session.snapshot.game.variant, variant);
    assert.equal(session.snapshot.game.board.length, points);
  }
});

test('invalid inputs are rejected and production assets stay inside dist', async t => {
  const dist = await mkdtemp(join(tmpdir(), 'sare-bhare-test-'));
  t.after(() => rm(dist, { recursive: true, force: true }));
  await mkdir(join(dist, 'assets'));
  await writeFile(join(dist, 'index.html'), '<h1>Sare Bhare</h1>');
  await writeFile(join(dist, 'assets', 'app.js'), 'console.log("game")');
  const app = createGameServer({ distDir: dist });
  t.after(() => app.close());
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const address = app.server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;

  const health = await fetch(base + '/api/health');
  assert.deepEqual(await health.json(), { ok: true });
  const root = await fetch(base + '/', { redirect: 'manual' });
  assert.equal(root.status, 302);
  assert.equal(root.headers.get('location'), '/sare-bhare/');
  const page = await fetch(base + '/sare-bhare/');
  assert.equal(page.status, 200);
  assert.equal(await page.text(), '<h1>Sare Bhare</h1>');
  const asset = await fetch(base + '/sare-bhare/assets/app.js', { method: 'HEAD' });
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type') ?? '', /javascript/);
  assert.equal(await asset.text(), '');
  for (const path of ['/sare-bhare/%2e%2e%2fpackage.json', '/sare-bhare/.env', '/sare-bhare/assets/..%5c..%5csecret']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404);
  }
  const emptyName = await post(base, '/api/rooms', { name: '   ' });
  assert.equal(emptyName.status, 400);
  const tooLarge = await post(base, '/api/rooms', { name: 'x'.repeat(5000) });
  assert.equal(tooLarge.status, 413);
  const badType = await fetch(base + '/api/rooms', { method: 'POST', body: '{"name":"player"}' });
  assert.equal(badType.status, 415);
  const badJson = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(badJson.status, 400);
  const missing = await post(base, '/api/rooms/ABCDEF/join', { name: 'player' });
  assert.equal(missing.status, 404);
});
