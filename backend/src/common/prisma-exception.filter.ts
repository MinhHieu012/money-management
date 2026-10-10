import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import type { MessageKey } from './i18n';
import { t } from './i18n';

const ERRORS: Record<string, { status: HttpStatus; message: MessageKey }> = {
  P2002: { status: HttpStatus.CONFLICT, message: 'dataExists' },
  P2003: {
    status: HttpStatus.CONFLICT,
    message: 'dataInUse',
  },
  P2025: { status: HttpStatus.NOT_FOUND, message: 'dataNotFound' },
};

/** Maps known Prisma errors to the same JSON shape Nest uses for HttpExceptions. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const mapped = ERRORS[exception.code];
    if (!mapped) {
      this.logger.error(exception.message, exception.stack);
      response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Internal server error',
      });
      return;
    }
    response.status(mapped.status).json({
      statusCode: mapped.status,
      message: t(mapped.message),
      error: HttpStatus[mapped.status],
    });
  }
}
