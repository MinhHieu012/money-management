// The text the API writes for people (error messages, notifications), in each
// language an app can ask for.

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
  goalNotFound: 'Không tìm thấy mục tiêu',
  goalContributionNotFound: 'Không tìm thấy lần đóng góp',
  goalExists: 'Đã có mục tiêu với tên này',
  accountNotFound: 'Không tìm thấy tài khoản',
  accountMissing: 'Tài khoản không tồn tại',
  accountExists: 'Đã có tài khoản với tên này',
  accountDefaultRequired:
    'Luôn phải có một tài khoản mặc định. Hãy đặt một tài khoản khác làm mặc định.',
  accountDefaultInUse:
    'Hãy đặt một tài khoản khác làm mặc định trước khi xóa tài khoản này.',
  accountBalanceNegative:
    'Số dư tài khoản "{name}" không đủ, còn thiếu {amount}.',
  openingBalanceOnAccounts:
    'Số dư ban đầu giờ được đặt trên từng tài khoản.',
  transferNotFound: 'Không tìm thấy lần chuyển tiền',
  transferSameAccount: 'Tài khoản nguồn và tài khoản đích phải khác nhau',
  goalAccountRequired: 'Hãy chọn tài khoản giữ tiền của mục tiêu',
  goalHasNoAccount:
    'Mục tiêu này chưa có tài khoản, nên đóng góp không chuyển tiền từ tài khoản nào',
  contributionSourceRequired: 'Hãy chọn tài khoản nguồn của lần đóng góp',
  accountHoldsFunds: 'Tài khoản này đang chứa quỹ. Hãy chuyển hoặc xoá các quỹ đó trước.',
  transferOwnedByFund: 'Lần chuyển tiền này thuộc một lần mua bán quỹ. Hãy sửa hoặc xoá lần mua bán đó.',
  fundNotFound: 'Không tìm thấy quỹ',
  fundReminderExists: 'Quỹ này đã có lời nhắc mua',
  fundExists: 'Đã có quỹ với mã này',
  fundTradeNotFound: 'Không tìm thấy lần mua bán',
  fundNavNotFound: 'Không tìm thấy giá NAV',
  fundAccountNotInvestment: 'Quỹ phải nằm trong một tài khoản Đầu tư',
  fundSellAccountRequired: 'Hãy chọn tài khoản nhận tiền bán quỹ',
  fundUnitsNegative: 'Số đơn vị quỹ đang giữ sẽ bị âm vào ngày {date}',
  transferOwnedByGoal:
    'Lần chuyển tiền này thuộc một lần đóng góp cho mục tiêu. Hãy sửa hoặc xóa lần đóng góp đó.',
  paymentQrInvalid: 'Mã QR này không phải mã chuyển khoản VietQR',
  reminderNotFound: 'Không tìm thấy nhắc nhở',
  reminderDailyNeedsTime: 'Nhắc nhở hằng ngày cần có giờ nhắc',
  reminderRecurringNeedsFields:
    'Khoản thanh toán định kỳ cần có số tiền và ngày trong tháng',
  dataExists: 'Dữ liệu này đã tồn tại',
  dataInUse: 'Dữ liệu đang được sử dụng ở nơi khác',
  dataNotFound: 'Không tìm thấy dữ liệu',
  bulkRowsInvalid: 'Có dòng chưa hợp lệ. Chưa có giao dịch nào được lưu.',
  noTransactionToday: 'Hôm nay bạn chưa ghi giao dịch nào.',
  paymentDueIn: '{amount} đến hạn sau {days} ngày.',
  paymentDueToday: '{amount} đến hạn hôm nay.',
  paymentOverdue: '{amount} đã quá hạn {days} ngày.',
  budgetOverallName: 'tổng tháng',
  budgetAlertTitle: 'Ngân sách {name}',
  budgetExceeded: 'Bạn đã vượt ngân sách {name} {amount}.',
  budgetReached: 'Bạn đã sử dụng {percent}% ngân sách {name}.',
  fileRequired: 'Chưa chọn file',
  excelInvalidFile: 'File không phải là file Excel (.xlsx) hợp lệ',
  excelMissingColumns: 'Sheet "{sheet}" thiếu cột bắt buộc: {columns}',
  excelNoRows: 'File không có dòng dữ liệu nào',
  excelTooManyRows: 'File có quá nhiều dòng (tối đa {max} dòng mỗi lần nhập)',
  excelRequired: 'Thiếu {column}',
  excelTypeInvalid:
    'Loại giao dịch "{value}" không hợp lệ (dùng EXPENSE hoặc INCOME)',
  excelAmountInvalid:
    'Số tiền "{value}" không hợp lệ (số nguyên từ 1 đến 999999999999)',
  excelDateInvalid:
    'Ngày giao dịch "{value}" không hợp lệ (dùng YYYY-MM-DD hoặc DD/MM/YYYY)',
  excelTimeInvalid: 'Giờ "{value}" không hợp lệ (dùng HH:mm)',
  excelCategoryNotFound: 'Không tìm thấy danh mục "{name}" thuộc loại {type}',
  excelCategoryArchived:
    'Danh mục "{name}" đã được lưu trữ. Hãy khôi phục danh mục trước khi nhập.',
  excelPaymentMethodNotFound: 'Không tìm thấy phương thức thanh toán "{name}"',
  excelAccountNotFound: 'Không tìm thấy tài khoản "{name}"',
  excelNameTooLong: 'Tên "{name}" dài quá 50 ký tự',
  excelNoteTooLong: 'Ghi chú dài quá 255 ký tự',
  excelDuplicateExisting: 'Trùng với một giao dịch đã có',
  excelDuplicateInFile: 'Trùng với dòng {row} trong file',
  excelInstructions: [
    'HƯỚNG DẪN NHẬP GIAO DỊCH',
    'Điền mỗi giao dịch vào một dòng của sheet "Transactions". Không đổi tên các cột; thứ tự cột không quan trọng.',
    'Type (bắt buộc): EXPENSE (khoản chi) hoặc INCOME (khoản thu).',
    'Amount (bắt buộc): số nguyên VND lớn hơn 0, ví dụ 50000. Không dùng số lẻ.',
    'Category (bắt buộc): tên danh mục cùng loại với giao dịch, xem sheet "Categories".',
    'Date (bắt buộc): YYYY-MM-DD (ví dụ 2026-10-10), DD/MM/YYYY hoặc ô ngày của Excel.',
    'Time (tùy chọn): HH:mm, ví dụ 12:30.',
    'Payment Method (bắt buộc): tên phương thức thanh toán, xem sheet "Payment Methods".',
    'Note (tùy chọn): tối đa 255 ký tự.',
    'Dòng trống được bỏ qua. Dòng có lỗi không được nhập và được báo kèm số dòng.',
    'Ví dụ: EXPENSE | 50000 | Ăn uống | 2026-10-10 | 12:30 | Tiền mặt | Ăn trưa',
  ].join('\n'),
  backupInvalidJson: 'File không phải là JSON hợp lệ',
  backupWrongFormat:
    'File không phải là bản sao lưu của ứng dụng Moni Note',
  backupVersionUnsupported:
    'Bản sao lưu thuộc phiên bản {version}, ứng dụng này chỉ hỗ trợ đến phiên bản {supported}. Hãy cập nhật ứng dụng rồi thử lại.',
  backupInvalidStructure: 'Cấu trúc bản sao lưu không hợp lệ: {field}',
  backupMissingEntity: 'Bản sao lưu thiếu nhóm dữ liệu "{entity}"',
  backupUnknownEntity:
    'Bản sao lưu có nhóm dữ liệu không được hỗ trợ "{entity}"',
  backupInvalidRecord: '{entity}[{index}]: bản ghi không hợp lệ',
  backupInvalidField: '{entity}[{index}]: trường "{field}" không hợp lệ',
  backupUnknownField: '{entity}[{index}]: trường "{field}" không được hỗ trợ',
  backupDuplicateId: '{entity}: id {id} bị trùng',
  backupDuplicateKey: '{entity}: bản ghi "{key}" bị trùng',
  backupBrokenReference:
    '{entity} id {id}: {field} {value} không tồn tại trong bản sao lưu',
  backupTypeMismatch:
    'transactions id {id}: danh mục không cùng loại với giao dịch',
  backupExpenseCategoryOnly:
    '{entity} id {id}: danh mục phải là danh mục chi tiêu',
  backupReminderFields: 'reminders id {id}: thiếu trường mà loại nhắc nhở cần',
  backupDefaultAccount: 'accounts: phải có đúng một tài khoản mặc định',
  backupAccountRequired: 'transactions id {id}: thiếu tài khoản',
  backupTransferSameAccount:
    'transfers id {id}: tài khoản nguồn và tài khoản đích trùng nhau',
  backupFundAccount: 'funds id {id}: tài khoản chứa quỹ phải là tài khoản Đầu tư',
  backupFundTrade:
    'fundTrades id {id}: cách trả tiền không khớp với lần chuyển tiền đi kèm',
  backupFundUnits: 'funds id {id}: số đơn vị bị âm vào ngày {date}',
  backupMergeFunds: 'Không gộp được bản sao lưu có quỹ. Hãy khôi phục thay thế.',
  backupTooManyRecords: 'Bản sao lưu có quá nhiều bản ghi (tối đa {max})',
  backupMoreErrors: '… và {count} lỗi khác',
  backupInvalid:
    'Bản sao lưu không hợp lệ. Dữ liệu hiện tại không bị thay đổi.',
  restoreFailed:
    'Khôi phục thất bại. Mọi thay đổi đã được hoàn tác, dữ liệu hiện tại được giữ nguyên.',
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
  goalNotFound: 'Goal not found',
  goalContributionNotFound: 'Contribution not found',
  goalExists: 'There is already a goal with this name',
  accountNotFound: 'Account not found',
  accountMissing: 'The account does not exist',
  accountExists: 'There is already an account with this name',
  accountDefaultRequired:
    'There is always one default account. Make another account the default instead.',
  accountDefaultInUse:
    'Make another account the default before deleting this one.',
  accountBalanceNegative:
    'The account "{name}" does not hold enough: it is {amount} short.',
  openingBalanceOnAccounts:
    'The opening balance is now set on each account.',
  transferNotFound: 'Transfer not found',
  transferSameAccount: 'The two accounts must be different',
  goalAccountRequired: 'Choose the account that keeps the money of the goal',
  goalHasNoAccount:
    'This goal has no account, so a contribution to it moves no money from one',
  contributionSourceRequired: 'Choose the account the contribution comes from',
  accountHoldsFunds: 'This account holds funds. Move or delete those funds first.',
  transferOwnedByFund: 'This transfer belongs to a fund trade. Change or delete that trade instead.',
  fundNotFound: 'Fund not found',
  fundReminderExists: 'This fund already has a buy reminder',
  fundExists: 'There is already a fund with this code',
  fundTradeNotFound: 'Trade not found',
  fundNavNotFound: 'NAV not found',
  fundAccountNotInvestment: 'A fund must sit in an investment account',
  fundSellAccountRequired: 'Choose the account that receives the money of the sale',
  fundUnitsNegative: 'The units held would go below zero on {date}',
  transferOwnedByGoal:
    'This transfer belongs to a goal contribution. Change or delete that contribution instead.',
  paymentQrInvalid: 'This QR code is not a VietQR bank transfer',
  reminderNotFound: 'Reminder not found',
  reminderDailyNeedsTime: 'A daily reminder needs a time',
  reminderRecurringNeedsFields:
    'A recurring payment needs an amount and a day of the month',
  dataExists: 'This data already exists',
  dataInUse: 'This data is in use elsewhere',
  dataNotFound: 'Data not found',
  bulkRowsInvalid: 'Some rows are not valid. No transaction was saved.',
  noTransactionToday: 'You have not recorded any transactions today.',
  paymentDueIn: (p) => `${p.amount} due in ${days(p.days)}.`,
  paymentDueToday: '{amount} due today.',
  paymentOverdue: (p) => `${p.amount} overdue by ${days(p.days)}.`,
  budgetOverallName: 'monthly total',
  budgetAlertTitle: 'Budget: {name}',
  budgetExceeded: 'You are over the {name} budget by {amount}.',
  budgetReached: 'You have used {percent}% of the {name} budget.',
  fileRequired: 'No file was selected',
  excelInvalidFile: 'The file is not a valid Excel (.xlsx) file',
  excelMissingColumns: 'Sheet "{sheet}" is missing required columns: {columns}',
  excelNoRows: 'The file has no data rows',
  excelTooManyRows: 'The file has too many rows (at most {max} per import)',
  excelRequired: '{column} is missing',
  excelTypeInvalid:
    'Transaction type "{value}" is not valid (use EXPENSE or INCOME)',
  excelAmountInvalid:
    'Amount "{value}" is not valid (a whole number from 1 to 999999999999)',
  excelDateInvalid:
    'Transaction date "{value}" is not valid (use YYYY-MM-DD or DD/MM/YYYY)',
  excelTimeInvalid: 'Time "{value}" is not valid (use HH:mm)',
  excelCategoryNotFound: 'No {type} category named "{name}" was found',
  excelCategoryArchived:
    'Category "{name}" is archived. Restore it before importing.',
  excelPaymentMethodNotFound: 'No payment method named "{name}" was found',
  excelAccountNotFound: 'No account named "{name}" was found',
  excelNameTooLong: 'The name "{name}" is longer than 50 characters',
  excelNoteTooLong: 'The note is longer than 255 characters',
  excelDuplicateExisting: 'Same as a transaction that already exists',
  excelDuplicateInFile: 'Same as row {row} of the file',
  excelInstructions: [
    'HOW TO IMPORT TRANSACTIONS',
    'Enter one transaction per row of the "Transactions" sheet. Do not rename the columns; their order does not matter.',
    'Type (required): EXPENSE or INCOME.',
    'Amount (required): a whole number of VND greater than 0, e.g. 50000. No decimals.',
    'Category (required): the name of a category of the same type, see the "Categories" sheet.',
    'Date (required): YYYY-MM-DD (e.g. 2026-10-10), DD/MM/YYYY or an Excel date cell.',
    'Time (optional): HH:mm, e.g. 12:30.',
    'Payment Method (required): the name of a payment method, see the "Payment Methods" sheet.',
    'Note (optional): up to 255 characters.',
    'Blank rows are skipped. Rows with errors are not imported and are reported with their row number.',
    'Example: EXPENSE | 50000 | Ăn uống | 2026-10-10 | 12:30 | Tiền mặt | Lunch',
  ].join('\n'),
  backupInvalidJson: 'The file is not valid JSON',
  backupWrongFormat: 'The file is not a Moni Note backup',
  backupVersionUnsupported:
    'The backup is version {version}; this app supports up to version {supported}. Update the app and try again.',
  backupInvalidStructure: 'The backup structure is not valid: {field}',
  backupMissingEntity: 'The backup is missing the "{entity}" data',
  backupUnknownEntity: 'The backup has unsupported data "{entity}"',
  backupInvalidRecord: '{entity}[{index}]: the record is not valid',
  backupInvalidField: '{entity}[{index}]: field "{field}" is not valid',
  backupUnknownField: '{entity}[{index}]: field "{field}" is not supported',
  backupDuplicateId: '{entity}: id {id} appears more than once',
  backupDuplicateKey: '{entity}: record "{key}" appears more than once',
  backupBrokenReference:
    '{entity} id {id}: {field} {value} does not exist in the backup',
  backupTypeMismatch:
    'transactions id {id}: the category and the transaction are of different types',
  backupExpenseCategoryOnly:
    '{entity} id {id}: the category must be an expense category',
  backupReminderFields:
    'reminders id {id}: a field this reminder type needs is missing',
  backupDefaultAccount: 'accounts: exactly one account must be the default',
  backupAccountRequired: 'transactions id {id}: the account is missing',
  backupTransferSameAccount:
    'transfers id {id}: the two accounts are the same',
  backupFundAccount: 'funds id {id}: the fund must sit in an investment account',
  backupFundTrade:
    'fundTrades id {id}: how the money moved does not match its transfer',
  backupFundUnits: 'funds id {id}: the units held go below zero on {date}',
  backupMergeFunds: 'A backup with funds cannot be merged. Restore it in place instead.',
  backupTooManyRecords: 'The backup has too many records (at most {max})',
  backupMoreErrors: '… and {count} more errors',
  backupInvalid: 'The backup is not valid. Your current data was not changed.',
  restoreFailed:
    'The restore failed. Every change was rolled back and your current data is intact.',
};

const MESSAGES = { vi, en };
export type Language = keyof typeof MESSAGES;

// Vietnamese is the default when no language is given.
const DEFAULT_LANGUAGE: Language = 'vi';
const NUMBER_LOCALES: Record<Language, string> = { vi: 'vi-VN', en: 'en-US' };

// Requests are answered one at a time, so the language of the one in progress is a
// single value.
let language: Language | undefined;

/** Sets the language `t()` writes in until it is set again; undefined is the default. */
export function setLanguage(next: Language | undefined) {
  language = next;
}

/** Runs `fn` with `t()` writing in `scoped`, then puts the previous language back. */
export function withLanguage<T>(scoped: Language, fn: () => T): T {
  const previous = language;
  language = scoped;
  try {
    return fn();
  } finally {
    language = previous;
  }
}

/** Picks the language from a tag such as "en-US"; anything unknown gets the default. */
export function parseLanguage(header: string | undefined): Language {
  const base = header?.trim().toLowerCase().split(/[-,;]/)[0];
  return base === 'en' || base === 'vi' ? base : DEFAULT_LANGUAGE;
}

export function currentLanguage(): Language {
  return language ?? DEFAULT_LANGUAGE;
}

/** The locale for formatting numbers in the language in use. */
export function numberLocale(): string {
  return NUMBER_LOCALES[currentLanguage()];
}

/** The message in the language in use, with `{name}` placeholders filled in. */
export function t(key: MessageKey, params: Params = {}): string {
  const message: Message = MESSAGES[currentLanguage()][key];
  return typeof message === 'function'
    ? message(params)
    : message.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]));
}
