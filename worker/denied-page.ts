import { deniedTitle } from '../shared/preorder';

// Colours mirror src/styles/tokens.css (lacquer, paper, ink, red, red-dark, gold). This page is served
// by the Worker itself, before any asset, so it cannot use the Tailwind bundle.
const VI_RANGE =
  'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB';
const font = (family: 'Be Vietnam Pro' | 'Playfair Display', subset: 'vietnamese' | 'latin', weight: 400 | 700) =>
  `@font-face{font-family:'${family}';font-weight:${weight};font-display:swap;` +
  `src:url(/fonts/${family.toLowerCase().replace(/ /g, '-')}-${subset}-${weight}-normal.woff2) format('woff2')` +
  (subset === 'vietnamese' ? `;unicode-range:${VI_RANGE}}` : '}');

// Same auspicious-cloud tile as --may-clouds in tokens.css.
const CLOUDS = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='150' viewBox='0 0 220 150'%3E%3Cg fill='none' stroke='%23f2c14e' stroke-opacity='.075' stroke-width='1.6' stroke-linecap='round'%3E%3Cpath d='M8 40c0-7 6-12 13-11 2-7 11-10 17-5 5-5 14-3 16 4 6 0 10 5 9 10-1 4-4 6-8 6H14c-4 0-6-2-6-4z'/%3E%3Cpath d='M30 33c0-3 3-5 5-4s2 4 0 5M45 31c2-2 5-1 5 2'/%3E%3Cg transform='translate(110 74) scale(1.25)'%3E%3Cpath d='M8 40c0-7 6-12 13-11 2-7 11-10 17-5 5-5 14-3 16 4 6 0 10 5 9 10-1 4-4 6-8 6H14c-4 0-6-2-6-4z'/%3E%3Cpath d='M30 33c0-3 3-5 5-4s2 4 0 5M45 31c2-2 5-1 5 2'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`;

const CSS = [
  font('Be Vietnam Pro', 'vietnamese', 400),
  font('Be Vietnam Pro', 'vietnamese', 700),
  font('Be Vietnam Pro', 'latin', 400),
  font('Be Vietnam Pro', 'latin', 700),
  font('Playfair Display', 'vietnamese', 700),
  font('Playfair Display', 'latin', 700),
  '*{box-sizing:border-box}',
  `body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(60% 50% at 50% 40%,#8f1d14,transparent 70%),${CLOUDS} 0 0/220px 150px,#5c0e0a;color:#2a1a14;font:16px/1.55 'Be Vietnam Pro',system-ui,sans-serif}`,
  'main{width:100%;max-width:440px;padding:32px 28px;text-align:center;background:#f6ead3;border:2px solid #e0a526;border-radius:24px;box-shadow:0 0 0 6px #5c0e0a,0 0 0 8px #f2c14e,0 30px 60px -20px #000a}',
  'img{width:56px;height:56px}',
  "h1{margin:14px 0 8px;font:700 26px/1.25 'Playfair Display',Georgia,serif;color:#7a1712;text-wrap:balance}",
  'p{margin:0 0 18px;color:#2a1a14cc}',
  'nav{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}',
  'a{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border:2px solid #b3261e;border-radius:999px;background:#b3261e;color:#fff8ec;font-weight:700;text-decoration:none}',
  'a.ghost{background:none;color:#7a1712}',
  'a:focus-visible{outline:3px solid #7a1712;outline-offset:3px}',
  '@media(max-width:400px){body{padding:20px}main{padding:26px 18px}h1{font-size:23px}}',
].join('');

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Branded 401/403/503 page for browsers; same status as the JSON answer it replaces. */
export async function deniedPage(gate: Response): Promise<Response> {
  const { error } = (await gate.json().catch(() => ({}))) as { error?: string };
  const title = deniedTitle(gate.status);
  const logout = gate.status === 403 ? '<a class="ghost" href="/cdn-cgi/access/logout">Đăng xuất, dùng tài khoản khác</a>' : '';
  const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} · Tiệm bánh Mây</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>${CSS}</style>
</head>
<body>
<main>
<img src="/img/logo-may.svg" alt="" width="56" height="56">
<h1>${title}</h1>
<p>${escapeHtml(error ?? '')}</p>
<nav><a href="/">Về trang Tiệm bánh Mây</a>${logout}</nav>
</main>
</body>
</html>`;
  return new Response(html, { status: gate.status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
