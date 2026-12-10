// Read by `cf deploy` next to cloudflare.config.ts: where the built static assets live (`npm run build`).
import { defineWranglerConfig } from 'wrangler/experimental-config';

export default defineWranglerConfig({
  assetsDirectory: './dist',
});
