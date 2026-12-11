import './_resolve-ts.ts';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { Env } from '../worker/env.ts';

const { default: app, isAdminPath } = await import('../worker/index.ts');
const { purgeOldOrders, RETENTION_DAYS } = await import('../worker/retention.ts');

const ORIGIN = 'https://may.example.com';

interface Stubs {
  env: Env;
  assetRequests: string[];
  limiterKeys: string[];
  binds: unknown[][];
}

/**
 * A fake Worker env: ASSETS answers 200 "asset", the limiter answers `limiterSuccess`,
 * DB answers each query with `dbResults` in turn (an Error is thrown, an object or null returned).
 */
function makeEnv(
  opts: { limiterSuccess?: boolean; limiter?: boolean; auth?: boolean; dbResults?: (object | Error | null)[] } = {},
): Stubs {
  const assetRequests: string[] = [];
  const limiterKeys: string[] = [];
  const binds: unknown[][] = [];
  const dbResults = [...(opts.dbResults ?? [])];
  const env = {
    ASSETS: {
      fetch: async (input: RequestInfo | URL) => {
        assetRequests.push(new Request(input as RequestInfo).url);
        return new Response('asset', { status: 200, headers: { 'Content-Type': 'text/html' } });
      },
    },
    DB: {
      prepare: () => ({
        bind: (...args: unknown[]) => {
          binds.push(args);
          return {
            first: async () => {
              if (dbResults.length === 0) throw new Error('DB stub: no result queued');
              const next = dbResults.shift();
              if (next instanceof Error) throw next;
              return next;
            },
          };
        },
      }),
    },
    ...(opts.limiter === false
      ? {}
      : {
          PREORDER_LIMITER: {
            limit: async ({ key }: { key: string }) => {
              limiterKeys.push(key);
              return { success: opts.limiterSuccess ?? true };
            },
          },
        }),
    ...(opts.auth === false
      ? {}
      : {
          AUTH_ISSUER: 'https://bakery.cloudflareaccess.com',
          AUTH_JWKS_URL: 'https://bakery.cloudflareaccess.com/cdn-cgi/access/certs',
          AUTH_AUDIENCE: 'aud-tag-123',
          ADMIN_EMAILS: 'owner@example.com',
        }),
  } as unknown as Env;
  return { env, assetRequests, limiterKeys, binds };
}

async function call(path: string, init: RequestInit = {}, stubs = makeEnv(), origin = ORIGIN) {
  const res = await app.fetch(new Request(`${origin}${path}`, init), stubs.env);
  return { res, stubs };
}

const json = async (res: Response) => (await res.json()) as Record<string, any>;

const validOrder = {
  name: 'Nguyễn Thị Mây',
  phone: '0901234567',
  box: 'hop-sum-vay',
  quantity: 2,
  pickupDate: '2027-01-25',
  method: 'pickup',
  consent: true,
};

const postJson = (body: string, headers: Record<string, string> = {}): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body,
});

function assertSecurityHeaders(res: Response) {
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(res.headers.get('Content-Security-Policy') ?? '', /default-src 'self'.*frame-ancestors 'none'/);
  assert.equal(res.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(res.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(res.headers.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
}

function assertAdminHeaders(res: Response) {
  assertSecurityHeaders(res);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
}

describe('isAdminPath (named export)', () => {
  const admin = [
    '/admin',
    '/admin/',
    '/admin/index.html',
    '/admin.html',
    '/ADMIN/',
    '/%61dmin',
    '/%2561dmin', // double-encoded
    '//admin',
    '\\admin',
    '/api/admin/preorders',
    '/API/ADMIN/preorders',
    '/x/..%2Fadmin/', // dot segment that only appears after decoding
    '/assets/..%2Fadmin%2Findex.html',
    '/api/%61dmin/preorders',
    '/api//admin/preorders',
    '/api%2Fadmin/preorders',
  ];
  const notAdmin = ['/', '/administrator', '/api/preorders', '/api/administer', '/static/admin.png', '/api'];
  for (const p of admin) test(`treats ${p} as admin`, () => assert.equal(isAdminPath(p), true));
  for (const p of notAdmin) test(`treats ${p} as public`, () => assert.equal(isAdminPath(p), false));

  test(
    'treats /%61dmin/%ZZ as admin when another part of the path cannot be decoded',
    () => {
      assert.equal(isAdminPath('/%61dmin/%ZZ'), true);
      assert.equal(isAdminPath('/%61dmin/index.html%C0'), true);
    },
  );
});

describe('worker: transport and headers', () => {
  test('redirects http to https for a public host with 301', async () => {
    const { res, stubs } = await call('/dat-hang?x=1', {}, makeEnv(), 'http://may.example.com');
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('Location'), 'https://may.example.com/dat-hang?x=1');
    assert.equal(stubs.assetRequests.length, 0);
  });

  test('redirects http admin paths before the gate', async () => {
    const { res } = await call('/admin', {}, makeEnv(), 'http://may.example.com');
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('Location'), 'https://may.example.com/admin');
  });

  for (const origin of ['http://localhost:8787', 'http://127.0.0.1:8787', 'http://[::1]:8787', 'http://may.localhost']) {
    test(`does not redirect ${origin}`, async () => {
      const { res } = await call('/', {}, makeEnv(), origin);
      assert.equal(res.status, 200);
    });
  }

  test('serves public pages from ASSETS with security headers but no admin headers', async () => {
    const { res, stubs } = await call('/');
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'asset');
    assert.deepEqual(stubs.assetRequests, [`${ORIGIN}/`]);
    assertSecurityHeaders(res);
    assert.equal(res.headers.get('Cache-Control'), null);
    assert.equal(res.headers.get('X-Robots-Tag'), null);
  });

  test('answers an unknown /api route with 404 JSON and security headers', async () => {
    const { res, stubs } = await call('/api/khong-ton-tai');
    assert.equal(res.status, 404);
    assert.match(res.headers.get('Content-Type') ?? '', /application\/json/);
    assert.deepEqual(await json(res), { error: 'Không tìm thấy.' });
    assertSecurityHeaders(res);
    assert.equal(stubs.assetRequests.length, 0);
  });

  test('answers GET /api/preorders (wrong method) with 404 JSON', async () => {
    const { res } = await call('/api/preorders');
    assert.equal(res.status, 404);
    assert.deepEqual(await json(res), { error: 'Không tìm thấy.' });
  });
});

describe('worker: admin gate', () => {
  const gated = [
    '/admin',
    '/admin/',
    '/admin/index.html',
    '/api/admin/preorders',
    '/api/admin/preorders.csv',
    '/%61dmin',
    '//admin',
    '/ADMIN/',
    '/api/%61dmin/preorders',
    '/API/ADMIN/preorders',
  ];

  for (const path of gated) {
    test(`answers ${path} without a token with 401, no-store and noindex`, async () => {
      const { res, stubs } = await call(path);
      assert.equal(res.status, 401);
      assert.ok((await json(res)).error);
      assertAdminHeaders(res);
      assert.equal(stubs.assetRequests.length, 0, 'ASSETS must not be reached');
    });
  }

  test('answers PATCH /api/admin/preorders/1 without a token with 401', async () => {
    const { res, stubs } = await call('/api/admin/preorders/1', postJson('{"status":"done"}', {}));
    assert.equal(res.status, 401);
    assert.equal(stubs.binds.length, 0);
  });

  test('answers a garbage token with 401', async () => {
    const { res } = await call('/api/admin/preorders', { headers: { 'Cf-Access-Jwt-Assertion': 'not.a.jwt' } });
    assert.equal(res.status, 401);
    assertAdminHeaders(res);
  });

  test('answers 503 (fail closed) when auth is not configured', async () => {
    const { res, stubs } = await call('/admin', {}, makeEnv({ auth: false }));
    assert.equal(res.status, 503);
    assertAdminHeaders(res);
    assert.equal(stubs.assetRequests.length, 0);
  });

  test(
    'gates /%61dmin/%ZZ even though part of the path cannot be decoded',
    async () => {
      const { res, stubs } = await call('/%61dmin/%ZZ');
      assert.equal(res.status, 401);
      assert.equal(stubs.assetRequests.length, 0);
    },
  );
});

describe('worker: POST /api/preorders', () => {
  test('answers malformed JSON with 400', async () => {
    const { res, stubs } = await call('/api/preorders', postJson('{"name": '));
    assert.equal(res.status, 400);
    assert.deepEqual(await json(res), { error: 'Dữ liệu gửi lên không phải JSON hợp lệ.' });
    assertSecurityHeaders(res);
    assert.equal(stubs.binds.length, 0);
  });

  test('answers a body over 8 KB with 413 (declared Content-Length)', async () => {
    const big = JSON.stringify({ ...validOrder, note: 'x'.repeat(9000) });
    const { res, stubs } = await call('/api/preorders', postJson(big));
    assert.equal(res.status, 413);
    assert.deepEqual(await json(res), { error: 'Dữ liệu gửi lên quá lớn.' });
    assert.equal(stubs.binds.length, 0);
  });

  test('answers a streamed body over 8 KB with 413 (no Content-Length)', async () => {
    const chunk = new TextEncoder().encode('x'.repeat(4096));
    const body = new ReadableStream<Uint8Array>({
      start(ctrl) {
        for (let i = 0; i < 3; i++) ctrl.enqueue(chunk);
        ctrl.close();
      },
    });
    const init = { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, duplex: 'half' } as RequestInit;
    const { res } = await call('/api/preorders', init);
    assert.equal(res.status, 413);
  });

  test('refuses a text/plain body with 415, so other sites cannot post orders without a preflight', async () => {
    const stubs = makeEnv();
    const { res } = await call(
      '/api/preorders',
      { method: 'POST', body: JSON.stringify(validOrder), headers: { 'Content-Type': 'text/plain' } },
      stubs,
    );
    assert.equal(res.status, 415);
    assert.equal(stubs.binds.length, 0);
  });

  test('answers 429 when the limiter says no, before reading the body', async () => {
    const stubs = makeEnv({ limiterSuccess: false });
    const { res } = await call('/api/preorders', postJson('{not json', { 'Cf-Connecting-Ip': '203.0.113.7' }), stubs);
    assert.equal(res.status, 429);
    assert.match((await json(res)).error, /đợi một phút/);
    assert.deepEqual(stubs.limiterKeys, ['203.0.113.7']);
    assertSecurityHeaders(res);
  });

  test('counts a request without Cf-Connecting-Ip under the key "local"', async () => {
    const stubs = makeEnv();
    await call('/api/preorders', postJson('{}'), stubs);
    assert.deepEqual(stubs.limiterKeys, ['local']);
  });

  test('answers an invalid order with 400 and fieldErrors', async () => {
    const { res, stubs } = await call('/api/preorders', postJson(JSON.stringify({ ...validOrder, phone: '12345', quantity: 0 })));
    assert.equal(res.status, 400);
    const body = await json(res);
    assert.equal(body.error, 'Vui lòng kiểm tra lại các ô được đánh dấu.');
    assert.deepEqual(Object.keys(body.fieldErrors).sort(), ['phone', 'quantity']);
    assert.equal(stubs.binds.length, 0);
  });

  test('stores a valid order and answers 201 with a MAY- code', async () => {
    const stubs = makeEnv({ dbResults: [{ id: 41 }] });
    const { res } = await call('/api/preorders', postJson(JSON.stringify({ ...validOrder, address: 'ignored', note: '' })), stubs);
    assert.equal(res.status, 201);
    const body = await json(res);
    assert.equal(body.id, 41);
    assert.match(body.code, /^MAY-[A-Z0-9]{6}$/);
    assert.ok(!Number.isNaN(Date.parse(body.createdAt)));
    assert.equal(stubs.binds.length, 1);
    const [code, name, phone, box, quantity, unitPrice, pickupDate, method, address, note, createdAt] = stubs.binds[0];
    assert.deepEqual(
      [code, name, phone, box, quantity, unitPrice, pickupDate, method, address, note, createdAt],
      [body.code, 'Nguyễn Thị Mây', '0901234567', 'hop-sum-vay', 2, 590_000, '2027-01-25', 'pickup', null, null, body.createdAt],
    );
  });

  test('draws a new code after a UNIQUE collision', async () => {
    const stubs = makeEnv({ dbResults: [new Error('D1_ERROR: UNIQUE constraint failed: preorders.code'), { id: 42 }] });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder)), stubs);
    assert.equal(res.status, 201);
    assert.equal(stubs.binds.length, 2);
  });

  test('stores the Idempotency-Key with the order', async () => {
    const stubs = makeEnv({ dbResults: [null, { id: 43 }] });
    const key = 'order-retry-0001';
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder), { 'Idempotency-Key': key }), stubs);
    assert.equal(res.status, 201);
    assert.deepEqual(stubs.binds[0], [key], 'looks the key up first');
    assert.equal(stubs.binds[1].at(-1), key, 'stores it with the new order');
  });

  test('answers a retried submission with the order already stored, without a second insert', async () => {
    const stored = { id: 41, code: 'MAY-B2R7WC', created_at: '2026-12-10T15:13:00.000Z' };
    const stubs = makeEnv({ dbResults: [stored] });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder), { 'Idempotency-Key': 'retry-key-0001' }), stubs);
    assert.equal(res.status, 200);
    assert.deepEqual(await json(res), { id: 41, code: 'MAY-B2R7WC', createdAt: '2026-12-10T15:13:00.000Z' });
    assert.equal(stubs.binds.length, 1);
  });

  test('answers with the winner when two copies of one submission race', async () => {
    const stored = { id: 45, code: 'MAY-Q9X4LM', created_at: '2026-12-10T15:20:00.000Z' };
    const stubs = makeEnv({
      dbResults: [null, new Error('D1_ERROR: UNIQUE constraint failed: preorders.request_id: SQLITE_CONSTRAINT'), stored],
    });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder), { 'Idempotency-Key': 'race-key-0001' }), stubs);
    assert.equal(res.status, 200);
    assert.equal((await json(res)).code, 'MAY-Q9X4LM');
    assert.equal(stubs.binds.length, 3);
  });

  test('fails with 500 instead of looping when the racing order cannot be read back', async (t) => {
    t.mock.method(console, 'error', () => {});
    const stubs = makeEnv({
      dbResults: [null, new Error('D1_ERROR: UNIQUE constraint failed: preorders.request_id: SQLITE_CONSTRAINT'), null],
    });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder), { 'Idempotency-Key': 'race-key-0002' }), stubs);
    assert.equal(res.status, 500);
    assert.equal(stubs.binds.length, 3);
  });

  test('ignores a malformed Idempotency-Key instead of storing it', async () => {
    const stubs = makeEnv({ dbResults: [{ id: 44 }] });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder), { 'Idempotency-Key': 'short' }), stubs);
    assert.equal(res.status, 201);
    assert.equal(stubs.binds.length, 1);
    assert.equal(stubs.binds[0].at(-1), null);
  });

  test('does not retry a UNIQUE error on another column as a code collision', async (t) => {
    t.mock.method(console, 'error', () => {});
    // Mentions 'UNIQUE' but not preorders.code: drawing a new code would not help.
    const stubs = makeEnv({ dbResults: [new Error('D1_ERROR: UNIQUE constraint failed: preorders.phone_per_day'), { id: 46 }] });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder)), stubs);
    assert.equal(res.status, 500);
    assert.equal(stubs.binds.length, 1);
  });

  test('answers 500 JSON with security headers when the DB fails otherwise', async (t) => {
    t.mock.method(console, 'error', () => {});
    const stubs = makeEnv({ dbResults: [new Error('D1_ERROR: disk full')] });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder)), stubs);
    assert.equal(res.status, 500);
    assert.deepEqual(await json(res), { error: 'Có lỗi xảy ra, vui lòng thử lại.' });
    assertSecurityHeaders(res);
  });

  test('accepts orders when no limiter is bound', async () => {
    const stubs = makeEnv({ limiter: false, dbResults: [{ id: 1 }] });
    const { res } = await call('/api/preorders', postJson(JSON.stringify(validOrder)), stubs);
    assert.equal(res.status, 201);
  });
});

describe('worker: admin API with a valid token', () => {
  const ISSUER = 'https://bakery.cloudflareaccess.com';
  const JWKS_URL = `${ISSUER}/cdn-cgi/access/certs`;
  let privateKey: CryptoKey;
  let jwksBody = '';
  const realFetch = globalThis.fetch;

  before(async () => {
    const pair = await generateKeyPair('RS256', { extractable: true });
    privateKey = pair.privateKey;
    jwksBody = JSON.stringify({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] });
    // The Worker fetches the JWKS over the network; answer that one URL locally.
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === JWKS_URL) return new Response(jwksBody, { headers: { 'Content-Type': 'application/json' } });
      return realFetch(input, init);
    }) as typeof fetch;
  });
  after(() => {
    globalThis.fetch = realFetch;
  });

  const token = (email = 'owner@example.com') =>
    new SignJWT({ email })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(ISSUER)
      .setAudience('aud-tag-123')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

  const row = {
    id: 7,
    code: 'MAY-B2R7WC',
    name: 'Nguyễn Thị Mây',
    phone: '0901234567',
    box: 'hop-sum-vay',
    quantity: 2,
    unit_price: 590_000,
    pickup_date: '2027-01-25',
    method: 'pickup',
    address: null,
    note: null,
    status: 'new',
    created_at: '2026-12-10T15:13:00.000Z',
    updated_by: null,
    updated_at: null,
  };

  /** makeEnv's DB only answers INSERT ... RETURNING; the admin routes also list with .all(). */
  /** `answer` picks the row each query returns; by default every query returns `updated`. */
  function adminEnv(
    updated: object | null = { ...row, status: 'done', updated_by: 'owner@example.com' },
    answer?: (sql: string) => object | null,
  ) {
    const stubs = makeEnv();
    const sql: string[] = [];
    (stubs.env as unknown as { DB: unknown }).DB = {
      prepare: (q: string) => {
        sql.push(q);
        return {
          all: async () => ({ results: [row] }),
          bind: (...args: unknown[]) => {
            stubs.binds.push(args);
            return { first: async () => (answer ? answer(q) : updated) };
          },
        };
      },
    };
    return { stubs, sql };
  }

  const authed = async (init: RequestInit = {}, email?: string) => ({
    ...init,
    headers: { ...(init.headers as Record<string, string>), 'Cf-Access-Jwt-Assertion': await token(email) },
  });

  test('lists orders with the signed-in email as actor', async () => {
    const { stubs } = adminEnv();
    const { res } = await call('/api/admin/preorders', await authed(), stubs);
    assert.equal(res.status, 200);
    assertAdminHeaders(res);
    const body = await json(res);
    assert.equal(body.actor, 'owner@example.com');
    assert.equal(body.preorders[0].code, 'MAY-B2R7WC');
    assert.equal(body.preorders[0].unitPrice, 590_000);
  });

  test('answers an email outside the allow-list with 403', async () => {
    const { stubs } = adminEnv();
    const { res } = await call('/api/admin/preorders', await authed({}, 'staff@example.com'), stubs);
    assert.equal(res.status, 403);
    assertAdminHeaders(res);
  });

  test('exports CSV as an attachment named with the Vietnam date', async (t) => {
    // 18:30 UTC on 10/12 is already 01:30 on 11/12 in Vietnam; a UTC date would say 10/12.
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T18:30:00Z') });
    const { stubs } = adminEnv();
    const { res } = await call('/api/admin/preorders.csv', await authed(), stubs);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('Content-Type') ?? '', /^text\/csv/);
    assert.equal(res.headers.get('Content-Disposition'), 'attachment; filename="don-dat-truoc-2026-12-11.csv"');
    assert.match(await res.text(), /MAY-B2R7WC/);
  });

  test('changes a status and records the editor from the token, not the body', async () => {
    const { stubs } = adminEnv();
    const init = await authed(postJson('{"status":"done","updatedBy":"someone@example.org"}'));
    const { res } = await call('/api/admin/preorders/7', { ...init, method: 'PATCH' }, stubs);
    assert.equal(res.status, 200);
    assert.equal((await json(res)).preorder.status, 'done');
    const [status, actor, , id] = stubs.binds[0];
    assert.deepEqual([status, actor, id], ['done', 'owner@example.com', 7]);
  });

  test('rejects an unknown status with 400', async () => {
    const { stubs } = adminEnv();
    const init = await authed(postJson('{"status":"shipped"}'));
    const { res } = await call('/api/admin/preorders/7', { ...init, method: 'PATCH' }, stubs);
    assert.equal(res.status, 400);
    assert.equal(stubs.binds.length, 0);
  });

  for (const id of ['abc', '0', '1e3', '0x10', '01']) {
    test(`answers PATCH with id "${id}" with 404 before touching the DB`, async () => {
      const { stubs } = adminEnv();
      const init = await authed(postJson('{"status":"done"}'));
      const { res } = await call(`/api/admin/preorders/${id}`, { ...init, method: 'PATCH' }, stubs);
      assert.equal(res.status, 404);
      assert.equal(stubs.binds.length, 0);
    });
  }

  test('refuses a change from a stale tab with 409 and the current order', async () => {
    const current = { ...row, status: 'cancelled', updated_by: 'quanly@example.com' };
    const { stubs, sql } = adminEnv(null, (q) => (q.startsWith('UPDATE') ? null : current));
    const init = await authed(postJson('{"status":"confirmed","from":"new"}'));
    const { res } = await call('/api/admin/preorders/7', { ...init, method: 'PATCH' }, stubs);
    assert.equal(res.status, 409);
    const body = await json(res);
    assert.equal(body.preorder.status, 'cancelled');
    assert.match(body.error, /quanly@example\.com/);
    assert.match(sql.find((q) => q.startsWith('UPDATE')) ?? '', /AND status = \?/);
    assert.deepEqual(stubs.binds[0].slice(-2), [7, 'new']);
  });

  test('answers a stale change for an order that no longer exists with 404', async () => {
    const { stubs } = adminEnv(null, () => null);
    const init = await authed(postJson('{"status":"confirmed","from":"new"}'));
    const { res } = await call('/api/admin/preorders/7', { ...init, method: 'PATCH' }, stubs);
    assert.equal(res.status, 404);
  });

  test('answers PATCH for a missing order with 404', async () => {
    const { stubs } = adminEnv(null);
    const init = await authed(postJson('{"status":"done"}'));
    const { res } = await call('/api/admin/preorders/999', { ...init, method: 'PATCH' }, stubs);
    assert.equal(res.status, 404);
  });
});

describe('old orders are deleted after 30 days', () => {
  const fakeDb = (changes: number) => {
    const calls: { sql: string; args: unknown[] }[] = [];
    const db = {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => {
          calls.push({ sql, args });
          return { run: async () => ({ meta: { changes } }) };
        },
      }),
    } as unknown as D1Database;
    return { db, calls };
  };

  test('deletes rows placed before now minus 30 days and reports the count', async () => {
    const { db, calls } = fakeDb(3);
    const n = await purgeOldOrders(db, new Date('2027-03-10T19:00:00.000Z'));
    assert.equal(RETENTION_DAYS, 30);
    assert.equal(n, 3);
    assert.equal(calls.length, 1);
    assert.match(calls[0].sql, /^DELETE FROM preorders WHERE created_at < \?$/);
    assert.deepEqual(calls[0].args, ['2027-02-08T19:00:00.000Z']);
  });

  test('the daily cron runs the purge through waitUntil', async () => {
    const { db, calls } = fakeDb(0);
    const waits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException: () => {} } as unknown as ExecutionContext;
    await app.scheduled!({ cron: '0 19 * * *', scheduledTime: Date.now(), noRetry() {} } as ScheduledController, { DB: db } as never, ctx);
    await Promise.all(waits);
    assert.equal(waits.length, 1);
    assert.equal(calls.length, 1);
  });
});
