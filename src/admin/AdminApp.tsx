import { useCallback, useEffect, useMemo, useState } from 'react';
import { boxById, formatVnd, METHOD_LABEL, STATUS_LABEL, STATUSES, type Preorder, type Status } from '../../shared/preorder';

type Load =
  | { state: 'loading' }
  | { state: 'denied'; status: number; message: string }
  | { state: 'error'; message: string }
  | { state: 'ready'; orders: Preorder[]; actor: string };

const STATUS_STYLE: Record<Status, string> = {
  new: 'bg-gold-soft text-ink border-gold',
  confirmed: 'bg-white text-red-dark border-red',
  done: 'bg-jade/10 text-jade border-jade',
  cancelled: 'bg-ink/5 text-ink/70 border-ink/20',
};

const viDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
const viTime = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });

export function AdminApp() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState<number | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/preorders', { headers: { Accept: 'application/json' } });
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
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const changeStatus = async (order: Preorder, status: Status) => {
    if (status === order.status) return;
    setSaving(order.id);
    try {
      const res = await fetch(`/api/admin/preorders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const body = (await res.json().catch(() => ({}))) as { preorder?: Preorder; error?: string };
      if (res.ok && body.preorder) {
        const updated = body.preorder;
        setLoad((l) => (l.state === 'ready' ? { ...l, orders: l.orders.map((o) => (o.id === updated.id ? updated : o)) } : l));
        setToast({ kind: 'ok', text: `${order.code}: ${STATUS_LABEL[status]}` });
      } else {
        setToast({ kind: 'error', text: body.error ?? 'Chưa lưu được, thử lại.' });
      }
    } catch {
      setToast({ kind: 'error', text: 'Mất kết nối mạng, chưa lưu.' });
    } finally {
      setSaving(null);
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
    return orders.filter(
      (o) => (filter === 'all' || o.status === filter) && (!q || o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q) || o.phone.includes(q)),
    );
  }, [orders, filter, query]);
  const boxesToMake = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of orders) if (o.status === 'new' || o.status === 'confirmed') m.set(o.box, (m.get(o.box) ?? 0) + o.quantity);
    return m;
  }, [orders]);

  return (
    <div className="min-h-dvh">
      <header className="bg-red text-cream shadow-[0_2px_0_var(--may-gold)]">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/img/logo-may.svg" alt="" width="36" height="36" className="size-9 shrink-0" />
            <div className="min-w-0">
              <p className="truncate font-bold">Tiệm bánh Mây · Quản lý đơn</p>
              {load.state === 'ready' && <p className="truncate text-xs text-gold-soft">Đang đăng nhập: {load.actor}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {load.state === 'ready' && (
              <a href="/api/admin/preorders.csv" className="inline-flex min-h-10 items-center rounded-full bg-cream px-4 text-sm font-bold text-red-dark hover:bg-gold-soft">
                Xuất CSV
              </a>
            )}
            <a href="/cdn-cgi/access/logout" className="inline-flex min-h-10 items-center rounded-full border border-cream/60 px-4 text-sm font-semibold hover:bg-red-dark">
              Đăng xuất
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {load.state === 'loading' && <p className="py-16 text-center text-ink/70">Đang tải đơn…</p>}

        {load.state === 'denied' && (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border-2 border-red bg-white p-6 text-center">
            <p className="text-lg font-bold text-red-dark">{load.status === 403 ? 'Tài khoản không có quyền' : load.status === 503 ? 'Chưa cấu hình đăng nhập' : 'Cần đăng nhập'}</p>
            <p className="mt-2 text-ink/80">{load.message}</p>
            {load.status === 403 && <p className="mt-2 text-sm text-ink/70">Chỉ chủ tiệm và quản lý được xem đơn. Đăng xuất rồi đăng nhập bằng tài khoản khác.</p>}
          </div>
        )}

        {load.state === 'error' && (
          <div className="mx-auto mt-10 max-w-md rounded-2xl border-2 border-red bg-white p-6 text-center">
            <p className="font-bold text-red-dark">Chưa tải được đơn</p>
            <p className="mt-2 text-ink/80">{load.message}</p>
            <button type="button" onClick={() => void refresh()} className="mt-4 min-h-10 rounded-full bg-red px-5 font-bold text-cream">
              Thử lại
            </button>
          </div>
        )}

        {load.state === 'ready' && (
          <>
            <section aria-label="Hộp cần chuẩn bị" className="grid gap-3 sm:grid-cols-3">
              {(['hop-an-nhien', 'hop-sum-vay', 'hop-phu-quy'] as const).map((id) => (
                <div key={id} className="rounded-2xl border-2 border-gold/70 bg-white px-4 py-3">
                  <p className="text-sm text-ink/70">{boxById(id)!.name} cần làm</p>
                  <p className="text-2xl font-bold text-red-dark">{boxesToMake.get(id) ?? 0} hộp</p>
                </div>
              ))}
            </section>

            <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div role="tablist" aria-label="Lọc theo trạng thái" className="flex gap-2 overflow-x-auto pb-1">
                {(['all', ...STATUSES] as const).map((s) => (
                  <button
                    key={s}
                    role="tab"
                    aria-selected={filter === s}
                    type="button"
                    onClick={() => setFilter(s)}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border-2 px-3.5 text-sm font-semibold ${
                      filter === s ? 'border-red bg-red text-cream' : 'border-ink/15 bg-white text-ink hover:border-red/50'
                    }`}
                  >
                    {s === 'all' ? 'Tất cả' : STATUS_LABEL[s]}
                    <span className={`rounded-full px-1.5 text-xs ${filter === s ? 'bg-cream/20' : 'bg-ink/5'}`}>{counts[s]}</span>
                  </button>
                ))}
              </div>
              <label className="block md:w-72">
                <span className="sr-only">Tìm theo mã đơn, tên hoặc số điện thoại</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm mã đơn, tên, SĐT"
                  className="block w-full rounded-full border-2 border-ink/15 bg-white px-4 py-2 focus:border-red focus:outline-none"
                />
              </label>
            </div>

            {shown.length === 0 ? (
              <p className="mt-10 text-center text-ink/70">{orders.length === 0 ? 'Chưa có đơn nào.' : 'Không có đơn khớp bộ lọc.'}</p>
            ) : (
              <ul className="mt-4 grid gap-3">
                {shown.map((o) => {
                  const b = boxById(o.box);
                  return (
                    <li key={o.id} className="grid gap-3 rounded-2xl border-2 border-ink/10 bg-white p-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-center">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-red-dark">{o.code}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[o.status]}`}>{STATUS_LABEL[o.status]}</span>
                        </p>
                        <p className="mt-1 font-semibold">
                          {o.name} ·{' '}
                          <a href={`tel:${o.phone}`} className="text-red-dark underline decoration-gold underline-offset-2">
                            {o.phone}
                          </a>
                        </p>
                        <p className="text-sm text-ink/70">Đặt lúc {viTime(o.createdAt)}</p>
                      </div>
                      <div className="min-w-0 text-[15px]">
                        <p className="font-semibold">
                          {o.quantity} × {b?.name ?? o.box} · {b ? formatVnd(b.price * o.quantity) : ''}
                        </p>
                        <p>
                          {METHOD_LABEL[o.method]} ngày {viDate(o.pickupDate)}
                        </p>
                        {o.address && <p className="text-ink/80">{o.address}</p>}
                        {o.note && <p className="text-ink/70 italic">“{o.note}”</p>}
                        {o.updatedBy && o.updatedAt && (
                          <p className="text-xs text-ink/60">
                            Sửa bởi {o.updatedBy} lúc {viTime(o.updatedAt)}
                          </p>
                        )}
                      </div>
                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-ink/70">Trạng thái</span>
                        <select
                          value={o.status}
                          disabled={saving === o.id}
                          onChange={(e) => void changeStatus(o, e.target.value as Status)}
                          className="min-h-10 w-full rounded-xl border-2 border-ink/15 bg-white px-3 font-semibold focus:border-red focus:outline-none md:w-44"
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

      {toast && (
        <p
          role="status"
          className={`fixed bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-full px-5 py-2.5 font-semibold shadow-lg ${toast.kind === 'ok' ? 'bg-jade text-white' : 'bg-red text-cream'}`}
        >
          {toast.text}
        </p>
      )}
    </div>
  );
}
