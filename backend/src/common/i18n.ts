import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

// The text the API writes for people (error messages, notifications), in each
// language a client can ask for with `Accept-Language`.

type Params = Record<string, string | number>;
type Message = string | ((params: Params) => string);

const days = (count: string | number) =>
  `${count} ${Number(count) === 1 ? 'day' : 'days'}`;

const vi = {
  transactionNotFound: 'Không tìm thấy giao dịch',
  categoryMissing: 'Danh mục không tồn tại',
  categoryTypeMismatch: 'Danh mục không cùng loại với giao dịch',
  categoryArchived: 'Danh mục đã được lưu trữ',
  paymentMethodMissing: 'Phương thức thanh toán không tồn tại',
  expenseCategoryMissing: 'Danh mục chi tiêu không tồn tại',
  budgetExists: 'Ngân sách này đã tồn tại trong tháng',
  budgetNotFound: 'Không tìm thấy ngân sách',
  categoryInUse:
    'Danh mục đang có {count} giao dịch. Hãy lưu trữ danh mục hoặc chuyển giao dịch sang danh mục khác trước khi xóa.',
  categoryReassignInvalid:
    'Danh mục nhận giao dịch phải cùng loại, đang hoạt động và khác danh mục bị xóa',
  categoryNotFound: 'Không tìm thấy danh mục',
  reminderNotFound: 'Không tìm thấy nhắc nhở',
  reminderDailyNeedsTime: 'Nhắc nhở hằng ngày cần có giờ nhắc',
  reminderRecurringNeedsFields:
    'Khoản thanh toán định kỳ cần có số tiền và ngày trong tháng',
  dataExists: 'Dữ liệu này đã tồn tại',
  dataInUse: 'Dữ liệu đang được sử dụng ở nơi khác',
  dataNotFound: 'Không tìm thấy dữ liệu',
  noTransactionToday: 'Hôm nay bạn chưa ghi giao dịch nào.',
  paymentDueIn: '{amount} đến hạn sau {days} ngày.',
  paymentDueToday: '{amount} đến hạn hôm nay.',
  paymentOverdue: '{amount} đã quá hạn {days} ngày.',
  budgetOverallName: 'tổng tháng',
  budgetAlertTitle: 'Ngân sách {name}',
  budgetExceeded: 'Bạn đã vượt ngân sách {name} {amount}.',
  budgetReached: 'Bạn đã sử dụng {percent}% ngân sách {name}.',
} satisfies Record<string, Message>;

export type MessageKey = keyof typeof vi;

const en: Record<MessageKey, Message> = {
  transactionNotFound: 'Transaction not found',
  categoryMissing: 'The category does not exist',
  categoryTypeMismatch:
    'The category and the transaction are of different types',
  categoryArchived: 'The category is archived',
  paymentMethodMissing: 'The payment method does not exist',
  expenseCategoryMissing: 'The expense category does not exist',
  budgetExists: 'This budget already exists for the month',
  budgetNotFound: 'Budget not found',
  categoryInUse: ({ count }) =>
    `The category has ${count} ${Number(count) === 1 ? 'transaction' : 'transactions'}. Archive it or move the transactions to another category before deleting.`,
  categoryReassignInvalid:
    'The receiving category must be of the same type, active and different from the one being deleted',
  categoryNotFound: 'Category not found',
  reminderNotFound: 'Reminder not found',
  reminderDailyNeedsTime: 'A daily reminder needs a time',
  reminderRecurringNeedsFields:
    'A recurring payment needs an amount and a day of the month',
  dataExists: 'This data already exists',
  dataInUse: 'This data is in use elsewhere',
  dataNotFound: 'Data not found',
  noTransactionToday: 'You have not recorded any transactions today.',
  paymentDueIn: (p) => `${p.amount} due in ${days(p.days)}.`,
  paymentDueToday: '{amount} due today.',
  paymentOverdue: (p) => `${p.amount} overdue by ${days(p.days)}.`,
  budgetOverallName: 'monthly total',
  budgetAlertTitle: 'Budget: {name}',
  budgetExceeded: 'You are over the {name} budget by {amount}.',
  budgetReached: 'You have used {percent}% of the {name} budget.',
};

const MESSAGES = { vi, en };
export type Language = keyof typeof MESSAGES;

// Vietnamese stays the default, so a client that sends no header gets what it always did.
const DEFAULT_LANGUAGE: Language = 'vi';
const NUMBER_LOCALES: Record<Language, string> = { vi: 'vi-VN', en: 'en-US' };

const storage = new AsyncLocalStorage<Language>();

/** Picks the language from the first entry of `Accept-Language`. */
export function parseLanguage(header: string | undefined): Language {
  const base = header?.trim().toLowerCase().split(/[-,;]/)[0];
  return base === 'en' || base === 'vi' ? base : DEFAULT_LANGUAGE;
}

/** Makes the request's language available to `t()` for everything the request runs. */
export function languageMiddleware(
  request: Request,
  _response: Response,
  next: NextFunction,
) {
  storage.run(parseLanguage(request.headers['accept-language']), next);
}

export function currentLanguage(): Language {
  return storage.getStore() ?? DEFAULT_LANGUAGE;
}

/** The locale for formatting numbers in the request's language. */
export function numberLocale(): string {
  return NUMBER_LOCALES[currentLanguage()];
}

/** The message in the request's language, with `{name}` placeholders filled in. */
export function t(key: MessageKey, params: Params = {}): string {
  const message: Message = MESSAGES[currentLanguage()][key];
  return typeof message === 'function'
    ? message(params)
    : message.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]));
}

/** Runs `fn` as if the request had asked for `language`. For tests. */
export function withLanguage<T>(language: Language, fn: () => T): T {
  return storage.run(language, fn);
}
