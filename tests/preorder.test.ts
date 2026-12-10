import './_resolve-ts.ts';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const { preorderSchema, fieldErrorsFrom, NOTE_MAX } = await import('../shared/preorder.ts');

const valid = {
  name: 'Nguyễn Thị Mây',
  phone: '0901234567',
  box: 'hop-sum-vay',
  quantity: 2,
  pickupDate: '2027-01-25',
  method: 'pickup',
  consent: true,
};

/** Parses `valid` with `patch` applied; `undefined` values delete the key. */
function parse(patch: Record<string, unknown> = {}) {
  const input: Record<string, unknown> = { ...valid, ...patch };
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete input[k];
  return preorderSchema.safeParse(input);
}

function errorsOf(patch: Record<string, unknown>) {
  const r = parse(patch);
  assert.equal(r.success, false, `expected ${JSON.stringify(patch)} to be rejected`);
  return fieldErrorsFrom(r.error!);
}

function rejects(patch: Record<string, unknown>, field: string, message?: RegExp) {
  const errors = errorsOf(patch) as Record<string, string>;
  assert.ok(errors[field], `expected an error on ${field}, got ${JSON.stringify(errors)}`);
  if (message) assert.match(errors[field], message);
}

describe('preorderSchema', () => {
  test('accepts a valid pickup order', () => {
    const r = parse();
    assert.equal(r.success, true);
    assert.equal(r.data!.name, 'Nguyễn Thị Mây');
    assert.equal(r.data!.quantity, 2);
  });

  test('accepts a valid delivery order with an address', () => {
    const r = parse({ method: 'delivery', address: '12 Lý Thái Tổ, Hoàn Kiếm' });
    assert.equal(r.success, true);
    assert.equal(r.data!.address, '12 Lý Thái Tổ, Hoàn Kiếm');
  });

  test('trims name and phone', () => {
    const r = parse({ name: '  Mây  ', phone: ' 0901234567 ' });
    assert.equal(r.success, true);
    assert.equal(r.data!.name, 'Mây');
    assert.equal(r.data!.phone, '0901234567');
  });

  test('drops unknown keys', () => {
    const r = parse({ status: 'done', id: 7 });
    assert.equal(r.success, true);
    assert.equal('status' in r.data!, false);
    assert.equal('id' in r.data!, false);
  });

  describe('name', () => {
    test('rejects a name shorter than 2 characters', () => rejects({ name: 'A' }, 'name', /ít nhất 2/));
    test('drops control and bidi characters from the name', () => {
      const r = parse({ name: 'Lan\u202E\u0007 Anh' });
      assert.equal(r.success, true);
      assert.equal(r.success && r.data.name, 'Lan Anh');
    });
    test('keeps line breaks in a note but drops other control characters', () => {
      const r = parse({ note: 'Dòng 1\nDòng 2\u200B\u0000' });
      assert.equal(r.success && r.data.note, 'Dòng 1\nDòng 2');
    });
    test('asks for a name when it is only spaces', () => rejects({ name: '   ' }, 'name', /Vui lòng nhập họ tên/));
    test('asks for a phone number when it is empty', () => rejects({ phone: '' }, 'phone', /Vui lòng nhập số điện thoại/));
    test('asks for a pickup date when it is empty', () => rejects({ pickupDate: '' }, 'pickupDate', /Vui lòng chọn ngày nhận/));
    test('accepts a name of exactly 80 characters', () => assert.equal(parse({ name: 'a'.repeat(80) }).success, true));
    test('rejects a name longer than 80 characters', () => rejects({ name: 'a'.repeat(81) }, 'name', /tối đa 80/));
    test('rejects a missing name', () => rejects({ name: undefined }, 'name', /họ tên/));
  });

  describe('phone', () => {
    test('accepts 0901234567', () => assert.equal(parse({ phone: '0901234567' }).success, true));
    test('rejects a short number like 12345', () => rejects({ phone: '12345' }, 'phone', /10 chữ số/));
    test('rejects the international form +84901234567', () => rejects({ phone: '+84901234567' }, 'phone'));
    test('rejects 10 digits not starting with 0', () => rejects({ phone: '1901234567' }, 'phone'));
    test('rejects 11 digits', () => rejects({ phone: '09012345678' }, 'phone'));
    test('rejects a number with spaces inside', () => rejects({ phone: '090 123 4567' }, 'phone'));
    test('rejects a number sent as a JSON number', () => rejects({ phone: 901234567 }, 'phone'));
  });

  describe('box', () => {
    test('accepts every listed box', () => {
      for (const box of ['hop-an-nhien', 'hop-sum-vay', 'hop-phu-quy']) assert.equal(parse({ box }).success, true, box);
    });
    test('rejects an unknown box', () => rejects({ box: 'hop-vang' }, 'box', /chọn một hộp/));
  });

  describe('quantity', () => {
    test('accepts 1 and 50', () => {
      assert.equal(parse({ quantity: 1 }).success, true);
      assert.equal(parse({ quantity: 50 }).success, true);
    });
    test('rejects 0', () => rejects({ quantity: 0 }, 'quantity', /ít nhất 1/));
    test('rejects 51', () => rejects({ quantity: 51 }, 'quantity', /tối đa 50/));
    test('rejects 1.5', () => rejects({ quantity: 1.5 }, 'quantity', /số nguyên/));
    test('rejects the string "2"', () => rejects({ quantity: '2' }, 'quantity', /số hộp/));
    test('rejects NaN and Infinity', () => {
      rejects({ quantity: Number.NaN }, 'quantity');
      rejects({ quantity: Number.POSITIVE_INFINITY }, 'quantity');
    });
  });

  describe('pickupDate', () => {
    test('accepts the first and last day of the window', () => {
      assert.equal(parse({ pickupDate: '2027-01-20' }).success, true);
      assert.equal(parse({ pickupDate: '2027-02-05' }).success, true);
    });
    test('rejects the day before the window (2027-01-19)', () =>
      rejects({ pickupDate: '2027-01-19' }, 'pickupDate', /20\/01 đến 05\/02/));
    test('rejects the day after the window (2027-02-06)', () =>
      rejects({ pickupDate: '2027-02-06' }, 'pickupDate', /20\/01 đến 05\/02/));
    test('rejects an impossible calendar day (2027-02-30) as a format error', () =>
      rejects({ pickupDate: '2027-02-30' }, 'pickupDate', /định dạng/));
    test('rejects other formats (25/01/2027, 2027-1-25, ISO datetime)', () => {
      rejects({ pickupDate: '25/01/2027' }, 'pickupDate', /định dạng/);
      rejects({ pickupDate: '2027-1-25' }, 'pickupDate', /định dạng/);
      rejects({ pickupDate: '2027-01-25T00:00:00Z' }, 'pickupDate', /định dạng/);
    });
  });

  describe('method and address', () => {
    test('rejects an unknown method', () => rejects({ method: 'ship' }, 'method', /cách nhận/));
    test('rejects delivery without an address', () =>
      rejects({ method: 'delivery' }, 'address', /Giao tận nơi cần địa chỉ/));
    test('rejects delivery with a blank address', () =>
      rejects({ method: 'delivery', address: '    ' }, 'address', /Giao tận nơi cần địa chỉ/));
    test('rejects delivery with an address under 5 characters', () =>
      rejects({ method: 'delivery', address: 'Q1' }, 'address'));
    test('rejects an address over 300 characters', () =>
      rejects({ method: 'delivery', address: 'a'.repeat(301) }, 'address', /300/));
  });

  describe('consent', () => {
    test('rejects consent false', () => rejects({ consent: false }, 'consent', /đồng ý/));
    test('rejects consent missing', () => rejects({ consent: undefined }, 'consent', /đồng ý/));
    test('rejects consent "true" as a string', () => rejects({ consent: 'true' }, 'consent'));
  });

  describe('note', () => {
    test(`accepts a note of exactly ${NOTE_MAX} characters`, () =>
      assert.equal(parse({ note: 'n'.repeat(NOTE_MAX) }).success, true));
    test(`rejects a note longer than ${NOTE_MAX} characters`, () =>
      rejects({ note: 'n'.repeat(NOTE_MAX + 1) }, 'note', /500/));
  });

  describe('transform', () => {
    test('sets address to null for pickup even when one was sent', () => {
      const r = parse({ method: 'pickup', address: '12 Lý Thái Tổ' });
      assert.equal(r.success, true);
      assert.equal(r.data!.address, null);
    });
    test('turns an empty note into null', () => {
      assert.equal(parse({ note: '' }).data!.note, null);
    });
    test('turns a whitespace-only note into null', () => {
      assert.equal(parse({ note: '   ' }).data!.note, null);
    });
    test('turns a missing note into null', () => {
      assert.equal(parse({ note: undefined }).data!.note, null);
    });
    test('keeps a real note, trimmed', () => {
      assert.equal(parse({ note: '  Thiệp: Chúc mừng năm mới  ' }).data!.note, 'Thiệp: Chúc mừng năm mới');
    });
  });
});

describe('fieldErrorsFrom', () => {
  test('keeps only the first message per field', () => {
    // 2027-02-30 fails both the calendar check and the window check.
    const r = parse({ pickupDate: '2027-02-30' });
    assert.equal(r.success, false);
    const onDate = r.error!.issues.filter((i) => i.path[0] === 'pickupDate');
    assert.ok(onDate.length >= 2, 'expected two issues on pickupDate');
    assert.equal(fieldErrorsFrom(r.error!).pickupDate, onDate[0].message);
  });

  test('reports one key per failing field', () => {
    const errors = errorsOf({ name: 'A', phone: '12345', quantity: 0, consent: false });
    assert.deepEqual(Object.keys(errors).sort(), ['consent', 'name', 'phone', 'quantity']);
  });

  test('reports the missing delivery address together with other field errors', () => {
    const errors = errorsOf({ name: 'A', method: 'delivery' });
    assert.deepEqual(Object.keys(errors).sort(), ['address', 'name']);
  });

  test('puts a non-object body under "form"', () => {
    const r = preorderSchema.safeParse('not an object');
    assert.equal(r.success, false);
    assert.ok(fieldErrorsFrom(r.error!).hasOwnProperty('form'));
  });
});
