export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** 20 order submissions per 60 s per IP (cloudflare.config.ts / wrangler.toml). */
  PREORDER_LIMITER?: RateLimit;
  /** Who signs the admin JWT: Keycloak locally, `https://<team>.cloudflareaccess.com` deployed. */
  AUTH_ISSUER?: string;
  /** Where the issuer's public keys are. */
  AUTH_JWKS_URL?: string;
  /** Keycloak client id locally, the Access application's AUD tag deployed. */
  AUTH_AUDIENCE?: string;
  /** Comma-separated: the owner and the manager. Anyone else gets 403. */
  ADMIN_EMAILS?: string;
}

export interface AppBindings {
  Bindings: Env;
  Variables: {
    /** Email of the signed-in admin, written to updated_by. */
    actor: string;
  };
}
