import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportSPKI, generateKeyPair, SignJWT } from 'jose';
import { createIdentityVerifier } from './identity.ts';

test('CrazyGames identity verifies signature, expiry and the intended game ID', async t => {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const key = await exportSPKI(publicKey);
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
    assert.equal(url, 'https://sdk.crazygames.com/publicKey.json');
    return Response.json({ publicKey: key });
  });
  const verify = createIdentityVerifier({ crazyGamesId: 'our-game' });
  const sign = (gameId: string, expiration: string) => new SignJWT({ gameId, userId: 'cg-player', username: 'Player' })
    .setProtectedHeader({ alg: 'RS256' }).setIssuedAt().setExpirationTime(expiration).sign(privateKey);
  assert.deepEqual(await verify('crazygames', await sign('our-game', '1h')), { provider: 'crazygames', subject: 'cg-player', name: 'Player' });
  await assert.rejects(verify('crazygames', await sign('another-game', '1h')), /does not belong/);
  await assert.rejects(verify('crazygames', await sign('our-game', '-1h')), /invalid or expired/);
  const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"gameId":"our-game","userId":"cg-player"}').toString('base64url')}.`;
  await assert.rejects(verify('crazygames', unsigned), /invalid or expired/);
});

test('standalone identities come from Supabase verification, not client profile claims', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, options?: RequestInit) => {
    assert.equal(url, 'https://project.example/auth/v1/user');
    assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer access-token');
    return Response.json({ id: 'verified-user', user_metadata: { full_name: 'Verified Player' } });
  });
  const verify = createIdentityVerifier({ supabaseUrl: 'https://project.example', supabaseKey: 'public-test-key' });
  assert.deepEqual(await verify('supabase', 'access-token'), { provider: 'supabase', subject: 'verified-user', name: 'Verified Player' });
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  await assert.rejects(verify('supabase', 'expired-token'), /Sign-in expired/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'anonymous-user', is_anonymous: true }));
  await assert.rejects(verify('supabase', 'anonymous-token'), /registered account/);
  await assert.rejects(verify('unsupported', 'token'), /supported sign-in provider/);
});
