import { Hono } from 'hono';
import { boxById, fieldErrorsFrom, preorderSchema, statusSchema, type Preorder } from '../shared/preorder';
import { requireAdmin } from './admin-auth';
import { preordersCsv } from './csv';
import type { AppBindings } from './env';

/**
 * Tiệm bánh Mây: one Worker serves the Tết page, the order API and the admin.
 *
 *   /                      public page (static, dist/)
 *   POST /api/preorders    a customer's pre-order, rate limited, stored in D1
 *   /admin, /api/admin/*   owner and manager only (Cloudflare Access + JWT checked here too)
 *
 * `run_worker_first` sends every request through here before the static files, so the
 * admin HTML is never served to someone the gate has not let through. (The admin JS bundle
 * under /assets is public like any other bundle: it holds no data, only the UI code.)
 */

const app = new Hono<AppBindings>();

/** Largest order body we read. A real one is under 1 kB. */
const MAX_BODY_BYTES = 8 * 1024;

/**
 * Whether a path belongs to the admin, the way an attacker might spell it: any case,
 * %-encoded letters, doubled or trailing slashes. `/API/ADMIN/preorders` and
 * `/api/%61dmin/preorders` are admin paths too.
 */
export function isAdminPath(rawPath: string): boolean {
  let p = rawPath;
  for (let i = 0; i < 3; i++) {
    // Decode each run of %XX on its own: one broken escape (`/%61dmin/%ZZ`) must not
    // leave the rest of the path encoded and slip past the gate.
    const decoded = p.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      }
    });
    if (decoded === p) break;
    p = decoded;
  }
  p = p.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  return /^\/admin(\/|\.|$)/.test(p) || /^\/api\/admin(\/|\.|$)/.test(p);
}

const isLocalHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');

app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  if (url.protocol === 'http:' && !isLocalHost(url.hostname)) {
    url.protocol = 'https:';
    // 308 keeps the method and body; a 301 would turn a POST into a GET.
    const safe = c.req.method === 'GET' || c.req.method === 'HEAD';
    const res = c.redirect(url.toString(), safe ? 301 : 308);
    applySecurityHeaders(res.headers, false);
    return res;
  }
  const admin = isAdminPath(url.pathname);
  if (admin) {
    // Before anything else, whatever the route: an admin path needs a valid admin.
    const gate = await requireAdmin(c, async () => {});
    if (gate) {
      // A person opening /admin in a browser gets a readable page; API callers keep JSON.
      const wantsHtml = !url.pathname.toLowerCase().includes('/api') && (c.req.header('Accept') ?? '').includes('text/html');
      const res = wantsHtml ? await deniedPage(gate) : gate;
      applySecurityHeaders(res.headers, true);
      return res;
    }
  }
  await next();
  c.res = new Response(c.res.body, c.res); // asset responses have immutable headers
  applySecurityHeaders(c.res.headers, admin);
});

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Branded 401/403/503 page for browsers; same status as the JSON answer. */
async function deniedPage(gate: Response): Promise<Response> {
  const { error } = (await gate.json().catch(() => ({}))) as { error?: string };
  const title = gate.status === 403 ? 'Tài khoản không có quyền' : gate.status === 503 ? 'Chưa cấu hình đăng nhập' : 'Cần đăng nhập';
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title} · Tiệm bánh Mây</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>@font-face{font-family:'Be Vietnam Pro';font-weight:400;font-display:swap;src:url(/fonts/be-vietnam-pro-vietnamese-400-normal.woff2) format('woff2');unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}@font-face{font-family:'Be Vietnam Pro';font-weight:700;font-display:swap;src:url(/fonts/be-vietnam-pro-vietnamese-700-normal.woff2) format('woff2');unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}@font-face{font-family:'Be Vietnam Pro';font-weight:400;font-display:swap;src:url(/fonts/be-vietnam-pro-latin-400-normal.woff2) format('woff2')}@font-face{font-family:'Be Vietnam Pro';font-weight:700;font-display:swap;src:url(/fonts/be-vietnam-pro-latin-700-normal.woff2) format('woff2')}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fff8ec;color:#2a1a14;font:16px/1.55 'Be Vietnam Pro',system-ui,sans-serif;padding:24px;box-sizing:border-box}main{max-width:420px;width:100%;background:#fff;border:2px solid #b3261e;border-radius:20px;padding:28px;text-align:center;box-shadow:0 0 0 6px #fff8ec,0 0 0 8px #e0a526}img{width:56px;height:56px}h1{color:#7a1712;font-size:22px;margin:14px 0 6px}p{margin:0 0 18px;color:#2a1a14cc}nav{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}a{display:inline-flex;min-height:44px;align-items:center;padding:0 20px;border-radius:999px;background:#b3261e;color:#fff8ec;border:2px solid #b3261e;font-weight:700;text-decoration:none}a.ghost{background:none;color:#7a1712}@media(max-width:400px){body{padding:16px}main{padding:22px 18px}}a:focus-visible{outline:3px solid #7a1712;outline-offset:3px}</style></head><body><main><img src="/img/logo-may.svg" alt="" width="56" height="56"><h1>${title}</h1><p>${escapeHtml(error ?? '')}</p><nav><a href="/">Về trang Tiệm bánh Mây</a>${gate.status === 403 ? '<a class="ghost" href="/cdn-cgi/access/logout">Đăng xuất, dùng tài khoản khác</a>' : ''}</nav></main></body></html>`;
  return new Response(html, { status: gate.status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

/** Everything is served from this origin; inline styles only for React style props and the denial page. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function applySecurityHeaders(h: Headers, admin: boolean) {
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('X-Frame-Options', 'DENY');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  h.set('Content-Security-Policy', CSP);
  if (admin) {
    h.set('Cache-Control', 'no-store');
    h.set('X-Robots-Tag', 'noindex, nofollow');
  }
}

// ---- Public ----

/**
 * Six characters from the crypto RNG: not guessable, not derived from the row id.
 * No I, L, O, 0, 1: customers read the code to the shop over the phone.
 */
function orderCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 characters
  const out: string[] = [];
  const bytes = new Uint8Array(12);
  while (out.length < 6) {
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < 248 && out.length < 6) out.push(alphabet[b % 31]); // 248 = 8 * 31, no modulo bias
    }
  }
  return `MAY-${out.join('')}`;
}

const TOO_LARGE = { status: 413, error: 'Dữ liệu gửi lên quá lớn.' } as const;

/**
 * Reads at most MAX_BODY_BYTES and stops there, even for a chunked body with no
 * Content-Length: a 50 MB upload is cancelled after 8 KB instead of being buffered.
 */
async function readCapped(req: Request): Promise<Uint8Array | 'too-large' | null> {
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return 'too-large';
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const ch of chunks) {
    out.set(ch, at);
    at += ch.byteLength;
  }
  return out;
}

async function readJson(req: Request): Promise<{ body: unknown } | { status: 400 | 413 | 415; error: string }> {
  // Only real JSON: a cross-site <form> or no-cors fetch can send text/plain without a
  // preflight, application/json cannot. This keeps other websites from posting orders.
  const type = (req.headers.get('content-type') ?? '').toLowerCase();
  if (!type.startsWith('application/json')) return { status: 415, error: 'Chỉ nhận dữ liệu dạng JSON.' };
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return TOO_LARGE;
  const buf = await readCapped(req);
  if (buf === 'too-large') return TOO_LARGE;
  if (!buf) return { status: 400, error: 'Không đọc được dữ liệu gửi lên.' };
  try {
    return { body: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { status: 400, error: 'Dữ liệu gửi lên không phải JSON hợp lệ.' };
  }
}

app.post('/api/preorders', async (c) => {
  // Count the attempt before looking at it: a flood of junk must hit the limit too.
  if (c.env.PREORDER_LIMITER) {
    const ip = c.req.header('cf-connecting-ip') ?? 'local';
    const { success } = await c.env.PREORDER_LIMITER.limit({ key: ip });
    if (!success) return c.json({ error: 'Bạn gửi hơi nhanh, vui lòng đợi một phút rồi thử lại.' }, 429);
  }
  const read = await readJson(c.req.raw);
  if ('status' in read) return c.json({ error: read.error }, read.status);
  const parsed = preorderSchema.safeParse(read.body);
  if (!parsed.success) {
    return c.json({ error: 'Vui lòng kiểm tra lại các ô được đánh dấu.', fieldErrors: fieldErrorsFrom(parsed.error) }, 400);
  }
  const d = parsed.data;
  const createdAt = new Date().toISOString();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = orderCode();
    try {
      const row = await c.env.DB.prepare(
        `INSERT INTO preorders (code, name, phone, box, quantity, unit_price, pickup_date, method, address, note, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?) RETURNING id`,
      )
        .bind(code, d.name, d.phone, d.box, d.quantity, boxById(d.box)!.price, d.pickupDate, d.method, d.address, d.note, createdAt)
        .first<{ id: number }>();
      return c.json({ id: row!.id, code, createdAt }, 201);
    } catch (err) {
      if (!String(err).includes('UNIQUE')) throw err; // code collision: draw again
    }
  }
  throw new Error('could not draw a unique order code');
});

// ---- Admin (the gate above has already checked the token) ----

interface Row {
  id: number;
  code: string;
  name: string;
  phone: string;
  box: string;
  quantity: number;
  unit_price: number;
  pickup_date: string;
  method: string;
  address: string | null;
  note: string | null;
  status: string;
  created_at: string;
  updated_by: string | null;
  updated_at: string | null;
}

const toPreorder = (r: Row): Preorder =>
  ({
    id: r.id,
    code: r.code,
    name: r.name,
    phone: r.phone,
    box: r.box,
    quantity: r.quantity,
    unitPrice: r.unit_price,
    pickupDate: r.pickup_date,
    method: r.method,
    address: r.address,
    note: r.note,
    status: r.status,
    createdAt: r.created_at,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
  }) as Preorder;

const admin = new Hono<AppBindings>();
admin.use('*', requireAdmin); // the router's own check, in case the global gate ever changes

async function allPreorders(db: D1Database): Promise<Preorder[]> {
  const { results } = await db.prepare('SELECT * FROM preorders ORDER BY id DESC LIMIT 5000').all<Row>();
  return results.map(toPreorder);
}

admin.get('/preorders', async (c) => c.json({ preorders: await allPreorders(c.env.DB), actor: c.get('actor') }));

admin.get('/preorders.csv', async (c) => {
  // Vietnam date, like the timestamps inside the file (UTC would say yesterday before 07:00).
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  return c.body(preordersCsv(await allPreorders(c.env.DB)), 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="don-dat-truoc-${day}.csv"`,
  });
});

admin.patch('/preorders/:id', async (c) => {
  // Plain positive integers only: Number() would also take 1e3, 0x10 or 01.
  const raw = c.req.param('id');
  const id = /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(id) || id < 1) return c.json({ error: 'Không tìm thấy đơn.' }, 404);
  const read = await readJson(c.req.raw);
  if ('status' in read) return c.json({ error: read.error }, read.status);
  const parsed = statusSchema.safeParse(read.body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0].message }, 400);
  const row = await c.env.DB.prepare(
    'UPDATE preorders SET status = ?, updated_by = ?, updated_at = ? WHERE id = ? RETURNING *',
  )
    .bind(parsed.data.status, c.get('actor'), new Date().toISOString(), id)
    .first<Row>();
  if (!row) return c.json({ error: 'Không tìm thấy đơn.' }, 404);
  return c.json({ preorder: toPreorder(row) });
});

admin.all('*', (c) => c.json({ error: 'Không tìm thấy.' }, 404));

app.route('/api/admin', admin);
app.all('/api/*', (c) => c.json({ error: 'Không tìm thấy.' }, 404));

// /admin and /admin/ both serve the admin page (dist/admin/index.html).
app.get('/admin', (c) => c.env.ASSETS.fetch(new Request(new URL('/admin/', c.req.url), c.req.raw)));
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((err, c) => {
  // Never log bodies or tokens: they hold customers' phone numbers and addresses.
  console.error('unhandled', c.req.method, c.req.path, err instanceof Error ? err.message : String(err));
  return c.json({ error: 'Có lỗi xảy ra, vui lòng thử lại.' }, 500);
});

export default app;
