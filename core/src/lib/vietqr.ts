import { MAX_AMOUNT } from './constants';

// Reads a VietQR code: the EMVCo payment code banks in Vietnam print for a
// transfer through NAPAS. Nothing is repaired: a code that breaks a rule is not
// a transfer this app can make.

export interface VietQr {
  bin: string;
  /** The bank's short name, or its BIN when the bank is not in the table */
  bankName: string;
  /** VietQR's code for the bank, lowercase, as its app links want it; null for an unknown bank */
  bankCode: string | null;
  accountNumber: string;
  amount: number | null;
  /** The recipient's name, when the code carries one */
  name: string | null;
  /** The transfer content, when the code carries one */
  note: string | null;
}

/** NAPAS's id in a merchant account field: the code is a bank transfer */
const NAPAS_GUID = 'A000000727';

// [BIN, short name, VietQR code], from https://api.vietqr.io/v2/banks.
const BANKS: [string, string, string][] = [
  ['970415', 'VietinBank', 'ICB'],
  ['970436', 'Vietcombank', 'VCB'],
  ['970418', 'BIDV', 'BIDV'],
  ['970405', 'Agribank', 'VBA'],
  ['970448', 'OCB', 'OCB'],
  ['970422', 'MBBank', 'MB'],
  ['970407', 'Techcombank', 'TCB'],
  ['970416', 'ACB', 'ACB'],
  ['970432', 'VPBank', 'VPB'],
  ['970423', 'TPBank', 'TPB'],
  ['970403', 'Sacombank', 'STB'],
  ['970437', 'HDBank', 'HDB'],
  ['970454', 'VietCapitalBank', 'VCCB'],
  ['970429', 'SCB', 'SCB'],
  ['970441', 'VIB', 'VIB'],
  ['970443', 'SHB', 'SHB'],
  ['970431', 'Eximbank', 'EIB'],
  ['970426', 'MSB', 'MSB'],
  ['546034', 'CAKE', 'CAKE'],
  ['546035', 'Ubank', 'Ubank'],
  ['971005', 'ViettelMoney', 'VTLMONEY'],
  ['963388', 'Timo', 'TIMO'],
  ['971011', 'VNPTMoney', 'VNPTMONEY'],
  ['970400', 'SaigonBank', 'SGICB'],
  ['970409', 'BacABank', 'BAB'],
  ['971025', 'MoMo', 'momo'],
  ['970412', 'PVcomBank', 'PVCB'],
  ['970414', 'MBV', 'MBV'],
  ['970419', 'NCB', 'NCB'],
  ['970424', 'ShinhanBank', 'SHBVN'],
  ['970425', 'ABBANK', 'ABB'],
  ['970427', 'VietABank', 'VAB'],
  ['970428', 'NamABank', 'NAB'],
  ['970430', 'PGBank', 'PGB'],
  ['970433', 'VietBank', 'VIETBANK'],
  ['970438', 'BaoVietBank', 'BVB'],
  ['970440', 'SeABank', 'SEAB'],
  ['970446', 'COOPBANK', 'COOPBANK'],
  ['970449', 'LPBank', 'LPB'],
  ['970452', 'KienLongBank', 'KLB'],
  ['668888', 'KBank', 'KBank'],
  ['963326', 'TNEX', 'TNEX'],
  ['970444', 'CBBank', 'CBB'],
  ['970421', 'VRB', 'VRB'],
  ['970439', 'PublicBank', 'PBVN'],
  ['970410', 'StandardChartered', 'SCVN'],
  ['422589', 'CIMB', 'CIMB'],
  ['970458', 'UnitedOverseas', 'UOB'],
  ['970406', 'Vikki', 'Vikki'],
  ['970434', 'IndovinaBank', 'IVB'],
  ['970408', 'GPBank', 'GPB'],
  ['970457', 'Woori', 'WVN'],
  ['458761', 'HSBC', 'HSBC'],
  ['970442', 'HongLeong', 'HLBVN'],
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
    bankCode: bank?.[2].toLowerCase() ?? null,
    accountNumber,
    amount,
    name: fields.get('59')?.trim() || null,
    note: fieldsOf(fields.get('62') ?? '')?.get('08')?.trim() || null,
  };
}
