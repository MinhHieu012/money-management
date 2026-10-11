import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { TransactionFilterDto } from '../transactions/transactions.dto';
import { RESTORE_MODES } from './backup.service';
import type { RestoreMode } from './backup.service';

export const EXPORT_SCOPES = ['transactions', 'all'] as const;
export type ExportScope = (typeof EXPORT_SCOPES)[number];

// `obj[key]` is the raw query string; implicit conversion has already turned "false" into `true`.
const RawBoolean = () =>
  Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) =>
    [true, 'true', '1'].includes(obj[key] as string),
  );

/** The filters of the transaction list, applied to the Transactions sheet. */
export class ExcelExportQueryDto extends TransactionFilterDto {
  /** `all` adds the categories, payment methods, budgets and reminders as sheets */
  @IsOptional()
  @IsIn(EXPORT_SCOPES)
  scope: ExportScope = 'transactions';
}

export class ExcelImportQueryDto {
  /** Create the categories and payment methods the file names when they do not exist yet */
  @IsOptional()
  @RawBoolean()
  @IsBoolean()
  createMissing?: boolean;

  /** Import a row even when the same transaction already exists */
  @IsOptional()
  @RawBoolean()
  @IsBoolean()
  importDuplicates?: boolean;
}

export class RestoreQueryDto {
  /** `replace` swaps all current data for the backup; `merge` only adds what is missing */
  @IsIn(RESTORE_MODES)
  mode: RestoreMode;
}
