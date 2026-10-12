import { describe, expect, it } from 'vitest';
import { parseBankNotification } from './bank-notification';

// The texts here follow the general shape bank apps use. A rule written for one bank
// needs a real notification of that bank next to it.
const arrived = { app: 'com.example.bank', title: '', date: '2026-10-13', time: '09:30' };
const parse = (text: string, title = '') =>
  parseBankNotification({ ...arrived, title, text });

describe('parseBankNotification', () => {
  it('reads an expense with its own date, time and content, and skips the balance', () => {
    expect(
      parse('TK 1234 -50,000VND luc 12-10-2026 14:05. SD 1,200,000VND. ND: CAFE'),
    ).toEqual({
      type: 'EXPENSE',
      amount: 50000,
      date: '2026-10-12',
      time: '14:05',
      note: 'CAFE',
    });
  });

  // A real MB Bank notification, as a phone kept it (the phone number in the content is changed).
  it('reads MB Bank: fields between bars, a two-digit year', () => {
    expect(
      parse(
        'TK 09xxx509|GD: -100,000VND 12/10/26 21:42 |SD: 6,355,173VND|ND: AP-CASHIN-0900000000-O4CI188dflyyh-bank2wallet',
      ),
    ).toEqual({
      type: 'EXPENSE',
      amount: 100000,
      date: '2026-10-12',
      time: '21:42',
      note: 'AP-CASHIN-0900000000-O4CI188dflyyh-bank2wallet',
    });
  });

  it('reads an income grouped with dots', () => {
    expect(parse('TK 9876 +1.500.000 VND. Noi dung: LUONG T10')).toMatchObject({
      type: 'INCOME',
      amount: 1500000,
      note: 'LUONG T10',
    });
  });

  it('finds the amount in a title that says "biến động số dư"', () => {
    expect(parse('TK 1234', 'Biến động số dư: +200,000đ')).toMatchObject({
      type: 'INCOME',
      amount: 200000,
    });
  });

  it('leaves the type empty when the amount has no sign', () => {
    expect(parse('Giao dich 75,000 VND tai SHOP A')).toMatchObject({
      type: null,
      amount: 75000,
    });
  });

  it('keeps the arrival time and the text when there is no amount', () => {
    expect(parse('Bạn có 1 thông báo mới')).toEqual({
      type: null,
      amount: null,
      date: '2026-10-13',
      time: '09:30',
      note: 'Bạn có 1 thông báo mới',
    });
  });

  it('does not take a balance for the amount', () => {
    expect(parse('SD: 1,200,000VND')).toMatchObject({ type: null, amount: null });
    expect(parse('Số dư cuối: 3.400.000 VND')).toMatchObject({ amount: null });
  });

  it('keeps a signed amount that follows the words "số dư"', () => {
    expect(
      parse('Số dư tài khoản -50.000đ. Số dư hiện tại 1.200.000đ'),
    ).toMatchObject({ type: 'EXPENSE', amount: 50000 });
  });

  it('reads nothing from the content the payer typed', () => {
    expect(
      parse('TK 1234 GD: -200,000VND. ND: tien nha 01/09/2026 luc 08:00 +5,000,000d'),
    ).toEqual({
      type: 'EXPENSE',
      amount: 200000,
      date: '2026-10-13',
      time: '09:30',
      note: 'tien nha 01/09/2026 luc 08:00 +5,000,000d',
    });
  });

  it('falls back to the arrival date when the text names a day that does not exist', () => {
    expect(parse('-10,000VND luc 31-02-2026 08:00')).toMatchObject({
      amount: 10000,
      date: '2026-10-13',
      time: '08:00',
    });
  });

  it('never rounds: an amount with a fraction is left empty', () => {
    expect(parse('-50,000.50 VND')).toMatchObject({ amount: null });
    expect(parse('-50,000.00 VND')).toMatchObject({ amount: 50000 });
  });

  it('leaves an amount over the limit empty', () => {
    expect(parse('+1,000,000,000,000 VND')).toMatchObject({ amount: null });
  });

  it('cuts the note at 255 characters', () => {
    const note = parse(`-1,000VND ND: ${'a'.repeat(300)}`).note;
    expect(note).toHaveLength(255);
  });
});
