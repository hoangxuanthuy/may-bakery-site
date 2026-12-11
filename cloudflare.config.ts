import { bindings, defineConfig, triggers } from 'cf/config';

/**
 * Production deploy config for `cf deploy`. Keep in sync with wrangler.toml (local dev only):
 * change one, change the other.
 *
 * Site: https://may-bakery-site.<subdomain>.workers.dev (workers.dev on, preview URLs off so
 * Cloudflare Access on /admin has no second hostname to miss).
 *
 * Admin auth (worker/admin-auth.ts) verifies the `Cf-Access-Jwt-Assertion` JWT. Deployed, that JWT
 * is signed by Cloudflare Access (not Keycloak directly), so the issuer and keys are the Zero Trust
 * team domain and the audience is the Access application's AUD tag. Keycloak
 * (https://auth.dsai.vn/realms/training, client may-thuy-admin) is the IdP behind Access.
 * Placeholders below keep /admin closed until filled: the <team> URL does not parse, so the
 * Worker has no auth config and answers every admin request with 503 (fail closed).
 */
export default defineConfig({
  worker: {
    name: 'may-bakery-site',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'worker/index.ts',
    workersDev: true,
    previewUrls: false,
    assets: {
      runWorkerFirst: true,
    },
    // 19:00 UTC = 02:00 in Vietnam: delete orders older than 30 days (purgeOldOrders in worker/retention.ts).
    triggers: [triggers.scheduled({ schedule: '0 19 * * *' })],
    env: {
      // Before deploy: replace <team> with your Zero Trust team name (Zero Trust -> Settings -> Custom pages).
      AUTH_ISSUER: bindings.text('https://<team>.cloudflareaccess.com'),
      AUTH_JWKS_URL: bindings.text('https://<team>.cloudflareaccess.com/cdn-cgi/access/certs'),
      // Before deploy: AUD tag of the Access application guarding /admin and /api/admin
      // (Zero Trust -> Access -> Applications -> may-bakery-site admin -> Overview -> Application Audience (AUD) Tag).
      AUTH_AUDIENCE: bindings.text('REPLACE_WITH_ACCESS_AUD_TAG'),
      // Before deploy: comma-separated emails of the owner + manager (accounts from the Keycloak admin
      // in realm `training`). Anyone else who gets past Access is answered 403.
      ADMIN_EMAILS: bindings.text('REPLACE_WITH_OWNER_EMAIL,REPLACE_WITH_MANAGER_EMAIL'),
      DB: bindings.d1({
        name: 'may-bakery-db',
        // Before deploy: real id from `npx wrangler d1 create may-bakery-db` (also paste it into wrangler.toml),
        // then apply migrations remotely: `npm run db:migrate:remote`.
        id: '00000000-0000-0000-0000-000000000000',
      }),
      // 20 order submissions per 60 s per IP. Same namespace id as wrangler.toml.
      PREORDER_LIMITER: bindings.rateLimit({
        namespace: '2027',
        simple: { limit: 20, period: 60 },
      }),
      ASSETS: bindings.assets(),
    },
  },
});
