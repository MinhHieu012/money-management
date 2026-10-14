interface TransactionIdentity {
  type: string;
  amount: number | bigint;
  date: string;
  time: string | null;
  categoryId: number | string;
  paymentMethodId: number | string;
  note: string | null;
  /** null while there is no account */
  accountId: number | string | null;
}

/**
 * Two transactions with the same key cannot be told apart by a person, which is what
 * "duplicate" means for an import: the app has no other identity that survives a file.
 */
export function transactionKey(t: TransactionIdentity): string {
  return [
    t.type,
    String(t.amount),
    t.date,
    t.time ?? '',
    t.categoryId,
    t.paymentMethodId,
    t.note ?? '',
    t.accountId ?? '',
  ].join('\u0001');
}
