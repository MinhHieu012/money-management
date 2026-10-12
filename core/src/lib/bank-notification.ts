import type { TransactionType } from './constants';
import { MAX_AMOUNT } from './constants';
import { isRealDate } from './date.util';

// Turns the text of a bank app's balance notification into the fields of a transaction.
// Nothing is guessed: a field the text does not state clearly stays empty, and the
// person fills it in.

export interface BankNotification {
  /** The package of the app that posted it */
  app: string;
  title: string;
  text: string;
  /** When it arrived, on the device's clock */
  date: string;
  time: string;
}

export interface BankDraft {
  type: TransactionType | null;
  amount: number | null;
  date: string;
  time: string;
  note: string | null;
}

const NOTE_MAX = 255;
const CURRENCY = '(?:VND|VNĐ|đ|d)';
const LETTER = 'A-Za-zÀ-ỹ';

const HEADLINE_RE = /bi[eế]n\s*[dđ][oộ]ng\s*s[oố]\s*d[uư]/gi;
// Day first. A two-digit year ("12/10/26") is of this century.
const DATE_RE = /(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/;
const TIME_RE = /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?!\d)/;
const BALANCE_RE = new RegExp(
  `(?<![${LETTER}])(?:SD|SDC|SDKD|SDHT|s[oố] d[uư]|balance)(?![${LETTER}])` +
    // No sign in between: a signed number after these words is the change, not the balance.
    `[^0-9+-]{0,16}\\d[\\d.,]*\\s*${CURRENCY}?`,
  'gi',
);
const NUMBER = '(\\d{1,3}(?:[.,]\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?(?!\\d)';
// ponytail: only the generic shapes. In order: a signed amount with a currency, a
// signed amount with grouped thousands, an unsigned amount with a currency. Add a rule
// per app (keyed on `app`) when a real notification shows these miss.
const AMOUNT_RES = [
  new RegExp(`([+-])\\s?${NUMBER}\\s*${CURRENCY}(?![${LETTER}])`, 'i'),
  new RegExp(`([+-])\\s?(\\d{1,3}(?:[.,]\\d{3})+)(?:[.,](\\d{1,2}))?(?!\\d)`),
  new RegExp(`()(?<![\\d.,])${NUMBER}\\s*${CURRENCY}(?![${LETTER}])`, 'i'),
];
const NOTE_RE = new RegExp(
  `(?:^|[^${LETTER}])(?:ND|N/D|n[oộ]i dung(?: GD| giao d[iị]ch)?)\\s*[:\\-]?\\s*(\\S.*)$`,
  'is',
);

const pad = (value: string) => value.padStart(2, '0');

function amountOf(text: string): Pick<BankDraft, 'type' | 'amount'> {
  for (const re of AMOUNT_RES) {
    const match = re.exec(text);
    if (!match) continue;
    const [, sign, digits, fraction] = match;
    const type = sign === '+' ? 'INCOME' : sign === '-' ? 'EXPENSE' : null;
    const amount = Number(digits.replace(/[.,]/g, ''));
    // Amounts are whole VND. A real fraction is not rounded away.
    const whole = !fraction || /^0+$/.test(fraction);
    const valid = whole && amount >= 1 && amount <= MAX_AMOUNT;
    return { type, amount: valid ? amount : null };
  }
  return { type: null, amount: null };
}

export function parseBankNotification(n: BankNotification): BankDraft {
  // What follows the content label was typed by whoever paid: a date or a number in it
  // says nothing about this transaction, so only the part before it is read.
  const content = NOTE_RE.exec(n.text);
  const stated = content ? n.text.slice(0, content.index) : n.text;
  let rest = `${n.title}\n${stated}`.replace(HEADLINE_RE, ' ');

  // The date and the time go first: "12-10-2026" would otherwise read as "-10".
  const day = DATE_RE.exec(rest);
  const date = day
    ? `${day[3].padStart(4, '20')}-${pad(day[2])}-${pad(day[1])}`
    : '';
  rest = rest.replace(DATE_RE, ' ');
  const clock = TIME_RE.exec(rest);
  rest = rest.replace(TIME_RE, ' ').replace(BALANCE_RE, ' ');

  const note = (content?.[1] ?? n.text).trim();
  return {
    ...amountOf(rest),
    date: isRealDate(date) ? date : n.date,
    time: clock ? `${pad(clock[1])}:${clock[2]}` : n.time,
    note: [...note].slice(0, NOTE_MAX).join('') || null,
  };
}
