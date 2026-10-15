import { MAX_AMOUNT } from './constants';

// Reads a VietQR code: the EMVCo payment code banks in Vietnam print for a
// transfer through NAPAS. Nothing is repaired: a code that breaks a rule is not
// a transfer this app can make.

export interface VietQr {
  bin: string;
  /** The bank's short name, or its BIN when the bank is not in the table */
  bankName: string;
  accountNumber: string;
  amount: number | null;
  /** The recipient's name, when the code carries one */
  name: string | null;
  /** The transfer content, when the code carries one */
  note: string | null;
}

/** NAPAS's id in a merchant account field: the code is a bank transfer */
const NAPAS_GUID = 'A000000727';

// [BIN, short name], from https://api.vietqr.io/v2/banks.
const BANKS: [string, string][] = [
  ['970415', 'VietinBank'],
  ['970436', 'Vietcombank'],
  ['970418', 'BIDV'],
  ['970405', 'Agribank'],
  ['970448', 'OCB'],
  ['970422', 'MBBank'],
  ['970407', 'Techcombank'],
  ['970416', 'ACB'],
  ['970432', 'VPBank'],
  ['970423', 'TPBank'],
  ['970403', 'Sacombank'],
  ['970437', 'HDBank'],
  ['970454', 'VietCapitalBank'],
  ['970429', 'SCB'],
  ['970441', 'VIB'],
  ['970443', 'SHB'],
  ['970431', 'Eximbank'],
  ['970426', 'MSB'],
  ['546034', 'CAKE'],
  ['546035', 'Ubank'],
  ['971005', 'ViettelMoney'],
  ['963388', 'Timo'],
  ['971011', 'VNPTMoney'],
  ['970400', 'SaigonBank'],
  ['970409', 'BacABank'],
  ['971025', 'MoMo'],
  ['970412', 'PVcomBank'],
  ['970414', 'MBV'],
  ['970419', 'NCB'],
  ['970424', 'ShinhanBank'],
  ['970425', 'ABBANK'],
  ['970427', 'VietABank'],
  ['970428', 'NamABank'],
  ['970430', 'PGBank'],
  ['970433', 'VietBank'],
  ['970438', 'BaoVietBank'],
  ['970440', 'SeABank'],
  ['970446', 'COOPBANK'],
  ['970449', 'LPBank'],
  ['970452', 'KienLongBank'],
  ['668888', 'KBank'],
  ['963326', 'TNEX'],
  ['970444', 'CBBank'],
  ['970421', 'VRB'],
  ['970439', 'PublicBank'],
  ['970410', 'StandardChartered'],
  ['422589', 'CIMB'],
  ['970458', 'UnitedOverseas'],
  ['970406', 'Vikki'],
  ['970434', 'IndovinaBank'],
  ['970408', 'GPBank'],
  ['970457', 'Woori'],
  ['458761', 'HSBC'],
  ['970442', 'HongLeong'],
];

/** The fields of a TLV string (two-digit id, two-digit length, value), or null when it is not one */
function fieldsOf(text: string): Map<string, string> | null {
  const fields = new Map<string, string>();
  let at = 0;
  while (at < text.length) {
    const id = text.slice(at, at + 2);
    const length = text.slice(at + 2, at + 4);
    if (!/^\d\d$/.test(id) || !/^\d\d$/.test(length)) return null;
    const end = at + 4 + Number(length);
    if (end > text.length) return null;
    fields.set(id, text.slice(at + 4, end));
    at = end;
  }
  return fields;
}

/** CRC-16/CCITT-FALSE, as four uppercase hex digits */
function crc(text: string): string {
  let value = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    value ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      value = value & 0x8000 ? (value << 1) ^ 0x1021 : value << 1;
    }
    value &= 0xffff;
  }
  return value.toString(16).toUpperCase().padStart(4, '0');
}

/** What a VietQR transfer code says, or null when the text is not one. */
export function readVietQr(code: string): VietQr | null {
  // The checksum is the last field and covers everything before its value.
  if (code.length < 8 || code.slice(-8, -4) !== '6304') return null;
  if (crc(code.slice(0, -4)) !== code.slice(-4).toUpperCase()) return null;
  const fields = fieldsOf(code);
  const account = fieldsOf(fields?.get('38') ?? '');
  const beneficiary = fieldsOf(account?.get('01') ?? '');
  if (!fields || account?.get('00') !== NAPAS_GUID || !beneficiary) return null;

  const bin = beneficiary.get('00') ?? '';
  const accountNumber = beneficiary.get('01') ?? '';
  // Both end up in a bank app's link, so they may hold nothing but what a bank uses.
  if (!/^\d{6}$/.test(bin) || !/^[A-Za-z0-9]{1,19}$/.test(accountNumber)) {
    return null;
  }

  const rawAmount = fields.get('54');
  let amount: number | null = null;
  if (rawAmount !== undefined) {
    if (!/^\d+$/.test(rawAmount)) return null;
    amount = Number(rawAmount);
    if (amount < 1 || amount > MAX_AMOUNT) return null;
  }

  const bank = BANKS.find(([known]) => known === bin);
  return {
    bin,
    bankName: bank?.[1] ?? bin,
    accountNumber,
    amount,
    name: fields.get('59')?.trim() || null,
    note: fieldsOf(fields.get('62') ?? '')?.get('08')?.trim() || null,
  };
}

// ponytail: EMVCo allows 25 characters of transfer content, and bank apps reliably read only
// unaccented letters and digits; a longer or accented note is cut down rather than refused.
const MAX_CONTENT = 25;

const plainContent = (note: string) =>
  note
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
    .slice(0, MAX_CONTENT)
    .trim();

const field = (id: string, value: string) =>
  `${id}${String(value.length).padStart(2, '0')}${value}`;

/**
 * The same transfer as `code`, for `amount`, so a bank app that scans it fills in everything.
 * The code's own content is kept (it can be a shop's order reference); a code without one gets
 * `note`. Null when `code` is not a VietQR transfer.
 */
export function withTransfer(
  code: string,
  amount: number,
  note: string | null,
): string | null {
  if (!readVietQr(code)) return null;
  const fields = fieldsOf(code) as Map<string, string>;
  fields.delete('63');
  // 12: a code for one payment, which carries its amount.
  fields.set('01', '12');
  fields.set('54', String(amount));
  const extra = fieldsOf(fields.get('62') ?? '') as Map<string, string>;
  const content = note ? plainContent(note) : '';
  if (!extra.get('08') && content) {
    extra.set('08', content);
    fields.set(
      '62',
      [...extra].map(([id, value]) => field(id, value)).join(''),
    );
  }
  const body =
    [...fields]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, value]) => field(id, value))
      .join('') + '6304';
  return body + crc(body);
}
