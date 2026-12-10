import { useCallback, useEffect, useMemo, useState } from 'react';
import { BOXES, boxById, deniedTitle, formatViDate, formatVnd, METHOD_LABEL, STATUS_LABEL, STATUSES, type Preorder, type Status } from '../../shared/preorder';
import { GiftBox, type Variant } from '../public/art';

type Load =
  | { state: 'loading' }
  | { state: 'denied'; status: number; message: string }
  | { state: 'error'; message: string }
  | { state: 'ready'; orders: Preorder[]; actor: string };

/** One filled badge per status: gold = waiting for a call, red = confirmed, green = handed over, grey = cancelled. */
const STATUS_STYLE: Record<Status, string> = {
  new: 'bg-gold-soft text-lacquer',
  confirmed: 'bg-red text-cream',
  done: 'bg-jade text-cream',
  cancelled: 'bg-ink/10 text-ink/75',
};

/** Orders still to work on come first, soonest pickup first; finished and cancelled ones sink. */
const STATUS_ORDER: Record<Status, number> = { new: 0, confirmed: 0, done: 1, cancelled: 2 };

const TIME = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Ho_Chi_Minh',
});
/** "10/12 lúc 22:13" */
const viTime = (iso: string) => {
  const p = Object.fromEntries(TIME.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month} lúc ${p.hour}:${p.minute}`;
};

/**
 * Cloudflare Access answers an expired session with a redirect to its login page (seen as an
 * opaque redirect with `redirect: 'manual'`); a fresh page load goes through the login again.
 * A 401 from the Worker is not reloaded: that would loop when the page itself is not gated.
 */
const sessionGone = (res: Response) => res.type === 'opaqueredirect';

const control =
  'rounded-xl border-2 border-ink/15 bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-red-dark';

export function AdminApp() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState<ReadonlySet<number>>(new Set());
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/preorders', { headers: { Accept: 'application/json' }, redirect: 'manual' });
      if (sessionGone(res)) return window.location.reload();
      const body = (await res.json().catch(() => ({}))) as { preorders?: Preorder[]; actor?: string; error?: string };
      if (res.ok && body.preorders) setLoad({ state: 'ready', orders: body.preorders, actor: body.actor ?? '' });
      else if (res.status === 401 || res.status === 403 || res.status === 503)
        setLoad({ state: 'denied', status: res.status, message: body.error ?? 'Không có quyền.' });
      else setLoad({ state: 'error', message: body.error ?? `Lỗi ${res.status}` });
    } catch {
      setLoad({ state: 'error', message: 'Mất kết nối mạng.' });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const changeStatus = async (order: Preorder, status: Status) => {
    if (status === order.status) return;
    // A cancel is the one change a stray tap on a phone should not make silently.
    if (status === 'cancelled' && !window.confirm(`Huỷ đơn ${order.code} của ${order.name}?`)) return;
    setSaving((s) => new Set(s).add(order.id));
    try {
      const res = await fetch(`/api/admin/preorders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, from: order.status }),
        redirect: 'manual',
      });
      if (sessionGone(res)) return window.location.reload();
      const body = (await res.json().catch(() => ({}))) as { preorder?: Preorder; error?: string };
      if (res.status === 401) return setLoad({ state: 'denied', status: 401, message: body.error ?? 'Cần đăng nhập lại.' });
      if (body.preorder) {
        // 200: the change landed. 409: someone else changed it first; show what is true now.
        const updated = body.preorder;
        setLoad((l) => (l.state === 'ready' ? { ...l, orders: l.orders.map((o) => (o.id === updated.id ? updated : o)) } : l));
      }
      if (res.ok && body.preorder) {
        setToast({ kind: 'ok', text: `${order.code}: ${STATUS_LABEL[status]}` });
      } else {
        setToast({ kind: 'error', text: body.error ?? 'Chưa lưu được, thử lại.' });
      }
    } catch {
      setToast({ kind: 'error', text: 'Mất kết nối mạng, chưa lưu.' });
    } finally {
      setSaving((s) => {
        const next = new Set(s);
        next.delete(order.id);
        return next;
      });
    }
  };

  const orders = load.state === 'ready' ? load.orders : [];
  const counts = useMemo(() => {
    const c: Record<Status | 'all', number> = { all: orders.length, new: 0, confirmed: 0, done: 0, cancelled: 0 };
    for (const o of orders) c[o.status]++;
    return c;
  }, [orders]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders
      .filter(
        (o) => (filter === 'all' || o.status === filter) && (!q || o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q) || o.phone.includes(q)),
      )
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.pickupDate.localeCompare(b.pickupDate) || b.id - a.id);
  }, [orders, filter, query]);
  const boxesToMake = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of orders) if (o.status === 'new' || o.status === 'confirmed') m.set(o.box, (m.get(o.box) ?? 0) + o.quantity);
    return m;
  }, [orders]);

  const clearFilters = () => {
    setQuery('');
    setFilter('all');
  };

  return (
    <div className="paper min-h-dvh">
      <header className="lacquer border-b-2 border-gold text-cream">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-x-3 px-4 py-2 sm:gap-x-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <img src="/img/logo-may.svg" alt="" width="36" height="36" className="size-9 shrink-0" />
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold">
                <span className="hidden sm:inline">Tiệm bánh Mây · </span>Quản lý đơn
              </p>
              {load.state === 'ready' && <p className="truncate text-xs text-gold-bright max-sm:hidden">Đang đăng nhập: {load.actor}</p>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {load.state === 'ready' && (
              <a href="/api/admin/preorders.csv" className="inline-flex min-h-11 items-center rounded-full bg-gold-bright px-3 text-sm font-bold text-lacquer hover:bg-gold-soft sm:px-4">
                <span className="hidden sm:inline">Xuất&nbsp;</span>CSV
              </a>
            )}
            <a href="/cdn-cgi/access/logout" className="inline-flex min-h-11 items-center rounded-full border border-cream/60 px-3 text-sm font-semibold whitespace-nowrap hover:bg-black/20 sm:px-4">
              Đăng xuất
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-24 sm:px-6">
        {load.state === 'loading' && <p className="py-16 text-center text-ink/70">Đang tải đơn…</p>}

        {load.state === 'denied' && (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border-2 border-red bg-white p-6 text-center">
            <p className="text-lg font-bold text-red-dark">{deniedTitle(load.status)}</p>
            <p className="mt-2 text-ink/80">{load.message}</p>
            {load.status === 403 && (
              <a href="/cdn-cgi/access/logout" className="mt-4 inline-flex min-h-11 items-center rounded-full border-2 border-red px-5 font-semibold text-red-dark">
                Đăng xuất, dùng tài khoản khác
              </a>
            )}
          </div>
        )}

        {load.state === 'error' && (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border-2 border-red bg-white p-6 text-center">
            <p className="font-bold text-red-dark">Chưa tải được đơn</p>
            <p className="mt-2 text-ink/80">{load.message}</p>
            <button type="button" onClick={() => void refresh()} className="mt-4 min-h-11 rounded-full bg-red px-5 font-bold text-cream">
              Thử lại
            </button>
          </div>
        )}

        {load.state === 'ready' && (
          <>
            <section aria-label="Số hộp cần chuẩn bị (đơn mới và đã xác nhận)" className="grid grid-cols-3 gap-2 sm:gap-3">
              {BOXES.map((b) => (
                <div key={b.id} className="flex min-w-0 flex-col items-start gap-1 rounded-2xl sm:flex-row sm:items-center sm:gap-3 border-2 border-gold/70 bg-white px-3 py-2 sm:px-4 sm:py-3">
                  <GiftBox variant={b.id as Variant} className="h-auto w-10 shrink-0 sm:w-16" />
                  <div className="min-w-0">
                    <p className="truncate text-xs text-ink/75 sm:text-sm">
                      <span className="hidden sm:inline">Cần làm · </span>
                      {b.name.replace('Hộp ', '')}
                    </p>
                    <p className="font-display text-xl font-bold text-red-dark sm:text-2xl">
                      {boxesToMake.get(b.id) ?? 0} <span className="font-sans text-sm font-semibold sm:text-base">hộp</span>
                    </p>
                  </div>
                </div>
              ))}
            </section>

            <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div role="group" aria-label="Lọc theo trạng thái" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [mask-image:linear-gradient(90deg,#000_85%,transparent)] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-1 sm:[mask-image:none]">
                {(['all', ...STATUSES] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={filter === s}
                    onClick={() => setFilter(s)}
                    className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-3.5 text-sm font-semibold ${
                      filter === s ? 'border-red bg-red text-cream' : 'border-ink/15 bg-white text-ink hover:border-red/50'
                    }`}
                  >
                    {s === 'all' ? 'Tất cả' : STATUS_LABEL[s]}
                    <span className={`rounded-full px-1.5 text-xs ${filter === s ? 'bg-cream/20' : 'bg-ink/5'}`}>{counts[s]}</span>
                  </button>
                ))}
              </div>
              <label className="block lg:w-72">
                <span className="sr-only">Tìm theo mã đơn, tên hoặc số điện thoại</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm mã đơn, tên, SĐT"
                  className={`block min-h-11 w-full rounded-full px-4 [&::-webkit-search-cancel-button]:appearance-none ${control}`}
                />
              </label>
            </div>

            {shown.length === 0 ? (
              <div className="mt-10 text-center">
                <p className="text-ink/75">{orders.length === 0 ? 'Chưa có đơn nào.' : query.trim() ? `Không tìm thấy đơn nào cho “${query.trim()}”.` : 'Không có đơn ở trạng thái này.'}</p>
                {orders.length > 0 && (
                  <button type="button" onClick={clearFilters} className="mt-3 min-h-11 rounded-full border-2 border-red px-5 font-semibold text-red-dark hover:bg-gold-soft">
                    Xoá bộ lọc
                  </button>
                )}
              </div>
            ) : (
              <ul className="mt-4 grid gap-3">
                {shown.map((o) => {
                  const b = boxById(o.box);
                  return (
                    <li
                      key={o.id}
                      className={`grid gap-3 rounded-2xl border-2 border-ink/10 bg-white p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-center ${
                        o.status === 'cancelled' ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-red-dark">{o.code}</span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLE[o.status]}`}>{STATUS_LABEL[o.status]}</span>
                        </p>
                        <p className="mt-1 font-semibold">
                          {o.name} ·{' '}
                          <a href={`tel:${o.phone}`} className="inline-flex min-h-11 items-center text-red-dark underline decoration-gold underline-offset-2">
                            {o.phone}
                          </a>
                        </p>
                        <p className="text-sm text-ink/75">Đặt {viTime(o.createdAt)}</p>
                      </div>
                      <div className="min-w-0 text-[15px]">
                        <p className="font-semibold">
                          {o.quantity} × {b?.name ?? o.box} · {formatVnd(o.unitPrice * o.quantity)}
                        </p>
                        <p>
                          {METHOD_LABEL[o.method]} ngày {formatViDate(o.pickupDate)}
                        </p>
                        {o.address && <p className="text-ink/80">{o.address}</p>}
                        {o.note && <p className="text-ink/75 italic [overflow-wrap:break-word]">“{o.note}”</p>}
                        {o.updatedBy && o.updatedAt && (
                          <p className="text-xs text-ink/75">
                            Sửa bởi {o.updatedBy}, {viTime(o.updatedAt)}
                          </p>
                        )}
                      </div>
                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-ink/75" aria-hidden="true">
                          Trạng thái
                        </span>
                        <select
                          aria-label={`Trạng thái đơn ${o.code}`}
                          value={o.status}
                          disabled={saving.has(o.id)}
                          onChange={(e) => void changeStatus(o, e.target.value as Status)}
                          className={`min-h-11 w-full select-chevron pr-9 pl-3 font-semibold md:w-44 ${control}`}
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </main>

      {/* Always mounted so screen readers announce the text when it changes. */}
      <div aria-live="polite" role="status" className="sr-only">
        {toast?.kind === 'ok' ? toast.text : ''}
      </div>
      <div aria-live="assertive" role="alert" className="sr-only">
        {toast?.kind === 'error' ? toast.text : ''}
      </div>
      {toast && (
        <p
          aria-hidden="true"
          className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl px-5 py-2.5 text-center text-sm font-semibold text-balance shadow-lg sm:text-base ${
            toast.kind === 'ok' ? 'bg-jade text-white' : 'bg-red text-cream'
          }`}
        >
          {toast.text}
        </p>
      )}
    </div>
  );
}
