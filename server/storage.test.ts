import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { GameStorage, hashToken, newToken, type StoredRoom } from './storage.ts';
import { createGameServer, type RoomSnapshot } from './index.ts';
import { applyAction, initialGame } from '../shared/game.ts';

test('idle pool errors are handled without crashing or logging credentials', async t => {
  const storage = new GameStorage('postgresql://unused:private-password@localhost/unused');
  t.after(() => storage.close());
  const logs: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => { logs.push(args); });
  assert.doesNotThrow(() => storage.pool!.emit('error', new Error('connection failed: private-password')));
  assert.equal(logs.length, 1);
  assert.equal(JSON.stringify(logs).includes('private-password'), false);
});

test('PostgreSQL acknowledges duplicate actions after JSONB round trips and restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'sare-bhare-retries-'));
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, path: join(directory, '.s.PGSQL.5432') });
  await db.exec('create role anon; create role authenticated;');
  await db.exec(await readFile(new URL('../supabase/migrations/202612160001_mvp.sql', import.meta.url), 'utf8'));
  await socket.start();
  const url = `postgresql://postgres@/postgres?host=${encodeURIComponent(directory)}`;
  let storage = new GameStorage(url);
  storage.pool!.options.max = 1;
  let app = createGameServer({ storage });
  const controllers: AbortController[] = [];
  t.after(async () => {
    for (const controller of controllers) controller.abort();
    await app.close(); await socket.stop(); await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const source = await storage.guest('Source');
  const opponent = await storage.guest('Opponent');
  const hostToken = newToken();
  const guestToken = newToken();
  const room: StoredRoom = {
    code: 'ABC234', matchId: randomUUID(), game: initialGame('three'), touchedAt: Date.now(), rematch: [], receipts: {},
    players: {
      P1: { name: 'Source', playerId: source.account.id, tokenHash: hashToken(hostToken), sessionHash: hashToken(source.token) },
      P2: { name: 'Opponent', playerId: opponent.account.id, tokenHash: hashToken(guestToken), sessionHash: hashToken(opponent.token) },
    },
  };
  await storage.createRoom(room);
  async function start() {
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    const address = app.server.address();
    assert.ok(address && typeof address !== 'string');
    return `http://127.0.0.1:${address.port}`;
  }
  let base = await start();
  for (const token of [hostToken, guestToken]) {
    const controller = new AbortController();
    controllers.push(controller);
    const response = await fetch(`${base}/api/rooms/${room.code}/events`, {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    });
    assert.equal(response.status, 200);
    await response.body!.getReader().read();
  }
  const body = { action: { type: 'place', to: 0 }, revision: 0, requestId: randomUUID(), matchId: room.matchId };
  function send(command: unknown, token = hostToken) {
    return fetch(`${base}/api/rooms/${room.code}/action`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(command),
    });
  }
  const first = await send(body);
  assert.equal(first.status, 200);
  const accepted = await first.json() as RoomSnapshot;
  const retry = await send(body);
  assert.equal(retry.status, 200, 'JSONB property ordering must not reject the original command');
  assert.deepEqual((await retry.json() as RoomSnapshot).game, accepted.game);
  assert.equal((await send({ ...body, action: { type: 'place', to: 1 } })).status, 409);
  assert.equal((await send(body, guestToken)).status, 409);
  assert.equal((await send({ ...body, matchId: randomUUID() })).status, 409);
  for (const controller of controllers) controller.abort();
  await app.close();
  storage = new GameStorage(url);
  storage.pool!.options.max = 1;
  app = createGameServer({ storage });
  base = await start();
  const restoredRetry = await send(body);
  assert.equal(restoredRetry.status, 200, 'A committed command must be acknowledged after restart without live players');
  assert.deepEqual((await restoredRetry.json() as RoomSnapshot).game, accepted.game);
  const actions = await storage.pool!.query('select request_id,revision from game_actions where match_id=$1', [room.matchId]);
  assert.deepEqual(actions.rows, [{ request_id: body.requestId, revision: 1 }]);
  assert.deepEqual((await storage.room(room.code))?.game, accepted.game);
});

test('PostgreSQL persists identities, matches, actions and outbox across service recreation', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'sare-bhare-db-'));
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, path: join(directory, '.s.PGSQL.5432') });
  await db.exec('create role anon; create role authenticated;');
  await db.exec(await readFile(new URL('../supabase/migrations/202612160001_mvp.sql', import.meta.url), 'utf8'));
  await socket.start();
  const url = `postgresql://postgres@/postgres?host=${encodeURIComponent(directory)}`;
  let storage = new GameStorage(url);
  storage.pool!.options.max = 1;
  t.after(async () => { await storage.close(); await socket.stop(); await db.close(); await rm(directory, { recursive: true, force: true }); });
  await storage.health();
  const source = await storage.guest('Source');
  const guest = await storage.guest('Opponent');
  const destination = await storage.identity('supabase', 'verified-user', 'Destination');
  const room: StoredRoom = {
    code: 'ABC234', matchId: randomUUID(), game: initialGame('three'), touchedAt: Date.now(), rematch: [], receipts: {},
    players: {
      P1: { name: 'Source', playerId: source.account.id, tokenHash: hashToken(source.token), sessionHash: hashToken(source.token) },
      P2: { name: 'Opponent', playerId: guest.account.id, tokenHash: hashToken(guest.token), sessionHash: hashToken(guest.token) },
    },
  };
  assert.equal(await storage.createRoom(room), true);
  const requestId = randomUUID();
  await storage.mutateRoom(room.code, current => {
    const action = { type: 'place', to: 0 } as const;
    current.game = applyAction(current.game, 'P1', action);
    current.receipts[requestId] = { player: 'P1', action, revision: current.game.revision };
  });
  await assert.rejects(storage.mutateRoom(room.code, current => {
    current.game = applyAction(current.game, 'P2', { type: 'place', to: 3 });
    throw new Error('Simulated transaction failure');
  }), /Simulated transaction failure/);
  assert.equal((await storage.room(room.code))?.game.revision, 1, 'A failed transaction must not persist a move');
  const commands = await storage.pool!.query('select * from game_actions');
  assert.equal(commands.rowCount, 1);
  assert.equal(commands.rows[0].request_id, requestId);
  const events = await storage.pendingOutbox();
  assert.equal(events.length, 1);
  assert.equal((await storage.pendingOutbox()).length, 1, 'Reading pending notifications must not consume them');
  await storage.close();
  storage = new GameStorage(url);
  storage.pool!.options.max = 1;
  assert.equal((await storage.account(source.token)).id, source.account.id);
  assert.equal((await storage.room(room.code))?.game.board[0], 'P1');
  assert.equal((await storage.playerRooms(source.account.id))[0].code, room.code);
  await storage.acknowledgeOutbox(events.map(event => event.id));
  assert.deepEqual(await storage.pendingOutbox(), []);
  const expired = await storage.createLink(source.account.id);
  await storage.pool!.query("update game_links set expires_at=now()-interval '1 minute' where id=$1", [expired.id]);
  await assert.rejects(storage.claimLink(expired.code, destination.account.id), /invalid or unavailable/);
  const link = await storage.createLink(source.account.id);
  await storage.claimLink(link.code, destination.account.id);
  await storage.confirmLink(link.id, source.account.id);
  assert.equal((await storage.account(destination.token)).id, source.account.id);
  assert.equal((await storage.identity('supabase', 'verified-user', 'Destination')).account.id, source.account.id);
  await assert.rejects(storage.confirmLink(link.id, source.account.id), /cannot be confirmed/);
  const currentRoom = await storage.room(room.code);
  assert.ok(currentRoom);
  assert.equal((await storage.authorizeSeat(currentRoom, source.token)).player, 'P1');
  await storage.logout(source.token);
  await assert.rejects(storage.authorizeSeat(currentRoom, source.token), /expired or was signed out/);
  let attempted = false;
  await assert.rejects(storage.mutateRoom(room.code, () => { attempted = true; }, source.token), /expired or was signed out/);
  assert.equal(attempted, false, 'Revoked authorization must be checked before the transactional mutation');
  assert.equal((await storage.account(destination.token)).id, source.account.id);
  assert.equal((await storage.authorizeSeat(currentRoom, guest.token)).player, 'P2');
  await storage.pool!.query("update game_sessions set expires_at=now()-interval '1 minute' where token_hash=$1", [hashToken(guest.token)]);
  await assert.rejects(storage.authorizeSeat(currentRoom, guest.token), /expired or was signed out/);
  await storage.cleanup(0, []);
  assert.equal(await storage.room(room.code), null);
  const archive = await storage.pool!.query('select state from game_matches where id=$1', [room.matchId]);
  assert.equal(archive.rows[0].state.board[0], 'P1', 'Room expiry must not delete match history');
  const policies = await db.query<{ relname: string; relrowsecurity: boolean }>("select relname,relrowsecurity from pg_class where relname like 'game_%' and relkind='r'");
  assert.ok(policies.rows.length >= 8);
  assert.ok(policies.rows.every(row => row.relrowsecurity));
  const denied = await storage.pool!.query('begin; set local role authenticated;');
  assert.ok(denied);
  await assert.rejects(storage.pool!.query('select * from game_players'), /permission denied/);
  await storage.pool!.query('rollback');
});
