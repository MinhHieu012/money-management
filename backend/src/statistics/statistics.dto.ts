import { IsIn, IsOptional } from 'class-validator';
import { TRANSACTION_TYPES } from '../common/constants';
import type { TransactionType } from '../common/constants';
import { IsLocalDate } from '../common/validators';

export class RangeQueryDto {
  /** Inclusive start date, YYYY-MM-DD */
  @IsLocalDate()
  from: string;

  /** Inclusive end date, YYYY-MM-DD */
  @IsLocalDate()
  to: string;
}

export class CategoryStatsQueryDto extends RangeQueryDto {
  @IsOptional()
  @IsIn(TRANSACTION_TYPES)
  type: TransactionType = 'EXPENSE';
}

export const GRANULARITIES = ['day', 'month'] as const;
export type Granularity = (typeof GRANULARITIES)[number];

export class TimeseriesQueryDto extends RangeQueryDto {
  @IsOptional()
  @IsIn(GRANULARITIES)
  granularity: Granularity = 'day';
}
