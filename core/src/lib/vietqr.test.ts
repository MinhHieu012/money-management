import { describe, expect, it } from 'vitest';
import { readVietQr } from './vietqr';

// The codes below were built outside this code, with their CRC worked out by
// Python's binascii.crc_hqx (CRC-16/CCITT-FALSE), the checksum VietQR uses.
const STATIC_VCB =
  '00020101021138570010A00000072701270006970436011300110012345670208QRIBFTTA53037045802VN6304E8DB';
const DYNAMIC_MB =
  '00020101021238540010A00000072701240006970422011001234567890208QRIBFTTA53037045405500005802VN5912NGUYEN VAN A62120808Tra tien6304D209';

describe('readVietQr', () => {
  it('reads a static code: the bank and the account, no amount', () => {
    expect(readVietQr(STATIC_VCB)).toEqual({
      bin: '970436',
      bankName: 'Vietcombank',
      bankCode: 'vcb',
      accountNumber: '0011001234567',
      amount: null,
      name: null,
      note: null,
    });
  });

  it('reads a dynamic code with its amount, name and content', () => {
    expect(readVietQr(DYNAMIC_MB)).toEqual({
      bin: '970422',
      bankName: 'MBBank',
      bankCode: 'mb',
      accountNumber: '0123456789',
      amount: 50000,
      name: 'NGUYEN VAN A',
      note: 'Tra tien',
    });
  });

  it('keeps a code whose bank it does not know, named by its BIN', () => {
    expect(
      readVietQr(
        '00020101021138490010A000000727011900069709990105123450208QRIBFTTA53037045802VN63043C22',
      ),
    ).toMatchObject({ bin: '970999', bankName: '970999', bankCode: null, accountNumber: '12345' });
  });

  it.each([
    ['a changed character (wrong CRC)', STATIC_VCB.replace('0011001234567', '0011001234568')],
    ['a code that is not EMVCo', 'https://example.com/pay'],
    [
      'a payment that is not a NAPAS transfer',
      '00020101021138540010A00000099901240006970422011001234567890208QRIBFTTA53037045802VN6304AC8E',
    ],
    [
      'an amount with decimals',
      '00020101021238540010A00000072701240006970422011001234567890208QRIBFTTA5303704540412.55802VN6304BB16',
    ],
    [
      'an amount above the largest one the app keeps',
      '00020101021238540010A00000072701240006970422011001234567890208QRIBFTTA5303704541310000000000005802VN6304C1BC',
    ],
    [
      'an account number carrying link parameters',
      '00020101021138610010A000000727013100069704220117123@mb&am=50000000208QRIBFTTA53037045802VN6304489E',
    ],
    ['an empty string', ''],
  ])('refuses %s', (_, code) => {
    expect(readVietQr(code)).toBeNull();
  });
});
