import { importSPKI, jwtVerify } from 'jose';
import { ServiceError } from './storage.ts';

export interface VerifiedIdentity {
  provider: 'supabase' | 'crazygames';
  subject: string;
  name: string;
}
export interface IdentityOptions {
  supabaseUrl?: string;
  supabaseKey?: string;
  crazyGamesId?: string;
}
function safeName(value: unknown): string {
  return typeof value === 'string' ? [...value].filter(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127).join('').trim().slice(0, 24) || 'Player' : 'Player';
}
export function createIdentityVerifier(options: IdentityOptions) {
  return async (provider: unknown, token: unknown): Promise<VerifiedIdentity> => {
    if (typeof token !== 'string' || !token || token.length > 12_000) throw new ServiceError(400, 'Send a valid sign-in token.');
    if (provider === 'supabase') {
      if (!options.supabaseUrl || !options.supabaseKey) throw new ServiceError(503, 'Standalone sign-in is not configured yet.');
      const response = await fetch(`${options.supabaseUrl}/auth/v1/user`, {
        headers: { apikey: options.supabaseKey, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 401 || response.status === 403) throw new ServiceError(401, 'Sign-in expired. Please sign in again.');
      if (!response.ok) throw new Error(`Supabase identity verification failed: ${response.status}`);
      const user: unknown = await response.json();
      if (!user || typeof user !== 'object' || !('id' in user) || typeof user.id !== 'string' ||
        ('is_anonymous' in user && user.is_anonymous)) throw new ServiceError(401, 'A registered account is required.');
      const metadata = 'user_metadata' in user && user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
      return { provider, subject: user.id, name: safeName('full_name' in metadata ? metadata.full_name : 'name' in metadata ? metadata.name : undefined) };
    }
    if (provider === 'crazygames') {
      if (!options.crazyGamesId) throw new ServiceError(503, 'CrazyGames sign-in is not configured yet.');
      const response = await fetch('https://sdk.crazygames.com/publicKey.json', { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(`CrazyGames key retrieval failed: ${response.status}`);
      const key: unknown = await response.json();
      if (!key || typeof key !== 'object' || !('publicKey' in key) || typeof key.publicKey !== 'string') throw new Error('CrazyGames returned an invalid public key.');
      const publicKey = await importSPKI(key.publicKey, 'RS256');
      let payload;
      try { ({ payload } = await jwtVerify(token, publicKey, { algorithms: ['RS256'], requiredClaims: ['exp', 'iat'] })); }
      catch { throw new ServiceError(401, 'CrazyGames sign-in is invalid or expired.'); }
      if (payload.gameId !== options.crazyGamesId || typeof payload.userId !== 'string' || !payload.userId) {
        throw new ServiceError(401, 'This CrazyGames token does not belong to this game.');
      }
      return { provider, subject: payload.userId, name: safeName(payload.username) };
    }
    throw new ServiceError(400, 'Choose a supported sign-in provider.');
  };
}
