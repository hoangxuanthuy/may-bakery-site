import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Two pages: the Tết page (/) and the admin (/admin/). The Worker serves both from dist/.
 * SITE_URL is the deployed origin; share previews (og:image, og:url) need absolute URLs.
 */
const SITE_URL = (process.env.SITE_URL ?? 'https://may-bakery-site.thuy-hoang.workers.dev').replace(/\/$/, '');

const siteUrl = (): Plugin => ({
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', SITE_URL),
});

export default defineConfig({
  plugins: [react(), tailwindcss(), siteUrl()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        admin: path.resolve(__dirname, 'admin/index.html'),
      },
    },
  },
  server: {
    proxy: {
      // Dev only: the admin API needs a token; see scripts/dev-token.sh.
      '/api': {
        target: 'http://localhost:8787',
        headers: { 'Cf-Access-Jwt-Assertion': process.env.DEV_ACCESS_TOKEN ?? '' },
      },
    },
  },
});
