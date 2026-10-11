import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_AMOUNT, TRANSACTION_TYPES } from '../common/constants';
import type { TransactionType } from '../common/constants';
import { IsLocalDate, IsTime } from '../common/validators';

export const TRANSACTION_SORTS = [
  'date_desc',
  'date_asc',
  'amount_desc',
  'amount_asc',
] as const;
export type TransactionSort = (typeof TRANSACTION_SORTS)[number];

const trimToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class CreateTransactionDto {
  @IsIn(TRANSACTION_TYPES)
  type: TransactionType;

  /** Positive integer amount in VND */
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  amount: number;

  /** Must be a category of the same type as the transaction */
  @IsInt()
  categoryId: number;

  @IsInt()
  paymentMethodId: number;

  /** Local calendar date, YYYY-MM-DD */
  @IsLocalDate()
  date: string;

  /** Local time, HH:mm */
  @IsOptional()
  @Transform(trimToNull)
  @IsTime()
  time?: string | null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(255)
  note?: string | null;
}

export class UpdateTransactionDto extends PartialType(CreateTransactionDto) {}

/** What narrows and orders a set of transactions; shared by the list and the Excel export. */
export class TransactionFilterDto {
  /** Inclusive start date */
  @IsOptional()
  @IsLocalDate()
  from?: string;

  /** Inclusive end date */
  @IsOptional()
  @IsLocalDate()
  to?: string;

  @IsOptional()
  @IsIn(TRANSACTION_TYPES)
  type?: TransactionType;

  @IsOptional()
  @IsInt()
  categoryId?: number;

  @IsOptional()
  @IsInt()
  paymentMethodId?: number;

  /** Matches the note or the category name, ignoring case and Vietnamese diacritics */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(TRANSACTION_SORTS)
  sort: TransactionSort = 'date_desc';
}

export class ListTransactionsQueryDto extends TransactionFilterDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;
}
