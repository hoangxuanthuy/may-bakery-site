import './_resolve-ts.ts';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, createLocalJWKSet, errors, exportJWK, generateKeyPair, type JWTVerifyGetKey } from 'jose';
import type { AuthConfig } from '../worker/admin-auth.ts';
import type { Env } from '../worker/env.ts';

const { authConfig, checkAdmin } = await import('../worker/admin-auth.ts');

const ISSUER = 'https://bakery.cloudflareaccess.com';
const AUDIENCE = 'aud-tag-123';
const JWKS_URL = `${ISSUER}/cdn-cgi/access/certs`;
const KID = 'key-1';

type Pair = Awaited<ReturnType<typeof generateKeyPair>>;
let good: Pair;
let other: Pair;
let jwks: JWTVerifyGetKey;
const requestedUrls: string[] = [];
const keys = (url: string) => {
  requestedUrls.push(url);
  return jwks;
};

const config: AuthConfig = {
  issuer: ISSUER,
  jwksUrl: JWKS_URL,
  audience: AUDIENCE,
  admins: new Set(['owner@example.com', 'quanly@example.com']),
};

interface SignOpts {
  key?: Pair['privateKey'];
  kid?: string;
  issuer?: string;
  audience?: string;
  expiresAt?: number | string;
  claims?: Record<string, unknown>;
  noExp?: boolean;
}

async function sign(opts: SignOpts = {}) {
  const jwt = new SignJWT({ email: 'owner@example.com', ...opts.claims })
    .setProtectedHeader({ alg: 'RS256', kid: opts.kid ?? KID })
    .setIssuer(opts.issuer ?? ISSUER)
    .setAudience(opts.audience ?? AUDIENCE)
    .setIssuedAt();
  if (!opts.noExp) jwt.setExpirationTime(opts.expiresAt ?? '5m');
  return jwt.sign(opts.key ?? good.privateKey);
}

before(async () => {
  good = await generateKeyPair('RS256', { extractable: true });
  other = await generateKeyPair('RS256', { extractable: true });
  const jwk = await exportJWK(good.publicKey);
  jwks = createLocalJWKSet({ keys: [{ ...jwk, kid: KID, alg: 'RS256', use: 'sig' }] });
});

describe('checkAdmin', () => {
  test('returns 503, not 401, when the key server cannot be reached', async () => {
    const down = () => async () => {
      throw new TypeError('fetch failed');
    };
    const r = await checkAdmin(await sign(), config, down);
    assert.deepEqual(r.ok ? null : r.status, 503);
  });

  test('returns 503 when the key server answers with an error page', async () => {
    const broken = () => async () => {
      throw new errors.JOSEError('Expected 200 OK from the JSON Web Key Set HTTP response');
    };
    const r = await checkAdmin(await sign(), config, broken);
    assert.deepEqual(r.ok ? null : r.status, 503);
  });

  test('returns 503 when there is no config, even with a token', async () => {
    const r = await checkAdmin(await sign(), null, keys);
    assert.deepEqual({ ok: r.ok, status: !r.ok && r.status }, { ok: false, status: 503 });
  });

  test('returns 401 without a token', async () => {
    const r = await checkAdmin(undefined, config, keys);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for an empty token', async () => {
    const r = await checkAdmin('', config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for a garbage token', async () => {
    const r = await checkAdmin('not.a.jwt', config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for a wrong audience', async () => {
    const r = await checkAdmin(await sign({ audience: 'someone-else' }), config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for a wrong issuer', async () => {
    const r = await checkAdmin(await sign({ issuer: 'https://evil.example.com' }), config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for an expired token', async () => {
    const r = await checkAdmin(await sign({ expiresAt: Math.floor(Date.now() / 1000) - 60 }), config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for a token signed by another key under the same kid', async () => {
    const r = await checkAdmin(await sign({ key: other.privateKey }), config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for a token whose kid is not in the JWKS', async () => {
    const r = await checkAdmin(await sign({ kid: 'unknown-kid' }), config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for an HS256 token (only RS256 is allowed)', async () => {
    const hs = await new SignJWT({ email: 'owner@example.com' })
      .setProtectedHeader({ alg: 'HS256', kid: KID })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('a-shared-secret-that-is-long-enough!!'));
    const r = await checkAdmin(hs, config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for an unsigned alg:none token', async () => {
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 300;
    const none = `${b64({ alg: 'none' })}.${b64({ email: 'owner@example.com', iss: ISSUER, aud: AUDIENCE, exp })}.`;
    const r = await checkAdmin(none, config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for a valid token without an email claim', async () => {
    const r = await checkAdmin(await sign({ claims: { email: undefined } }), config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 401 for a valid token whose email is not a string', async () => {
    const r = await checkAdmin(await sign({ claims: { email: ['owner@example.com'] } }), config, keys);
    assert.equal(!r.ok && r.status, 401);
  });

  test('returns 403 for a valid token whose email is not in the allow-list', async () => {
    const r = await checkAdmin(await sign({ claims: { email: 'stranger@example.com' } }), config, keys);
    assert.equal(!r.ok && r.status, 403);
  });

  test('accepts an allowed email in any case and returns it lowercased', async () => {
    const r = await checkAdmin(await sign({ claims: { email: 'Owner@Example.COM' } }), config, keys);
    assert.deepEqual(r, { ok: true, email: 'owner@example.com' });
  });

  test('asks the key function for the configured JWKS URL', async () => {
    requestedUrls.length = 0;
    await checkAdmin(await sign(), config, keys);
    assert.deepEqual(requestedUrls, [JWKS_URL]);
  });

  test(
    'returns 401 for a token without exp',
    async () => {
      const r = await checkAdmin(await sign({ noExp: true }), config, keys);
      assert.equal(!r.ok && r.status, 401);
    },
  );
});

describe('authConfig', () => {
  const env = (patch: Partial<Env> = {}) =>
    ({
      AUTH_ISSUER: ISSUER,
      AUTH_JWKS_URL: JWKS_URL,
      AUTH_AUDIENCE: AUDIENCE,
      ADMIN_EMAILS: ' Owner@Example.com , ,quanly@example.com ',
      ...patch,
    }) as Env;

  test('builds a config with trimmed, lowercased admins', () => {
    const c = authConfig(env());
    assert.ok(c);
    assert.equal(c.issuer, ISSUER);
    assert.equal(c.jwksUrl, JWKS_URL);
    assert.equal(c.audience, AUDIENCE);
    assert.deepEqual([...c.admins].sort(), ['owner@example.com', 'quanly@example.com']);
  });

  for (const name of ['AUTH_ISSUER', 'AUTH_JWKS_URL', 'AUTH_AUDIENCE'] as const) {
    test(`returns null when ${name} is missing`, () => assert.equal(authConfig(env({ [name]: undefined })), null));
    test(`returns null when ${name} is blank`, () => assert.equal(authConfig(env({ [name]: '   ' })), null));
  }

  test('returns null for a JWKS URL that is not a URL', () => {
    assert.equal(authConfig(env({ AUTH_JWKS_URL: 'not a url' })), null);
  });

  test('missing ADMIN_EMAILS keeps the config but lets nobody in (403)', async () => {
    const c = authConfig(env({ ADMIN_EMAILS: undefined }));
    assert.ok(c);
    assert.equal(c.admins.size, 0);
    const r = await checkAdmin(await sign(), c, keys);
    assert.equal(!r.ok && r.status, 403);
  });

  test('a null config makes checkAdmin answer 503', async () => {
    const r = await checkAdmin(undefined, authConfig(env({ AUTH_AUDIENCE: undefined })), keys);
    assert.equal(!r.ok && r.status, 503);
  });
});
