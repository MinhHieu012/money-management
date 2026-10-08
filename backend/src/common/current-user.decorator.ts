import { createParamDecorator } from '@nestjs/common';
import { DEFAULT_USER_ID } from './constants';

/**
 * Resolves the id of the user that owns the request.
 * There is no authentication yet, so this is always the seeded local user.
 * When auth is added, read the id from the request here; no service has to change.
 */
export const CurrentUserId = createParamDecorator(
  (): number => DEFAULT_USER_ID,
);
