import type { MiddlewareHandler } from 'hono';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { AppBindings, Env } from './env';

/**
 * Admin gate for /admin and /api/admin/*.
 *
 * Cloudflare Access stops strangers at the edge, but the Worker does not trust that alone:
 * a preview URL, a second hostname or a misconfigured Access app would otherwise open the
 * orders to anyone. So every admin request carries `Cf-Access-Jwt-Assertion` and the Worker
 * verifies it itself: signature against the issuer's JWKS (RS256 only), issuer, audience,
 * expiry. The same code runs locally against Keycloak and deployed against Access; only the
 * four AUTH_* / ADMIN_EMAILS variables change.
 *
 *   no token / bad token          -> 401  (we don't know who you are)
 *   valid token, email not listed -> 403  (we know, and you may not)
 *   missing configuration         -> 503  (fail closed, never open)
 */

const jwksByUrl = new Map<string, JWTVerifyGetKey>();

function jwksFor(url: string): JWTVerifyGetKey {
  let jwks = jwksByUrl.get(url);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(url), { timeoutDuration: 5000, cooldownDuration: 30_000 });
    jwksByUrl.set(url, jwks);
  }
  return jwks;
}

export interface AuthConfig {
  issuer: string;
  jwksUrl: string;
  audience: string;
  admins: Set<string>;
}

/** The admin settings, or null when any of the three verification settings is missing. */
export function authConfig(env: Env): AuthConfig | null {
  const issuer = env.AUTH_ISSUER?.trim();
  const jwksUrl = env.AUTH_JWKS_URL?.trim();
  const audience = env.AUTH_AUDIENCE?.trim();
  if (!issuer || !jwksUrl || !audience) return null;
  try {
    new URL(jwksUrl);
  } catch {
    return null;
  }
  const admins = new Set(
    (env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
  return { issuer, jwksUrl, audience, admins };
}

export type AuthResult =
  | { ok: true; email: string }
  | { ok: false; status: 401 | 403 | 503; error: string };

export async function checkAdmin(
  token: string | undefined,
  config: AuthConfig | null,
  keys: (url: string) => JWTVerifyGetKey = jwksFor,
): Promise<AuthResult> {
  if (!config) return { ok: false, status: 503, error: 'Trang quản trị chưa được cấu hình đăng nhập.' };
  if (!token) return { ok: false, status: 401, error: 'Cần đăng nhập để vào trang quản trị.' };
  let email: unknown;
  try {
    const { payload } = await jwtVerify(token, keys(config.jwksUrl), {
      issuer: config.issuer,
      audience: config.audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    });
    email = payload.email;
  } catch (err) {
    // The key server failing (timeout, non-200, bad JSON, network) is our problem, not a bad login.
    const keyServerDown =
      !(err instanceof errors.JOSEError) || ['ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID', 'ERR_JOSE_GENERIC'].includes(err.code);
    if (keyServerDown) return { ok: false, status: 503, error: 'Chưa kiểm được đăng nhập lúc này, thử lại sau ít phút.' };
    return { ok: false, status: 401, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' };
  }
  if (typeof email !== 'string' || !email) {
    return { ok: false, status: 401, error: 'Phiên đăng nhập không có email.' };
  }
  if (!config.admins.has(email.toLowerCase())) {
    return { ok: false, status: 403, error: 'Chỉ chủ tiệm và quản lý được xem đơn.' };
  }
  return { ok: true, email: email.toLowerCase() };
}

export const requireAdmin: MiddlewareHandler<AppBindings> = async (c, next) => {
  const result = await checkAdmin(c.req.header('cf-access-jwt-assertion'), authConfig(c.env));
  if (!result.ok) return c.json({ error: result.error }, result.status);
  c.set('actor', result.email);
  await next();
};
