import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import type { GameAction, GameState, Player } from '../shared/game.ts';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(24).toString('hex');
export const RULES_VERSION = 'sare-bhare-v1';
export class ServiceError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export interface Account { id: string; name: string }
export interface StoredSeat { name: string; tokenHash: string; playerId: string | null; sessionHash?: string | null }
export function seatForToken(room: StoredRoom, supplied: string | null): { player: Player; seat: StoredSeat } {
  if (!supplied || !/^[a-f0-9]{48}$/.test(supplied)) throw new ServiceError(401, 'Your room session is missing. Reopen your original room tab.');
  const digest = hashToken(supplied);
  for (const player of ['P1', 'P2'] as const) {
    const seat = room.players[player];
    if (seat?.tokenHash === digest) return { player, seat };
  }
  throw new ServiceError(401, 'Your room session is no longer valid.');
}
export interface Receipt { player: Player; action: GameAction; revision: number }
export interface StoredRoom {
  code: string;
  matchId: string;
  game: GameState;
  players: { P1: StoredSeat; P2: StoredSeat | null };
  rematch: Player[];
  touchedAt: number;
  receipts: Record<string, Receipt>;
}
interface Link {
  id: string; codeHash: string; sourceId: string; destinationId: string | null;
  expiresAt: number; consumed: boolean;
}
type Mutation<T> = (room: StoredRoom) => T;
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const LINK_MS = 5 * 60 * 1000;

export class GameStorage {
  readonly pool: Pool | null;
  private rooms = new Map<string, StoredRoom>();
  private matches = new Map<string, StoredRoom>();
  private accounts = new Map<string, Account>();
  private identities = new Map<string, string>();
  private sessions = new Map<string, { playerId: string; expiresAt: number }>();
  private links = new Map<string, Link>();
  private mergedInto = new Map<string, string>();

  constructor(databaseUrl?: string) {
    this.pool = databaseUrl ? new Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 10_000 }) : null;
    this.pool?.on('error', () => {
      console.error('PostgreSQL idle connection failed. The pool will replace the failed connection.');
    });
  }
  async close() { await this.pool?.end(); }
  async health() { if (this.pool) await this.pool.query('select code from game_rooms limit 1'); }

  private async transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
    if (!this.pool) throw new Error('A database connection is required.');
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const result = await operation(client);
      await client.query('commit');
      return result;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally { client.release(); }
  }

  async room(code: string): Promise<StoredRoom | null> {
    if (!this.pool) return structuredClone(this.rooms.get(code) ?? null);
    const result = await this.pool.query<{ state: StoredRoom }>('select state from game_rooms where code=$1', [code]);
    return result.rows[0]?.state ?? null;
  }
  async countRooms(): Promise<number> {
    if (!this.pool) return this.rooms.size;
    const result = await this.pool.query<{ count: string }>('select count(*) from game_rooms');
    return Number(result.rows[0].count);
  }
  async createRoom(room: StoredRoom): Promise<boolean> {
    if (!this.pool) {
      if (this.rooms.has(room.code)) return false;
      this.checkMemoryRoom(room);
      this.rooms.set(room.code, structuredClone(room));
      this.matches.set(room.matchId, structuredClone(room));
      return true;
    }
    return this.transaction(async client => {
      const inserted = await client.query('insert into game_rooms(code,state,touched_at) values($1,$2,$3) on conflict do nothing',
        [room.code, room, new Date(room.touchedAt)]);
      if (!inserted.rowCount) return false;
      await this.saveMatch(client, room);
      return true;
    });
  }
  async mutateRoom<T>(code: string, operation: Mutation<T>, seatToken?: string | null): Promise<T> {
    if (!this.pool) {
      const room = structuredClone(this.rooms.get(code));
      if (!room) throw new ServiceError(404, 'This room has expired or does not exist. Create a new room.');
      if (seatToken !== undefined) this.authorizeMemorySeat(room, seatToken);
      const result = operation(room);
      this.checkMemoryRoom(room);
      this.rooms.set(code, room);
      this.matches.set(room.matchId, structuredClone(room));
      return result;
    }
    return this.transaction(async client => {
      const result = await client.query<{ state: StoredRoom }>('select state from game_rooms where code=$1 for update', [code]);
      const room = result.rows[0]?.state;
      if (!room) throw new ServiceError(404, 'This room has expired or does not exist. Create a new room.');
      if (seatToken !== undefined) await this.authorizeSeat(room, seatToken, client);
      const previousMatch = room.matchId;
      const previousRequests = new Set(Object.keys(room.receipts));
      const value = operation(room);
      await client.query('update game_rooms set state=$2,touched_at=$3 where code=$1', [code, room, new Date(room.touchedAt)]);
      await this.saveMatch(client, room);
      for (const [requestId, receipt] of Object.entries(room.receipts)) {
        if (previousMatch === room.matchId && previousRequests.has(requestId)) continue;
        await client.query('insert into game_actions(match_id,request_id,revision,player,action) values($1,$2,$3,$4,$5)',
          [room.matchId, requestId, receipt.revision, receipt.player, receipt.action]);
      }
      await client.query('insert into game_outbox(room_code) values($1)', [code]);
      return value;
    });
  }
  private authorizeMemorySeat(room: StoredRoom, token: string | null) {
    const result = seatForToken(room, token);
    if (result.seat.playerId) {
      const session = result.seat.sessionHash ? this.sessions.get(result.seat.sessionHash) : undefined;
      if (!session || session.expiresAt <= Date.now() || session.playerId !== result.seat.playerId) {
        throw new ServiceError(401, 'Your room session expired or was signed out. Rejoin from Account.');
      }
    }
    return result;
  }
  async authorizeSeat(room: StoredRoom, token: string | null, client?: PoolClient) {
    if (!this.pool) return this.authorizeMemorySeat(room, token);
    const result = seatForToken(room, token);
    if (!result.seat.playerId || !result.seat.sessionHash) throw new ServiceError(401, 'Rejoin this room from Account to restore your device session.');
    const session = await (client ?? this.pool).query(`select token_hash from game_sessions
      where token_hash=$1 and player_id=$2 and expires_at>now()${client ? ' for share' : ''}`,
    [result.seat.sessionHash, result.seat.playerId]);
    if (!session.rowCount) throw new ServiceError(401, 'Your room session expired or was signed out. Rejoin from Account.');
    return result;
  }
  async sessionActive(sessionHash: string): Promise<boolean> {
    if (!this.pool) return (this.sessions.get(sessionHash)?.expiresAt ?? 0) > Date.now();
    const result = await this.pool.query('select token_hash from game_sessions where token_hash=$1 and expires_at>now()', [sessionHash]);
    return Boolean(result.rowCount);
  }
  private checkMemoryRoom(room: StoredRoom) {
    if (Object.values(room.players).some(seat => seat?.playerId && this.mergedInto.has(seat.playerId))) {
      throw new ServiceError(409, 'Your account was linked. Refresh your player identity.');
    }
  }
  private async saveMatch(client: PoolClient, room: StoredRoom) {
    const ids = Object.values(room.players).flatMap(seat => seat?.playerId ? [seat.playerId] : []);
    const accounts = await client.query<{ merged_into: string | null }>('select merged_into from game_players where id=any($1::uuid[]) order by id for update', [ids]);
    if (accounts.rows.some(account => account.merged_into)) throw new ServiceError(409, 'Your account was linked. Refresh your player identity before starting or joining a room.');
    const players = Object.fromEntries(Object.entries(room.players).map(([seat, value]) => [seat, value && { id: value.playerId, name: value.name }]));
    await client.query(`insert into game_matches(id,room_code,rules_version,state,players) values($1,$2,$3,$4,$5)
      on conflict(id) do update set state=excluded.state,players=excluded.players,updated_at=now()`,
    [room.matchId, room.code, RULES_VERSION, room.game, players]);
  }
  async cleanup(ttl: number, activeCodes: string[]) {
    const cutoff = Date.now() - ttl;
    if (!this.pool) {
      for (const [code, room] of this.rooms) if (room.touchedAt < cutoff && !activeCodes.includes(code)) this.rooms.delete(code);
      for (const [token, session] of this.sessions) if (session.expiresAt < Date.now()) this.sessions.delete(token);
      for (const [id, link] of this.links) if (link.expiresAt < Date.now()) this.links.delete(id);
      return;
    }
    await this.pool.query('delete from game_rooms where touched_at < $1 and not(code=any($2::text[]))', [new Date(cutoff), activeCodes]);
    await this.pool.query('delete from game_sessions where expires_at < now()');
    await this.pool.query('delete from game_links where expires_at < now()');
  }
  async pendingOutbox(): Promise<{ id: string; room_code: string }[]> {
    if (!this.pool) return [];
    const result = await this.pool.query<{ id: string; room_code: string }>('select id,room_code from game_outbox order by id limit 100');
    return result.rows;
  }
  async acknowledgeOutbox(ids: string[]) {
    if (ids.length) await this.pool?.query('delete from game_outbox where id=any($1::bigint[])', [ids]);
  }

  async guest(name: string): Promise<{ account: Account; token: string }> {
    const account = { id: randomUUID(), name };
    if (this.pool) await this.pool.query('insert into game_players(id,name) values($1,$2)', [account.id, name]);
    else this.accounts.set(account.id, account);
    const token = await this.issueSession(account.id);
    return { account: await this.account(token), token };
  }
  async identity(provider: 'supabase' | 'crazygames', subject: string, name: string) {
    let account: Account;
    if (!this.pool) {
      const key = `${provider}:${subject}`;
      const id = this.identities.get(key) ?? randomUUID();
      account = { id, name };
      this.accounts.set(id, account);
      this.identities.set(key, id);
    } else {
      account = await this.transaction(async client => {
        // Serialize first-time logins for the same external identity.
        await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))', [`${provider}:${subject}`]);
        const existing = await client.query<{ player_id: string }>('select player_id from game_identities where provider=$1 and subject=$2', [provider, subject]);
        const id = existing.rows[0]?.player_id ?? randomUUID();
        await client.query('insert into game_players(id,name) values($1,$2) on conflict(id) do update set name=excluded.name', [id, name]);
        await client.query('insert into game_identities(provider,subject,player_id) values($1,$2,$3) on conflict do nothing', [provider, subject, id]);
        return { id, name };
      });
    }
    const token = await this.issueSession(account.id);
    return { account: await this.account(token), token };
  }
  private async issueSession(playerId: string): Promise<string> {
    const token = newToken();
    const expiresAt = Date.now() + SESSION_MS;
    if (!this.pool) {
      while (this.mergedInto.has(playerId)) playerId = this.mergedInto.get(playerId)!;
      this.sessions.set(hashToken(token), { playerId, expiresAt });
    } else await this.transaction(async client => {
      let canonicalId = playerId;
      for (;;) {
        const result = await client.query<{ merged_into: string | null }>('select merged_into from game_players where id=$1 for update', [canonicalId]);
        if (!result.rows[0]) throw new ServiceError(401, 'Player account no longer exists.');
        if (!result.rows[0].merged_into) break;
        canonicalId = result.rows[0].merged_into;
      }
      await client.query('insert into game_sessions(token_hash,player_id,expires_at) values($1,$2,$3)', [hashToken(token), canonicalId, new Date(expiresAt)]);
    });
    return token;
  }
  async account(token: string | null): Promise<Account> {
    if (!token || !/^[a-f0-9]{48}$/.test(token)) throw new ServiceError(401, 'Sign in or continue as guest to play online.');
    if (!this.pool) {
      const session = this.sessions.get(hashToken(token));
      const account = session && session.expiresAt > Date.now() ? this.accounts.get(session.playerId) : undefined;
      if (account) return { ...account };
    } else {
      const result = await this.pool.query<Account>(`select p.id,p.name from game_sessions s join game_players p on p.id=s.player_id
        where s.token_hash=$1 and s.expires_at>now()`, [hashToken(token)]);
      if (result.rows[0]) return result.rows[0];
    }
    throw new ServiceError(401, 'Your player session expired. Sign in again or continue as a new guest.');
  }
  async logout(token: string) {
    if (!this.pool) this.sessions.delete(hashToken(token));
    else await this.pool.query('delete from game_sessions where token_hash=$1', [hashToken(token)]);
  }
  async playerRooms(playerId: string): Promise<StoredRoom[]> {
    if (!this.pool) return [...this.rooms.values()].filter(room => Object.values(room.players).some(seat => seat?.playerId === playerId)).map(room => structuredClone(room));
    const result = await this.pool.query<{ state: StoredRoom }>(`select state from game_rooms where
      state->'players'->'P1'->>'playerId'=$1 or state->'players'->'P2'->>'playerId'=$1 order by touched_at desc`, [playerId]);
    return result.rows.map(row => row.state);
  }
  async createLink(sourceId: string) {
    const code = randomBytes(6).toString('hex').toUpperCase();
    const link: Link = { id: randomUUID(), codeHash: hashToken(code), sourceId, destinationId: null, expiresAt: Date.now() + LINK_MS, consumed: false };
    if (!this.pool) this.links.set(link.id, link);
    else await this.pool.query('insert into game_links(id,code_hash,source_id,expires_at) values($1,$2,$3,$4)', [link.id, link.codeHash, sourceId, new Date(link.expiresAt)]);
    return { id: link.id, code, expiresAt: link.expiresAt };
  }
  async claimLink(code: string, destinationId: string): Promise<{ id: string }> {
    const codeHash = hashToken(code);
    if (!this.pool) {
      const link = [...this.links.values()].find(candidate => candidate.codeHash === codeHash);
      if (!link || link.consumed || link.expiresAt < Date.now() || link.destinationId || link.sourceId === destinationId) throw new ServiceError(400, 'This linking code is invalid or unavailable.');
      link.destinationId = destinationId;
      return { id: link.id };
    }
    const result = await this.pool.query<{ id: string }>(`update game_links set destination_id=$2 where code_hash=$1 and expires_at>now()
      and not consumed and destination_id is null and source_id<>$2 returning id`, [codeHash, destinationId]);
    if (!result.rows[0]) throw new ServiceError(400, 'This linking code is invalid or unavailable.');
    return result.rows[0];
  }
  async linkStatus(id: string, sourceId: string) {
    if (!this.pool) {
      const link = this.links.get(id);
      if (!link || link.sourceId !== sourceId) throw new ServiceError(404, 'Link request not found.');
      return { destination: link.destinationId ? this.accounts.get(link.destinationId) ?? null : null, consumed: link.consumed, expiresAt: link.expiresAt };
    }
    const result = await this.pool.query<{ destination_id: string | null; name: string | null; consumed: boolean; expires_at: Date }>(`select l.destination_id,p.name,l.consumed,l.expires_at
      from game_links l left join game_players p on p.id=l.destination_id where l.id=$1 and l.source_id=$2`, [id, sourceId]);
    const row = result.rows[0];
    if (!row) throw new ServiceError(404, 'Link request not found.');
    return { destination: row.destination_id ? { id: row.destination_id, name: row.name! } : null, consumed: row.consumed, expiresAt: row.expires_at.getTime() };
  }
  async confirmLink(id: string, sourceId: string) {
    if (!this.pool) {
      const link = this.links.get(id);
      if (!link || link.sourceId !== sourceId || !link.destinationId || link.consumed || link.expiresAt < Date.now()) throw new ServiceError(409, 'This link request cannot be confirmed.');
      if (this.mergedInto.has(sourceId) || this.mergedInto.has(link.destinationId)) throw new ServiceError(409, 'An account was already linked. Refresh your player identity.');
      if ([...this.matches.values()].some(room => Object.values(room.players).some(seat => seat?.playerId === link.destinationId))) throw new ServiceError(409, 'The destination has games. Linking established accounts is not supported.');
      for (const [key, playerId] of this.identities) if (playerId === link.destinationId) this.identities.set(key, sourceId);
      for (const session of this.sessions.values()) if (session.playerId === link.destinationId) session.playerId = sourceId;
      this.mergedInto.set(link.destinationId, sourceId);
      link.consumed = true;
      return;
    }
    await this.transaction(async client => {
      const result = await client.query<{ destination_id: string }>(`select destination_id from game_links
        where id=$1 and source_id=$2 and expires_at>now() and not consumed and destination_id is not null for update`, [id, sourceId]);
      const destinationId = result.rows[0]?.destination_id;
      if (!destinationId) throw new ServiceError(409, 'This link request cannot be confirmed.');
      const accounts = await client.query<{ merged_into: string | null }>('select merged_into from game_players where id=any($1::uuid[]) order by id for update', [[sourceId, destinationId]]);
      if (accounts.rows.some(account => account.merged_into)) throw new ServiceError(409, 'An account was already linked. Refresh your player identity.');
      const games = await client.query(`select 1 from game_matches where players->'P1'->>'id'=$1 or players->'P2'->>'id'=$1 limit 1`, [destinationId]);
      if (games.rowCount) throw new ServiceError(409, 'The destination has games. Linking established accounts is not supported.');
      await client.query('update game_identities set player_id=$1 where player_id=$2', [sourceId, destinationId]);
      await client.query('update game_sessions set player_id=$1 where player_id=$2', [sourceId, destinationId]);
      await client.query('update game_players set merged_into=$1 where id=$2', [sourceId, destinationId]);
      await client.query('update game_links set consumed=true where id=$1', [id]);
    });
  }
}
