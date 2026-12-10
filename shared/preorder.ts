import { z } from 'zod';

// No runtime code generation: the site's CSP has no 'unsafe-eval', and zod would otherwise probe for it.
z.config({ jitless: true });

/**
 * The pre-order contract, shared by the form (src/public) and the Worker (worker/index.ts):
 * one schema, so the page and the API can never disagree on what a valid order is.
 */

export const BOXES = [
  {
    id: 'hop-an-nhien',
    name: 'Hộp An Nhiên',
    price: 350_000,
    contents: ['6 bánh quy bơ', '1 hũ mứt gừng'],
    blurb: 'Nhỏ gọn, đủ ấm áp để biếu thầy cô, đồng nghiệp hay hàng xóm.',
  },
  {
    id: 'hop-sum-vay',
    name: 'Hộp Sum Vầy',
    price: 590_000,
    contents: ['12 bánh quy bơ', '2 hũ mứt', '1 trà ô long'],
    blurb: 'Vừa cho một nhà quây quần bên ấm trà chiều mùng Một.',
  },
  {
    id: 'hop-phu-quy',
    name: 'Hộp Phú Quý',
    price: 890_000,
    contents: ['16 bánh quy bơ', '3 hũ mứt', '1 trà ô long', 'Thiệp viết tay', 'Hộp gỗ giữ lại được'],
    blurb: 'Hộp gỗ giữ lại được, thiệp viết tay theo lời bạn dặn.',
  },
] as const;

export type BoxId = (typeof BOXES)[number]['id'];
export const BOX_IDS = BOXES.map((b) => b.id) as [BoxId, ...BoxId[]];

export const PICKUP_FIRST = '2027-01-20';
export const PICKUP_LAST = '2027-02-05';
export const MAX_QUANTITY = 50;
export const NOTE_MAX = 500;

export const METHODS = ['pickup', 'delivery'] as const;
export type Method = (typeof METHODS)[number];

export const STATUSES = ['new', 'confirmed', 'done', 'cancelled'] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  new: 'Mới',
  confirmed: 'Đã xác nhận',
  done: 'Hoàn tất',
  cancelled: 'Đã huỷ',
};

export const METHOD_LABEL: Record<Method, string> = {
  pickup: 'Tự đến lấy',
  delivery: 'Giao tận nơi',
};

export const boxById = (id: string) => BOXES.find((b) => b.id === id);

/** A real calendar day written YYYY-MM-DD (rejects 2027-02-30). */
function isCalendarDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const text = (field: string) => z.string({ error: `Vui lòng nhập ${field}.` });

/**
 * Drops control and invisible formatting characters (e.g. U+202E right-to-left override)
 * that could make an order read differently in the admin list. Line breaks stay in notes.
 */
const visible = (keepNewlines: boolean) => (s: string) =>
  s.replace(keepNewlines ? /[^\P{Cc}\n]|\p{Cf}/gu : /\p{Cc}|\p{Cf}/gu, '');

export const preorderSchema = z
  .object({
    name: text('họ tên')
      .overwrite(visible(false))
      .trim()
      .min(1, 'Vui lòng nhập họ tên.')
      .min(2, 'Họ tên cần ít nhất 2 ký tự.')
      .max(80, 'Họ tên tối đa 80 ký tự.'),
    phone: text('số điện thoại')
      .trim()
      .min(1, 'Vui lòng nhập số điện thoại.')
      .regex(/^0\d{9}$/, 'Số di động gồm 10 chữ số, bắt đầu bằng 0 (VD 0901234567).'),
    box: z.enum(BOX_IDS, { error: 'Vui lòng chọn một hộp quà.' }),
    quantity: z
      .number({ error: 'Vui lòng nhập số hộp.' })
      .int('Số hộp phải là số nguyên.')
      .min(1, 'Đặt ít nhất 1 hộp.')
      .max(MAX_QUANTITY, `Mỗi đơn tối đa ${MAX_QUANTITY} hộp, cần nhiều hơn xin gọi tiệm.`),
    pickupDate: text('ngày nhận')
      .min(1, 'Vui lòng chọn ngày nhận.')
      .refine(isCalendarDay, 'Ngày nhận chưa đúng định dạng.')
      .refine((d) => d >= PICKUP_FIRST && d <= PICKUP_LAST, 'Tiệm giao và nhận hàng từ 20/01 đến 05/02/2027.'),
    method: z.enum(METHODS, { error: 'Vui lòng chọn cách nhận hàng.' }),
    address: z.string({ error: 'Địa chỉ không hợp lệ.' }).overwrite(visible(false)).trim().max(300, 'Địa chỉ tối đa 300 ký tự.').optional(),
    note: z.string({ error: 'Ghi chú không hợp lệ.' }).overwrite(visible(true)).trim().max(NOTE_MAX, `Ghi chú tối đa ${NOTE_MAX} ký tự.`).optional(),
    consent: z.literal(true, { error: 'Vui lòng đồng ý để tiệm gọi xác nhận đơn.' }),
  })
  .superRefine((v, ctx) => {
    if (v.method === 'delivery' && (v.address ?? '').length < 5) {
      ctx.addIssue({ code: 'custom', path: ['address'], message: 'Giao tận nơi cần địa chỉ (ít nhất 5 ký tự).' });
    }
  })
  .transform((v) => ({
    ...v,
    // Pickup orders keep no address; an empty note is no note.
    address: v.method === 'delivery' ? v.address! : null,
    note: v.note ? v.note : null,
  }));

export type PreorderInput = z.input<typeof preorderSchema>;
export type PreorderData = z.output<typeof preorderSchema>;

export type FieldErrors = Partial<Record<keyof PreorderInput, string>>;

/** First message per field, keyed by the API field name. */
export function fieldErrorsFrom(error: z.ZodError): FieldErrors {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    out[key] ??= issue.message;
  }
  return out as FieldErrors;
}

export const statusSchema = z.object({
  status: z.enum(STATUSES, { error: 'Trạng thái phải là new, confirmed, done hoặc cancelled.' }),
  /** The status the editor saw. If the order has moved on since, the change is refused (409). */
  from: z.enum(STATUSES, { error: 'Trạng thái cũ không hợp lệ.' }).optional(),
});

export interface Preorder {
  id: number;
  code: string;
  name: string;
  phone: string;
  box: BoxId;
  quantity: number;
  /** Price per box when the order was placed, in VND. */
  unitPrice: number;
  pickupDate: string;
  method: Method;
  address: string | null;
  note: string | null;
  status: Status;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string | null;
}

export const formatVnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** `2027-01-25` -> `25/01/2027` */
export const formatViDate = (ymd: string) => ymd.split('-').reverse().join('/');

/** Heading for each way the admin gate can refuse; shared by the Worker's HTML page and the admin app. */
export const DENIED_TITLE: Record<401 | 403 | 503, string> = {
  401: 'Cần đăng nhập',
  403: 'Tài khoản không có quyền',
  503: 'Chưa cấu hình đăng nhập',
};
export const deniedTitle = (status: number) => DENIED_TITLE[status as 401 | 403 | 503] ?? DENIED_TITLE[401];
