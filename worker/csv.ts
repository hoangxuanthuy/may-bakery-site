import { boxById, METHOD_LABEL, STATUS_LABEL, type Preorder } from '../shared/preorder';

/**
 * Orders as a CSV the owner opens in Excel: UTF-8 with a BOM (or Excel reads Vietnamese as
 * mojibake), CRLF line ends, every cell quoted. A cell a customer wrote that starts with
 * = + - @ (or a tab / carriage return) gets a leading apostrophe, so Excel shows it as text
 * instead of running it as a formula (CSV injection).
 */

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const COLUMNS: [string, (p: Preorder) => unknown][] = [
  ['Mã đơn', (p) => p.code],
  ['Họ tên', (p) => p.name],
  ['Số điện thoại', (p) => p.phone],
  ['Hộp quà', (p) => boxById(p.box)?.name ?? p.box],
  ['Số lượng', (p) => p.quantity],
  ['Ngày nhận', (p) => p.pickupDate],
  ['Cách nhận', (p) => METHOD_LABEL[p.method]],
  ['Địa chỉ', (p) => p.address],
  ['Ghi chú', (p) => p.note],
  ['Trạng thái', (p) => STATUS_LABEL[p.status]],
  ['Đặt lúc', (p) => p.createdAt],
  ['Người cập nhật', (p) => p.updatedBy],
  ['Cập nhật lúc', (p) => p.updatedAt],
];

export function preordersCsv(rows: Preorder[]): string {
  const lines = [COLUMNS.map(([title]) => csvCell(title)).join(',')];
  for (const row of rows) lines.push(COLUMNS.map(([, get]) => csvCell(get(row))).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}
