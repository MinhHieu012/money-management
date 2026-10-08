import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsHexColor,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';
import { TRANSACTION_TYPES } from '../common/constants';
import type { TransactionType } from '../common/constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCategoryDto {
  @Transform(trim)
  @IsString()
  @Length(1, 50)
  name: string;

  @IsIn(TRANSACTION_TYPES)
  type: TransactionType;

  /** An emoji shown next to the category name */
  @IsString()
  @Length(1, 16)
  icon: string;

  /** Hex color, e.g. #F97316 */
  @IsHexColor()
  color: string;
}

/** The type of a category cannot change once it exists. */
export class UpdateCategoryDto extends PartialType(
  OmitType(CreateCategoryDto, ['type'] as const),
) {}

export class ListCategoriesQueryDto {
  @IsOptional()
  @IsIn(TRANSACTION_TYPES)
  type?: TransactionType;

  // `obj[key]` is the raw query string; `value` has already been coerced to `true`.
  @IsOptional()
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) =>
    [true, 'true', '1'].includes(obj[key] as string),
  )
  @IsBoolean()
  includeArchived?: boolean;
}

export class DeleteCategoryQueryDto {
  /** Move this category's transactions to another category before deleting it */
  @IsOptional()
  @IsInt()
  reassignTo?: number;
}
