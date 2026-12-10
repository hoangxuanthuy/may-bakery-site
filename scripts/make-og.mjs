// Render scripts/og-image.html to public/og-tiem-banh-may.png (1200x630, the og:image).
// Usage: node scripts/make-og.mjs
// Playwright is not a dependency of this site: point PLAYWRIGHT_DIR at any folder that has it installed.
import { statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const playwrightDir = process.env.PLAYWRIGHT_DIR;
if (!playwrightDir) {
  console.error('Set PLAYWRIGHT_DIR to a folder where playwright is installed.');
  process.exit(1);
}
const { chromium } = createRequire(join(playwrightDir, 'package.json'))('playwright');

const out = join(root, 'public/og-tiem-banh-may.png');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(join(root, 'scripts/og-image.html')).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() => document.body.scrollWidth > 1200 || document.body.scrollHeight > 630);
  if (overflow) throw new Error('og-image.html overflows 1200x630');
  await page.screenshot({ path: out, type: 'png' });
} finally {
  await browser.close();
}
console.log(`${out} ${Math.round(statSync(out).size / 1024)} KB`);
