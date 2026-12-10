import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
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

const ORDER: (keyof Draft)[] = ['name', 'phone', 'box', 'quantity', 'pickupDate', 'method', 'address', 'note', 'consent'];

interface Placed {
  code: string;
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
        className="rounded-2xl border-2 border-jade bg-white p-6 text-center shadow-sm outline-none sm:p-8"
        role="status"
      >
        <p className="text-sm font-semibold tracking-wide text-jade uppercase">Đặt trước thành công</p>
        <p className="mt-3 text-ink">Mã đơn của bạn</p>
        <p className="mt-1 font-mono text-3xl font-bold tracking-wider text-red-dark sm:text-4xl">{placed.code}</p>
        <dl className="mx-auto mt-5 grid max-w-sm grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-left text-[15px]">
          <dt className="text-ink/70">Hộp quà</dt>
          <dd className="font-semibold">
            {placed.quantity} × {placed.boxName}
          </dd>
          <dt className="text-ink/70">Tạm tính</dt>
          <dd className="font-semibold">{formatVnd(placed.total)}</dd>
          <dt className="text-ink/70">{placed.method === 'delivery' ? 'Giao ngày' : 'Nhận ngày'}</dt>
          <dd className="font-semibold">{formatViDate(placed.pickupDate)}</dd>
        </dl>
        <p className="mx-auto mt-5 max-w-sm text-[15px] leading-relaxed text-ink/80">
          Tiệm sẽ gọi xác nhận trong 24 giờ. Bạn chụp lại mã đơn để tra cứu nhé. Thanh toán khi nhận hàng.
        </p>
        <button
          type="button"
          onClick={again}
          className="mt-6 inline-flex min-h-11 items-center rounded-full border-2 border-red px-5 font-semibold text-red hover:bg-red hover:text-cream"
        >
          Đặt thêm một đơn
        </button>
      </div>
    );
  }

  const chosen = boxById(draft.box);
  const qty = Number(draft.quantity);
  const total = chosen && Number.isInteger(qty) && qty >= 1 && qty <= MAX_QUANTITY ? chosen.price * qty : null;

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="grid gap-5" aria-describedby={banner ? 'form-banner' : undefined}>
      <Field name="name" label="Họ tên người đặt" error={errors.name}>
        {(p) => (
          <input {...p} type="text" autoComplete="name" maxLength={80} value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="VD: Nguyễn Thị Lan" />
        )}
      </Field>

      <Field name="phone" label="Số điện thoại" hint="Tiệm gọi số này để xác nhận đơn." error={errors.phone}>
        {(p) => (
          <input {...p} type="tel" inputMode="numeric" autoComplete="tel" value={draft.phone} onChange={(e) => set('phone', e.target.value)} placeholder="VD: 09xx xxx xxx" />
        )}
      </Field>

      <fieldset data-field className="min-w-0" aria-describedby={errors.box ? 'box-error' : undefined}>
        <legend className="mb-2 font-semibold text-ink">Hộp quà</legend>
        <div className="grid gap-2.5">
          {BOXES.map((b) => (
            <label
              key={b.id}
              className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 bg-white px-3 py-3 transition-colors sm:px-4 ${
                draft.box === b.id ? 'border-red shadow-[0_0_0_3px_var(--may-gold-soft)]' : errors.box ? 'border-red/60' : 'border-ink/15 hover:border-red/50'
              }`}
            >
              <input
                type="radio"
                name="box"
                value={b.id}
                checked={draft.box === b.id}
                onChange={() => set('box', b.id)}
                aria-invalid={errors.box ? true : undefined}
                aria-describedby={errors.box ? 'box-error' : undefined}
                className="size-5 shrink-0 accent-red"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold">{b.name}</span>
                  <span className="font-bold text-red-dark">{formatVnd(b.price)}</span>
                </span>
                <span className="block text-sm text-ink/70">{b.contents.join(' · ')}</span>
              </span>
            </label>
          ))}
        </div>
        <ErrorText id="box-error" text={errors.box} />
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Field name="quantity" label="Số hộp" hint={`1 đến ${MAX_QUANTITY} hộp mỗi đơn.`} error={errors.quantity}>
          {(p) => (
            <div className="flex items-stretch gap-2">
              <StepButton label="Bớt một hộp" disabled={qty <= 1} onClick={() => set('quantity', String(Math.max(1, (Number.isFinite(qty) ? qty : 1) - 1)))}>
                −
              </StepButton>
              <input {...p} type="number" inputMode="numeric" min={1} max={MAX_QUANTITY} step={1} value={draft.quantity} onChange={(e) => set('quantity', e.target.value)} className={`${p.className} min-w-16 px-2 text-center`} />
              <StepButton label="Thêm một hộp" disabled={qty >= MAX_QUANTITY} onClick={() => set('quantity', String(Math.min(MAX_QUANTITY, (Number.isFinite(qty) ? qty : 0) + 1)))}>
                +
              </StepButton>
            </div>
          )}
        </Field>
        <Field name="pickupDate" label="Ngày nhận hàng" hint="Từ 20/01 đến 05/02/2027." error={errors.pickupDate}>
          {(p) => <input {...p} type="date" min={PICKUP_FIRST} max={PICKUP_LAST} value={draft.pickupDate} onChange={(e) => set('pickupDate', e.target.value)} />}
        </Field>
      </div>

      <fieldset data-field className="min-w-0">
        <legend className="mb-2 font-semibold text-ink">Cách nhận hàng</legend>
        <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2">
          {(
            [
              ['pickup', 'Tự đến lấy', 'Tại tiệm, Kỳ Đồng'],
              ['delivery', 'Giao tận nơi', 'Trong TP.HCM'],
            ] as const
          ).map(([value, title, sub]) => (
            <label
              key={value}
              className={`flex min-h-14 cursor-pointer items-center gap-2 rounded-xl border-2 bg-white px-3 py-3 sm:gap-3 sm:px-4 ${
                draft.method === value ? 'border-red shadow-[0_0_0_3px_var(--may-gold-soft)]' : 'border-ink/15 hover:border-red/50'
              }`}
            >
              <input type="radio" name="method" value={value} checked={draft.method === value} onChange={() => set('method', value)} className="size-5 shrink-0 accent-red" />
              <span className="min-w-0">
                <span className="block font-semibold whitespace-nowrap">{title}</span>
                <span className="block text-sm text-ink/70">{sub}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {draft.method === 'delivery' && (
        <Field name="address" label="Địa chỉ giao hàng" error={errors.address}>
          {(p) => (
            <textarea {...p} rows={2} autoComplete="street-address" maxLength={300} value={draft.address} onChange={(e) => set('address', e.target.value)} placeholder="Số nhà, đường, phường, quận" />
          )}
        </Field>
      )}

      <Field name="note" label="Ghi chú" optional hint="Lời chúc trên thiệp, giờ tiện nhận…" error={errors.note}>
        {(p) => <textarea {...p} rows={3} maxLength={NOTE_MAX} value={draft.note} onChange={(e) => set('note', e.target.value)} />}
      </Field>

      <div data-field>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="consent"
            checked={draft.consent}
            onChange={(e) => set('consent', e.target.checked)}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? 'consent-error' : undefined}
            className="mt-0.5 size-5 shrink-0 accent-red"
          />
          <span className="text-[15px] leading-relaxed">Tôi đồng ý để Tiệm bánh Mây gọi điện hoặc nhắn Zalo xác nhận đơn này.</span>
        </label>
        <ErrorText id="consent-error" text={errors.consent} />
      </div>

      {banner && (
        <p id="form-banner" role="alert" className="rounded-xl bg-red/10 px-4 py-3 text-[15px] font-semibold text-red-dark">
          {banner}
        </p>
      )}

      <div className="flex flex-col gap-3 border-t border-gold/60 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-ink" aria-live="polite">
          {total !== null ? (
            <>
              Tạm tính <strong className="text-lg text-red-dark">{formatVnd(total)}</strong>
              <span className="block text-sm text-ink/70">Thanh toán khi nhận hàng</span>
            </>
          ) : (
            <span className="text-ink/70">Chọn hộp quà để xem tạm tính.</span>
          )}
        </p>
        <button
          type="submit"
          disabled={sending}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-red px-7 text-[17px] font-bold whitespace-nowrap text-cream shadow-[0_3px_0_var(--may-red-dark)] transition hover:bg-red-dark active:translate-y-px disabled:opacity-70"
        >
          {sending ? 'Đang gửi…' : 'Gửi đơn đặt trước'}
        </button>
      </div>
    </form>
  );
}

const inputClass =
  'block w-full min-w-0 rounded-xl border-2 border-ink/15 bg-white px-4 py-3 text-[16px] text-ink placeholder:text-ink/40 focus:border-red aria-[invalid=true]:border-red aria-[invalid=true]:bg-red/5';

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
      className="inline-flex w-12 shrink-0 items-center justify-center rounded-xl border-2 border-ink/15 bg-white text-xl font-bold text-red-dark hover:border-red disabled:cursor-not-allowed disabled:opacity-60"
    >
      {children}
    </button>
  );
}
