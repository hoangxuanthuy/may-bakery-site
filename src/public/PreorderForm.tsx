import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  BOXES,
  boxById,
  fieldErrorsFrom,
  formatViDate,
  formatVnd,
  MAX_QUANTITY,
  NOTE_MAX,
  PICKUP_FIRST,
  PICKUP_LAST,
  preorderSchema,
  type FieldErrors,
  type PreorderInput,
} from '../../shared/preorder';
import { GiftBox, type Variant } from './art';

type Draft = {
  name: string;
  phone: string;
  box: string;
  quantity: string;
  pickupDate: string;
  method: 'pickup' | 'delivery';
  address: string;
  note: string;
  consent: boolean;
};

const EMPTY: Draft = {
  name: '',
  phone: '',
  box: '',
  quantity: '1',
  pickupDate: '',
  method: 'pickup',
  address: '',
  note: '',
  consent: false,
};

/** Visual order of the fields, so the first error focused is the one highest on the page. */
const ORDER: (keyof Draft)[] = ['box', 'quantity', 'method', 'pickupDate', 'address', 'name', 'phone', 'note', 'consent'];

interface Placed {
  code: string;
  boxId: Variant;
  boxName: string;
  quantity: number;
  total: number;
  pickupDate: string;
  method: Draft['method'];
}

const toPayload = (d: Draft): PreorderInput => ({
  name: d.name,
  phone: d.phone.replace(/[\s.]/g, ''),
  box: d.box as PreorderInput['box'],
  quantity: d.quantity.trim() === '' ? Number.NaN : Number(d.quantity),
  pickupDate: d.pickupDate,
  method: d.method,
  address: d.method === 'delivery' ? d.address : undefined,
  note: d.note || undefined,
  consent: d.consent as true,
});

/** The pick-up window, one chip per day. 20/01/2027 is the 13th of the last lunar month (tháng Chạp). */
const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEKDAY_NAMES = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
const PICKUP_DAYS = (() => {
  const days = [];
  const last = Date.parse(`${PICKUP_LAST}T00:00:00Z`);
  for (let t = Date.parse(`${PICKUP_FIRST}T00:00:00Z`), lunar = 13; t <= last; t += 86_400_000, lunar++) {
    const d = new Date(t);
    const iso = d.toISOString().slice(0, 10);
    const day = `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    days.push({ iso, day, weekday: WEEKDAYS[d.getUTCDay()], lunar: `${lunar} Chạp`, spoken: `${WEEKDAY_NAMES[d.getUTCDay()]}, ${day}, ${lunar} tháng Chạp` });
  }
  return days;
})();

/** randomUUID needs a secure context and iOS 15.4+; fall back to 16 random bytes elsewhere. */
const newRequestKey = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export function PreorderForm({ box, onBoxChange }: { box: string; onBoxChange: (id: string) => void }) {
  const [draft, setDraft] = useState<Draft>({ ...EMPTY, box });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);
  // One key per order: a retry after a lost response is recognised by the server, not stored twice.
  const requestKey = useRef('');
  if (!requestKey.current) requestKey.current = newRequestKey();
  const formRef = useRef<HTMLFormElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  // Phones get a bar with the total and the send button while the form is on screen but its own button is not.
  const [formSeen, setFormSeen] = useState(false);
  const [footSeen, setFootSeen] = useState(false);
  const showBar = formSeen && !footSeen;
  useEffect(() => {
    const form = formRef.current;
    const foot = footRef.current;
    if (!form || !foot || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) (e.target === form ? setFormSeen : setFootSeen)(e.isIntersecting);
    });
    io.observe(form);
    io.observe(foot);
    return () => io.disconnect();
  }, [placed]);

  // The box picked from a product card above wins over the form's own value.
  if (box && box !== draft.box && !placed) {
    requestKey.current = newRequestKey();
    setDraft((d) => ({ ...d, box }));
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    // Changed details are a different order, so they must not be matched to an earlier attempt.
    requestKey.current = newRequestKey();
    if (key === 'box') onBoxChange(value as string);
    // An error clears as soon as the customer touches its field; nothing new turns red until they submit.
    if (errors[key as keyof FieldErrors]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const focusFirst = (errs: FieldErrors) => {
    const first = ORDER.find((k) => errs[k as keyof FieldErrors]);
    if (!first) return;
    const el = formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`);
    el?.focus({ preventScroll: true });
    el?.closest('[data-field]')?.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const payload = toPayload(draft);
    const check = preorderSchema.safeParse(payload);
    if (!check.success) {
      const errs = fieldErrorsFrom(check.error);
      setErrors(errs);
      focusFirst(errs);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      const res = await fetch('/api/preorders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestKey.current },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as { code?: string; error?: string; fieldErrors?: FieldErrors };
      if (res.ok && body.code) {
        const b = boxById(check.data.box)!;
        setPlaced({
          code: body.code,
          boxId: b.id as Variant,
          boxName: b.name,
          quantity: check.data.quantity,
          total: b.price * check.data.quantity,
          pickupDate: check.data.pickupDate,
          method: check.data.method,
        });
        requestAnimationFrame(() => successRef.current?.focus());
        return;
      }
      if (body.fieldErrors) {
        setErrors(body.fieldErrors);
        focusFirst(body.fieldErrors);
      }
      setBanner(body.error ?? 'Chưa gửi được đơn, vui lòng thử lại.');
    } catch {
      setBanner('Mất kết nối mạng, chưa rõ đơn đã tới tiệm chưa. Bấm gửi lại: tiệm sẽ không nhận trùng đơn.');
    } finally {
      setSending(false);
    }
  };

  const again = () => {
    setPlaced(null);
    requestKey.current = newRequestKey();
    setDraft({ ...EMPTY, box: draft.box });
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[name="name"]')?.focus());
  };

  if (placed) {
    return (
      <div
        ref={successRef}
        tabIndex={-1}
        data-testid="preorder-success"
        className="mx-auto grid max-w-4xl overflow-hidden rounded-[32px] border-2 border-gold-bright bg-cream shadow-[0_40px_60px_-40px_rgb(0_0_0/0.6)] outline-none md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
        role="status"
      >
        <div className={`grid place-items-center px-6 pt-8 pb-4 md:py-10 ${placed.boxId === 'hop-an-nhien' ? 'paper' : 'lacquer'}`}>
          <GiftBox variant={placed.boxId} open className="h-auto w-full max-w-[300px]" />
        </div>
        <div className="p-6 text-center sm:p-9 md:text-left">
          <p className="text-sm font-bold tracking-[0.18em] text-red uppercase">Đặt trước thành công</p>
          <p className="mt-3 font-display text-2xl font-bold text-balance text-red-dark">Cảm ơn bạn, tiệm đã nhận&nbsp;đơn!</p>
          <p className="mt-4 text-ink/75">Mã đơn của bạn</p>
          <p className="mt-1 inline-block rounded-2xl border-2 border-dashed border-gold bg-white px-4 py-2 font-mono text-3xl font-bold tracking-wider text-red-dark sm:text-4xl">
            {placed.code}
          </p>
          <dl className="mx-auto mt-6 grid max-w-sm grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 text-left text-[15px] md:mx-0">
            <dt className="text-ink/70">Hộp quà</dt>
            <dd className="font-semibold">
              {placed.quantity} × {placed.boxName}
            </dd>
            <dt className="text-ink/70">Tạm tính</dt>
            <dd className="font-semibold">{formatVnd(placed.total)}</dd>
            <dt className="text-ink/70">{placed.method === 'delivery' ? 'Giao ngày' : 'Nhận ngày'}</dt>
            <dd className="font-semibold">{formatViDate(placed.pickupDate)}</dd>
          </dl>
          <p className="mt-6 text-[15px] leading-relaxed text-pretty text-ink/80">
            <span className="block">Ở tiệm thật, tiệm sẽ gọi xác nhận trong 24&nbsp;giờ.</span>
            <span className="block">Đây là trang mẫu nên sẽ không có cuộc gọi nào, đơn cũng không được giao.</span>
          </p>
          <button
            type="button"
            onClick={again}
            className="mt-6 inline-flex min-h-12 items-center rounded-full border-2 border-red px-6 font-semibold text-red transition hover:bg-red hover:text-cream"
          >
            Đặt thêm một đơn
          </button>
        </div>
      </div>
    );
  }

  const chosen = boxById(draft.box);
  const qty = Number(draft.quantity);
  const qtyOk = Number.isInteger(qty) && qty >= 1 && qty <= MAX_QUANTITY;
  const total = chosen && qtyOk ? chosen.price * qty : null;
  const sendLabel = sending ? 'Đang gửi…' : 'Gửi đơn đặt trước';

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
      <form
        id="preorder-form"
        ref={formRef}
        noValidate
        onSubmit={submit}
        className="grid gap-8 rounded-[32px] border-2 border-gold-bright/70 bg-cream p-5 shadow-[0_40px_60px_-40px_rgb(0_0_0/0.6)] sm:p-8"
        aria-describedby={banner ? 'form-banner' : undefined}
      >
        <Step n={1} title="Chọn hộp quà">
          <fieldset data-field className="min-w-0" aria-describedby={errors.box ? 'box-error' : undefined}>
            <legend className="sr-only">Hộp quà</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {BOXES.map((b) => {
                const on = draft.box === b.id;
                return (
                  <label
                    key={b.id}
                    className={`relative flex min-h-[7.5rem] min-w-0 cursor-pointer items-center gap-3 rounded-2xl sm:min-h-0 border-2 bg-white p-3 transition sm:flex-col sm:items-stretch sm:pt-4 ${
                      on ? 'border-red shadow-[0_0_0_4px_var(--may-gold-soft)]' : errors.box ? 'border-red/60' : 'border-ink/12 hover:border-red/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="box"
                      value={b.id}
                      checked={on}
                      onChange={() => set('box', b.id)}
                      aria-invalid={errors.box ? true : undefined}
                      aria-describedby={errors.box ? 'box-error' : undefined}
                      className="size-5 shrink-0 accent-red sm:absolute sm:top-3 sm:left-3"
                    />
                    <GiftBox variant={b.id as Variant} open={on} className="h-auto w-20 shrink-0 sm:mx-auto sm:w-full sm:max-w-[150px]" />
                    <span className="min-w-0 flex-1 sm:text-center">
                      <span className="block font-display text-lg leading-tight font-bold text-red-dark">{b.name}</span>
                      <span className="block font-bold text-ink">{formatVnd(b.price)}</span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-balance text-ink/65">
                        {b.contents.slice(0, 2).map((c, i) => (
                          <Fragment key={c}>
                            {i > 0 && ', '}
                            <span className="whitespace-nowrap">{c}</span>
                          </Fragment>
                        ))}
                        {b.contents.length > 2 && (
                          <>
                            {', '}
                            <span className="whitespace-nowrap">thêm {b.contents.length - 2}&nbsp;món</span>
                          </>
                        )}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <ErrorText id="box-error" text={errors.box} />
          </fieldset>

          <Field name="quantity" label="Số hộp" hint={`1 đến ${MAX_QUANTITY} hộp mỗi đơn.`} error={errors.quantity}>
            {(p) => (
              <div className="flex max-w-xs items-stretch gap-2">
                <StepButton label="Bớt một hộp" disabled={qty <= 1} onClick={() => set('quantity', String(Math.max(1, (Number.isFinite(qty) ? qty : 1) - 1)))}>
                  −
                </StepButton>
                <input
                  {...p}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_QUANTITY}
                  step={1}
                  value={draft.quantity}
                  onChange={(e) => set('quantity', e.target.value)}
                  className={`${p.className} min-w-16 px-2 text-center text-lg font-bold`}
                />
                <StepButton label="Thêm một hộp" disabled={qty >= MAX_QUANTITY} onClick={() => set('quantity', String(Math.min(MAX_QUANTITY, (Number.isFinite(qty) ? qty : 0) + 1)))}>
                  +
                </StepButton>
              </div>
            )}
          </Field>
        </Step>

        <Step n={2} title="Nhận hàng">
          <fieldset data-field className="min-w-0">
            <legend className="mb-2 font-semibold text-ink">Cách nhận hàng</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ['pickup', 'Tự đến lấy', 'Tại tiệm, 12 Kỳ Đồng', ShopIcon],
                  ['delivery', 'Giao tận nơi', 'Trong TP.HCM', ScooterIcon],
                ] as const
              ).map(([value, title, sub, Icon]) => (
                <label
                  key={value}
                  className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 bg-white px-3 py-3 transition sm:px-4 ${
                    draft.method === value ? 'border-red shadow-[0_0_0_4px_var(--may-gold-soft)]' : 'border-ink/12 hover:border-red/50'
                  }`}
                >
                  <input type="radio" name="method" value={value} checked={draft.method === value} onChange={() => set('method', value)} className="size-5 shrink-0 accent-red" />
                  <Icon />
                  <span className="min-w-0">
                    <span className="block font-semibold">{title}</span>
                    <span className="block text-sm text-ink/70">{sub}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset data-field className="min-w-0" aria-describedby={errors.pickupDate ? 'pickupDate-error' : 'pickupDate-hint'}>
            <legend className="mb-2 font-semibold text-ink">{draft.method === 'delivery' ? 'Ngày giao hàng' : 'Ngày nhận hàng'}</legend>
            <div
              className={`-mx-1 flex snap-x gap-2 overflow-x-auto rounded-2xl px-1 pt-1 pb-3 [mask-image:linear-gradient(90deg,#000_82%,transparent)] [scrollbar-width:thin] sm:grid sm:grid-cols-6 sm:overflow-visible sm:pb-1 sm:[mask-image:none] ${
                errors.pickupDate ? 'border-2 border-red bg-red/5 p-1' : 'border-2 border-transparent'
              }`}
            >
              {PICKUP_DAYS.map((d) => {
                const on = draft.pickupDate === d.iso;
                return (
                  <label
                    key={d.iso}
                    className={`relative grid w-[4.6rem] shrink-0 snap-start place-items-center rounded-2xl border-2 px-1 py-2 text-center transition sm:w-auto ${
                      on ? 'border-red bg-red text-cream shadow-[0_0_0_4px_var(--may-gold-soft)]' : 'border-ink/12 bg-white hover:border-red/50'
                    }`}
                  >
                    {/* The input itself covers the chip, so a tap anywhere selects it and it keeps the focus ring. */}
                    <input
                      type="radio"
                      name="pickupDate"
                      value={d.iso}
                      checked={on}
                      onChange={() => set('pickupDate', d.iso)}
                      aria-invalid={errors.pickupDate ? true : undefined}
                      aria-label={d.spoken}
                      className="absolute inset-0 size-full cursor-pointer appearance-none rounded-2xl"
                    />
                    <span className={`pointer-events-none text-xs font-semibold ${on ? 'text-gold-soft' : 'text-ink/60'}`}>{d.weekday}</span>
                    <span className="pointer-events-none font-display text-xl leading-tight font-bold">{d.day}</span>
                    <span className={`pointer-events-none text-[11px] whitespace-nowrap ${on ? 'text-cream/85' : 'text-ink/60'}`}>{d.lunar}</span>
                  </label>
                );
              })}
            </div>
            <ErrorText id="pickupDate-error" text={errors.pickupDate} />
            {!errors.pickupDate && (
              <p id="pickupDate-hint" className="mt-2 text-sm text-ink/70 sm:mt-3">
                Từ 20/01 đến 05/02/2027 (13 – 29 tháng Chạp).<span className="sm:hidden"> Vuốt ngang để xem thêm ngày.</span>
              </p>
            )}
          </fieldset>

          {draft.method === 'delivery' && (
            <Field name="address" label="Địa chỉ giao hàng" error={errors.address}>
              {(p) => (
                <textarea {...p} rows={2} autoComplete="street-address" maxLength={300} value={draft.address} onChange={(e) => set('address', e.target.value)} placeholder="Số nhà, đường, phường, quận" />
              )}
            </Field>
          )}
        </Step>

        <Step n={3} title="Người đặt">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field name="name" label="Họ tên" error={errors.name}>
              {(p) => (
                <input {...p} type="text" autoComplete="name" maxLength={80} value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="VD: Nguyễn Thị Lan" />
              )}
            </Field>
            <Field name="phone" label="Số điện thoại" hint="Tiệm gọi số này để xác nhận đơn." error={errors.phone}>
              {(p) => (
                <input {...p} type="tel" inputMode="numeric" autoComplete="tel" value={draft.phone} onChange={(e) => set('phone', e.target.value)} placeholder="VD: 09xx xxx xxx" />
              )}
            </Field>
          </div>

          <Field name="note" label="Lời chúc trên thiệp, ghi chú" optional hint="Tiệm viết tay lời chúc này lên thiệp." error={errors.note}>
            {(p) => <textarea {...p} rows={3} maxLength={NOTE_MAX} value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="VD: Chúc ông bà năm mới an khang" />}
          </Field>

          <div data-field>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-gold-soft/45 p-4">
              <input
                type="checkbox"
                name="consent"
                checked={draft.consent}
                onChange={(e) => set('consent', e.target.checked)}
                aria-invalid={errors.consent ? true : undefined}
                aria-describedby={errors.consent ? 'consent-error' : undefined}
                className="mt-0.5 size-5 shrink-0 accent-red"
              />
              <span className="text-[15px] leading-relaxed">Tôi đồng ý để Tiệm bánh Mây gọi điện hoặc nhắn Zalo xác nhận đơn&nbsp;này.</span>
            </label>
            <p className="mt-2 px-1 text-sm leading-relaxed text-pretty text-ink/65">
              Đây là trang mẫu: đơn không được giao, không ai gọi lại. Tên, số điện thoại, địa chỉ chỉ dùng để hiện đơn trong trang quản trị và tự xoá sau
              30&nbsp;ngày. Đừng nhập số điện thoại thật.
            </p>
            <ErrorText id="consent-error" text={errors.consent} />
          </div>
        </Step>

        {banner && (
          <p id="form-banner" role="alert" className="rounded-2xl bg-red/10 px-4 py-3 text-[15px] font-semibold text-red-dark">
            {banner}
          </p>
        )}

        <div ref={footRef} className="flex flex-col gap-4 border-t-2 border-dashed border-gold/60 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-ink" aria-live="polite">
            {total !== null ? (
              <>
                Tạm tính <strong className="font-display text-2xl text-red-dark">{formatVnd(total)}</strong>
                <span className="block text-sm text-ink/70">Thanh toán khi nhận hàng</span>
              </>
            ) : (
              <span className="text-ink/70">Chọn hộp quà để xem tạm tính.</span>
            )}
          </p>
          <button
            type="submit"
            disabled={sending}
            className="inline-flex min-h-13 items-center justify-center rounded-full bg-red px-8 text-[17px] font-bold whitespace-nowrap text-cream shadow-[0_4px_0_var(--may-red-dark)] transition hover:bg-red-dark active:translate-y-px disabled:opacity-70"
          >
            {sendLabel}
          </button>
        </div>
      </form>

      <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Đơn của bạn">
        <div className="overflow-hidden rounded-[32px] border-2 border-gold-bright bg-lacquer text-cream shadow-[0_40px_60px_-40px_rgb(0_0_0/0.7)]">
          <div className={`px-6 pt-8 pb-2 ${chosen?.id === 'hop-an-nhien' || chosen?.id === 'hop-sum-vay' ? 'paper' : 'lacquer-pattern-faint'}`}>
            {chosen ? (
              <GiftBox variant={chosen.id as Variant} open className="mx-auto h-auto w-full max-w-[280px]" />
            ) : (
              <div className="flex items-end justify-center gap-1 py-6 opacity-60">
                {BOXES.map((b) => (
                  <GiftBox key={b.id} variant={b.id as Variant} className="h-auto w-1/3" />
                ))}
              </div>
            )}
          </div>
          <div className="border-t-2 border-gold-bright/50 p-6">
            <p className="text-xs font-bold tracking-[0.18em] text-gold-soft/80 uppercase">Đơn của bạn</p>
            <p className="mt-1 font-display text-2xl font-bold text-gold-soft">{chosen ? chosen.name : 'Bạn chưa chọn hộp'}</p>
            {!chosen && <p className="mt-1 text-sm text-cream/75">Chọn một hộp ở bước 1 để xem tạm tính.</p>}
            <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[15px]">
              <dt className="text-cream/65">Số hộp</dt>
              <dd className="text-right font-semibold">{qtyOk ? qty : '–'}</dd>
              <dt className="text-cream/65">{draft.method === 'delivery' ? 'Giao ngày' : 'Nhận ngày'}</dt>
              <dd className="text-right font-semibold">{draft.pickupDate ? formatViDate(draft.pickupDate) : '–'}</dd>
              <dt className="text-cream/65">Cách nhận</dt>
              <dd className="text-right font-semibold">{draft.method === 'delivery' ? 'Giao tận nơi' : 'Tự đến lấy'}</dd>
            </dl>
            <div className="mt-5 flex items-baseline justify-between border-t border-dashed border-gold-bright/50 pt-4">
              <span className="text-cream/80">Tạm tính</span>
              <span className="font-display text-3xl font-bold text-gold-bright">{total !== null ? formatVnd(total) : '–'}</span>
            </div>
            <p className="mt-4 text-sm text-cream/70">Thanh toán khi nhận hàng, không thu tiền online.</p>
          </div>
        </div>
      </aside>

      {showBar && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-gold-bright bg-lacquer px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-cream shadow-[0_-12px_30px_-12px_rgb(0_0_0/0.5)] lg:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
            <p className="min-w-0 text-sm leading-tight">
              <span className="block truncate text-cream/75">{chosen ? `${qtyOk ? qty : '?'} × ${chosen.name}` : 'Chưa chọn hộp'}</span>
              <span className="font-display text-xl font-bold text-gold-bright">{total !== null ? formatVnd(total) : '–'}</span>
            </p>
            <button
              type="submit"
              form="preorder-form"
              disabled={sending}
              className="inline-flex min-h-12 shrink-0 items-center rounded-full bg-gold-bright px-5 font-bold whitespace-nowrap text-lacquer disabled:opacity-70"
            >
              {sending ? 'Đang gửi…' : 'Gửi đơn'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="grid gap-5" aria-label={`Bước ${n}: ${title}`}>
      <h3 className="flex items-center gap-3 font-display text-[22px] font-bold text-red-dark">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-red font-sans text-base text-cream">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function ShopIcon() {
  return (
    <svg viewBox="0 0 32 32" className="size-8 shrink-0 text-red-dark" aria-hidden="true">
      <path d="M4 12l3-7h18l3 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M4 12c0 2 2 3.5 4 3.5S12 14 12 12c0 2 2 3.5 4 3.5s4-1.5 4-3.5c0 2 2 3.5 4 3.5s4-1.5 4-3.5" fill="#f7e3a3" stroke="currentColor" strokeWidth="2" />
      <path d="M6 16v11h20V16M13 27v-7h6v7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function ScooterIcon() {
  return (
    <svg viewBox="0 0 32 32" className="size-8 shrink-0 text-red-dark" aria-hidden="true">
      <circle cx="8" cy="23" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="25" cy="23" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 23h9l3-9h-4M8 19l3-7h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="3" y="8" width="9" height="8" rx="1.5" fill="#f7e3a3" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

const inputClass =
  'block w-full min-w-0 rounded-2xl border-2 border-ink/12 bg-white px-4 py-3 text-[16px] text-ink shadow-[inset_0_2px_0_rgb(42_26_20/0.04)] placeholder:text-ink/40 focus:border-red aria-[invalid=true]:border-red aria-[invalid=true]:bg-red/5';

interface FieldProps {
  name: keyof FieldErrors;
  label: string;
  hint?: string;
  optional?: boolean;
  error?: string;
  children: (p: {
    id: string;
    name: string;
    className: string;
    'aria-invalid'?: true;
    'aria-describedby'?: string;
  }) => ReactNode;
}

function Field({ name, label, hint, optional, error, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${name}-error`;
  const describedBy = [error ? errorId : null, hint && !error ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div data-field className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block font-semibold text-ink">
        {label} {optional && <span className="font-normal text-ink/60">(không bắt buộc)</span>}
      </label>
      {children({ id, name, className: inputClass, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      <ErrorText id={errorId} text={error} />
      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-sm text-ink/70">
          {hint}
        </p>
      )}
    </div>
  );
}

function ErrorText({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} className="mt-1.5 text-sm font-semibold text-red">
      {text}
    </p>
  );
}

function StepButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-ink/12 bg-white text-xl font-bold text-red-dark transition hover:border-red disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}
