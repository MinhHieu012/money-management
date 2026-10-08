import { applyDecorators } from '@nestjs/common';
import { IsISO8601, Matches } from 'class-validator';
import { DATE_RE, MONTH_RE, TIME_RE } from './date.util';

/** A real calendar date formatted as YYYY-MM-DD. */
export const IsLocalDate = () =>
  applyDecorators(
    Matches(DATE_RE, { message: '$property must be formatted as YYYY-MM-DD' }),
    IsISO8601({ strict: true }, { message: '$property must be a valid date' }),
  );

export const IsMonth = () =>
  Matches(MONTH_RE, { message: '$property must be formatted as YYYY-MM' });

export const IsTime = () =>
  Matches(TIME_RE, { message: '$property must be formatted as HH:mm' });
