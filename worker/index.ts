import { Hono } from 'hono';
import { boxById, fieldErrorsFrom, preorderSchema, STATUS_LABEL, statusSchema, type Preorder, type Status } from '../shared/preorder';
import { requireAdmin } from './admin-auth';
import { preordersCsv } from './csv';
import { deniedPage } from './denied-page';
import { purgeOldOrders } from './retention';
import type { AppBindings, Env } from './env';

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
export function normalizePath(rawPath: string): string {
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
  return p.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
}

export function isAdminPath(rawPath: string): boolean {
  const p = normalizePath(rawPath);
  // `/x/..%2Fadmin/` only reaches the admin if something later resolves the dots; treat any
  // dot segment as suspicious rather than guess how the asset server will read it.
  if (/(^|\/)\.\.?(\/|$)/.test(p)) return true;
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
      const wantsHtml = !normalizePath(url.pathname).startsWith('/api/') && (c.req.header('Accept') ?? '').includes('text/html');
      const res = wantsHtml ? await deniedPage(gate) : gate;
      applySecurityHeaders(res.headers, true);
      return res;
    }
  }
  await next();
  c.res = new Response(c.res.body, c.res); // asset responses have immutable headers
  applySecurityHeaders(c.res.headers, admin);
});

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
  // Same key as an earlier request = the browser retrying after a lost response: answer with
  // the order already stored instead of creating a second one.
  const key = c.req.header('Idempotency-Key');
  const requestId = key && /^[A-Za-z0-9-]{8,64}$/.test(key) ? key : null;
  const existing = async () =>
    requestId
      ? c.env.DB.prepare('SELECT id, code, created_at FROM preorders WHERE request_id = ?')
          .bind(requestId)
          .first<{ id: number; code: string; created_at: string }>()
      : null;
  const stored = await existing();
  if (stored) return c.json({ id: stored.id, code: stored.code, createdAt: stored.created_at }, 200);
  const createdAt = new Date().toISOString();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = orderCode();
    try {
      const row = await c.env.DB.prepare(
        `INSERT INTO preorders (code, name, phone, box, quantity, unit_price, pickup_date, method, address, note, status, created_at, request_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?) RETURNING id`,
      )
        .bind(code, d.name, d.phone, d.box, d.quantity, boxById(d.box)!.price, d.pickupDate, d.method, d.address, d.note, createdAt, requestId)
        .first<{ id: number }>();
      return c.json({ id: row!.id, code, createdAt }, 201);
    } catch (err) {
      const msg = String(err);
      if (msg.includes('preorders.request_id')) {
        // Two copies of the same submission raced; the other one won.
        const won = await existing();
        if (won) return c.json({ id: won.id, code: won.code, createdAt: won.created_at }, 200);
      }
      if (!msg.includes('UNIQUE') || !msg.includes('preorders.code')) throw err; // code collision: draw again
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
// The router's own check, in case the global gate ever changes; skipped when the gate already verified this request.
admin.use('*', (c, next) => (c.get('actor') ? next() : requireAdmin(c, next)));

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
  const { status, from } = parsed.data;
  // With `from`, the write only lands if nobody changed the order since the editor loaded it,
  // so a stale tab cannot bring a cancelled order back to life.
  const row = await c.env.DB.prepare(
    `UPDATE preorders SET status = ?, updated_by = ?, updated_at = ? WHERE id = ?${from ? ' AND status = ?' : ''} RETURNING *`,
  )
    .bind(status, c.get('actor'), new Date().toISOString(), id, ...(from ? [from] : []))
    .first<Row>();
  if (row) return c.json({ preorder: toPreorder(row) });
  const current = from ? await c.env.DB.prepare('SELECT * FROM preorders WHERE id = ?').bind(id).first<Row>() : null;
  if (!current) return c.json({ error: 'Không tìm thấy đơn.' }, 404);
  const error =
    current.status === from
      ? 'Đơn vừa thay đổi, vui lòng thử lại.' // it moved and came back between our two queries
      : `Đơn vừa được ${current.updated_by ?? 'người khác'} đổi sang “${STATUS_LABEL[current.status as Status]}”.`;
  return c.json({ error, preorder: toPreorder(current) }, 409);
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

export default {
  fetch: app.fetch,
  // Daily cron (02:00 Vietnam time), see cloudflare.config.ts / wrangler.toml.
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(purgeOldOrders(env.DB).then((n) => console.log('purged old orders', n)));
  },
} satisfies ExportedHandler<Env>;
