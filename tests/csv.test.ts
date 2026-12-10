import './_resolve-ts.ts';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { Preorder } from '../shared/preorder.ts';

const { csvCell, preordersCsv } = await import('../worker/csv.ts');

const order = (patch: Partial<Preorder> = {}): Preorder => ({
  id: 1,
  code: 'MAY-ABC123',
  name: 'Trần Văn Đức',
  phone: '0901234567',
  box: 'hop-phu-quy',
  quantity: 3,
  unitPrice: 890_000,
  pickupDate: '2027-01-28',
  method: 'delivery',
  address: '12 Lý Thái Tổ, Hoàn Kiếm, Hà Nội',
  note: 'Thiệp ghi: "Chúc mừng năm mới"',
  status: 'confirmed',
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedBy: 'quanly@example.com',
  updatedAt: '2026-12-10T09:00:00.000Z',
  ...patch,
});

/** Splits one CRLF line into raw quoted cells (cells never hold "," outside quotes here). */
function cells(line: string): string[] {
  return line.match(/"(?:[^"]|"")*"/g) ?? [];
}

describe('csvCell', () => {
  test('quotes a plain value', () => assert.equal(csvCell('abc'), '"abc"'));
  test('doubles quotes inside a value', () => assert.equal(csvCell('say "hi"'), '"say ""hi"""'));
  test('writes null and undefined as an empty quoted cell', () => {
    assert.equal(csvCell(null), '""');
    assert.equal(csvCell(undefined), '""');
  });
  test('writes numbers as text', () => assert.equal(csvCell(42), '"42"'));
  test('keeps commas and newlines inside the quotes', () => assert.equal(csvCell('a,b\nc'), '"a,b\nc"'));

  for (const prefix of ['=', '+', '-', '@', '\t', '\r']) {
    test(`prefixes an apostrophe to a cell starting with ${JSON.stringify(prefix)}`, () => {
      assert.equal(csvCell(`${prefix}1+1`), `"'${prefix}1+1"`);
    });
  }

  test('leaves a formula character that is not first alone', () => assert.equal(csvCell('a=1'), '"a=1"'));
  test('escapes =HYPERLINK(...) but keeps its text', () => {
    assert.equal(csvCell('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`);
  });
  test('keeps Vietnamese text intact', () => assert.equal(csvCell('Hộp Phú Quý – mứt gừng'), '"Hộp Phú Quý – mứt gừng"'));
});

describe('preordersCsv', () => {
  test('starts with a UTF-8 BOM', () => {
    const csv = preordersCsv([]);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.equal(new TextEncoder().encode(csv).subarray(0, 3).join(','), '239,187,191');
  });

  test('ends every line with CRLF and has no bare LF', () => {
    const csv = preordersCsv([order(), order({ id: 2, code: 'MAY-XYZ789' })]);
    assert.ok(csv.endsWith('\r\n'));
    assert.equal(csv.replace(/\r\n/g, '').includes('\n'), false);
    assert.equal(csv.slice(1).split('\r\n').length, 4); // header + 2 rows + trailing empty
  });

  test('writes only the header for no rows', () => {
    const lines = preordersCsv([]).slice(1).split('\r\n');
    assert.equal(lines.length, 2);
    assert.equal(cells(lines[0]).length, 15);
    assert.match(lines[0], /^"Mã đơn","Họ tên","Số điện thoại"/);
  });

  test('quotes every cell, empty ones too', () => {
    const csv = preordersCsv([order({ address: null, note: null, updatedBy: null, updatedAt: null })]);
    for (const line of csv.slice(1).split('\r\n').filter(Boolean)) {
      const quoted = cells(line);
      assert.equal(quoted.length, 15);
      assert.equal(quoted.join(','), line, 'every cell is quoted and nothing is left outside quotes');
    }
  });

  test('labels the box, method and status in Vietnamese and keeps names intact', () => {
    const row = preordersCsv([order()]).slice(1).split('\r\n')[1];
    const c = cells(row);
    assert.equal(c[1], '"Trần Văn Đức"');
    assert.equal(c[3], '"Hộp Phú Quý"');
    assert.equal(c[8], '"Giao tận nơi"');
    assert.equal(c[9], '"12 Lý Thái Tổ, Hoàn Kiếm, Hà Nội"');
    assert.equal(c[10], '"Thiệp ghi: ""Chúc mừng năm mới"""');
    assert.equal(c[11], '"Đã xác nhận"');
  });

  test('adds unit price and total, and writes dates in Vietnam time', () => {
    const c = cells(preordersCsv([order()]).slice(1).split('\r\n')[1]);
    assert.equal(c[5], '"890000"');
    assert.equal(c[6], '"2670000"');
    assert.equal(c[7], '"28/01/2027"');
    assert.equal(c[12], '"10/12/2026 15:00"'); // 08:00Z is 15:00 in Asia/Ho_Chi_Minh
    assert.equal(c[14], '"10/12/2026 16:00"');
  });

  test('escapes a formula note but keeps it in the file', () => {
    const row = preordersCsv([order({ note: '=HYPERLINK("http://x","y")' })]).slice(1).split('\r\n')[1];
    assert.equal(cells(row)[10], `"'=HYPERLINK(""http://x"",""y"")"`);
  });

  test('escapes formula starts in the name and address too', () => {
    const row = preordersCsv([order({ name: '@SUM(A1)', address: '+84 Lê Lợi' })]).slice(1).split('\r\n')[1];
    assert.equal(cells(row)[1], `"'@SUM(A1)"`);
    assert.equal(cells(row)[9], `"'+84 Lê Lợi"`);
  });
});
