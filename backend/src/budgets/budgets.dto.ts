import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_AMOUNT } from '../common/constants';
import { IsMonth } from '../common/validators';

export class CreateBudgetDto {
  /** YYYY-MM */
  @IsMonth()
  month: string;

  /** Omit (or null) for the overall monthly budget */
  @IsOptional()
  @IsInt()
  categoryId?: number | null;

  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  amount: number;
}

export class UpdateBudgetDto {
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  amount: number;
}

export class BudgetMonthQueryDto {
  /** YYYY-MM, defaults to the current month */
  @IsOptional()
  @IsMonth()
  month?: string;
}

export class CopyBudgetsDto {
  @IsMonth()
  fromMonth: string;

  @IsMonth()
  toMonth: string;
}
