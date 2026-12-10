import { deniedTitle } from '../shared/preorder';

// Colours mirror src/styles/tokens.css (cream, ink, red, red-dark, gold). This page is served
// by the Worker itself, before any asset, so it cannot use the Tailwind bundle.
const VI_RANGE =
  'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB';
const font = (subset: 'vietnamese' | 'latin', weight: 400 | 700) =>
  `@font-face{font-family:'Be Vietnam Pro';font-weight:${weight};font-display:swap;` +
  `src:url(/fonts/be-vietnam-pro-${subset}-${weight}-normal.woff2) format('woff2')` +
  (subset === 'vietnamese' ? `;unicode-range:${VI_RANGE}}` : '}');

const CSS = [
  font('vietnamese', 400),
  font('vietnamese', 700),
  font('latin', 400),
  font('latin', 700),
  '*{box-sizing:border-box}',
  "body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#fff8ec;color:#2a1a14;font:16px/1.55 'Be Vietnam Pro',system-ui,sans-serif}",
  'main{width:100%;max-width:420px;padding:28px;text-align:center;background:#fff;border:2px solid #b3261e;border-radius:20px;box-shadow:0 0 0 6px #fff8ec,0 0 0 8px #e0a526}',
  'img{width:56px;height:56px}',
  'h1{margin:14px 0 6px;font-size:22px;color:#7a1712}',
  'p{margin:0 0 18px;color:#2a1a14cc}',
  'nav{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}',
  'a{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border:2px solid #b3261e;border-radius:999px;background:#b3261e;color:#fff8ec;font-weight:700;text-decoration:none}',
  'a.ghost{background:none;color:#7a1712}',
  'a:focus-visible{outline:3px solid #7a1712;outline-offset:3px}',
  '@media(max-width:400px){body{padding:16px}main{padding:22px 18px}}',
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
