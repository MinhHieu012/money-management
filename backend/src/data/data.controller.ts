import {
  applyDecorators,
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../common/current-user.decorator';
import { localTime, localToday } from '../common/date.util';
import { t } from '../common/i18n';
import { MAX_BACKUP_BYTES } from './backup';
import { BackupService } from './backup.service';
import {
  ExcelExportQueryDto,
  ExcelImportQueryDto,
  RestoreQueryDto,
} from './data.dto';
import { MAX_EXCEL_BYTES, XLSX_MIME } from './excel';
import { ExcelService } from './excel.service';

/** The part of a multer upload this controller reads. */
interface Upload {
  buffer: Buffer;
}

/** One file in the multipart field `file`, kept in memory and capped in size. */
const FileUpload = (maxBytes: number) =>
  applyDecorators(
    UseInterceptors(
      FileInterceptor('file', { limits: { fileSize: maxBytes, files: 1 } }),
    ),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        required: ['file'],
        properties: { file: { type: 'string', format: 'binary' } },
      },
    }),
  );

function contentOf(file: Upload | undefined): Buffer {
  if (!file) throw new BadRequestException(t('fileRequired'));
  return file.buffer;
}

const download = (content: Buffer, filename: string, type: string) =>
  new StreamableFile(content, {
    type,
    disposition: `attachment; filename="${filename}"`,
    length: content.length,
  });

// Every import is two requests with the same file: a preview that writes nothing,
// then the write itself, which runs all the checks again. The server keeps no
// uploaded file in between.
@ApiTags('data')
@Controller('data')
export class DataController {
  constructor(
    private readonly excel: ExcelService,
    private readonly backup: BackupService,
  ) {}

  /** The workbook to fill in for an import */
  @Get('excel/template')
  async template(@CurrentUserId() userId: number) {
    return download(
      await this.excel.template(userId),
      'transactions-template.xlsx',
      XLSX_MIME,
    );
  }

  /** Every transaction that matches the filter, not one page of them */
  @Get('excel/export')
  async exportExcel(
    @CurrentUserId() userId: number,
    @Query() query: ExcelExportQueryDto,
  ) {
    const { buffer, filename } = await this.excel.export(userId, query);
    return download(buffer, filename, XLSX_MIME);
  }

  /** Checks a workbook and reports what an import would do */
  @Post('excel/preview')
  @HttpCode(200)
  @FileUpload(MAX_EXCEL_BYTES)
  previewExcel(
    @CurrentUserId() userId: number,
    @Query() query: ExcelImportQueryDto,
    @UploadedFile() file?: Upload,
  ) {
    return this.excel.preview(userId, contentOf(file), query);
  }

  /** Imports the valid rows of a workbook */
  @Post('excel/import')
  @HttpCode(200)
  @FileUpload(MAX_EXCEL_BYTES)
  importExcel(
    @CurrentUserId() userId: number,
    @Query() query: ExcelImportQueryDto,
    @UploadedFile() file?: Upload,
  ) {
    return this.excel.import(userId, contentOf(file), query);
  }

  /** The refused rows of a workbook with the reason for each */
  @Post('excel/errors')
  @HttpCode(200)
  @FileUpload(MAX_EXCEL_BYTES)
  async excelErrors(
    @CurrentUserId() userId: number,
    @Query() query: ExcelImportQueryDto,
    @UploadedFile() file?: Upload,
  ) {
    return download(
      await this.excel.errorFile(userId, contentOf(file), query),
      'transactions-errors.xlsx',
      XLSX_MIME,
    );
  }

  /** All data of the user as one versioned JSON file */
  @Get('backup')
  async exportBackup(@CurrentUserId() userId: number) {
    const backup = await this.backup.export(userId);
    return download(
      Buffer.from(JSON.stringify(backup, null, 2)),
      `money-management-backup-${localToday()}-${localTime().replace(':', '')}.json`,
      'application/json',
    );
  }

  /** Validates a backup and reports what a restore would do */
  @Post('backup/preview')
  @HttpCode(200)
  @FileUpload(MAX_BACKUP_BYTES)
  previewBackup(
    @CurrentUserId() userId: number,
    @Query() query: RestoreQueryDto,
    @UploadedFile() file?: Upload,
  ) {
    const backup = this.backup.read(contentOf(file));
    return this.backup.preview(userId, backup, query.mode);
  }

  /** Restores a backup; any failure leaves the current data untouched */
  @Post('backup/restore')
  @HttpCode(200)
  @FileUpload(MAX_BACKUP_BYTES)
  restoreBackup(
    @CurrentUserId() userId: number,
    @Query() query: RestoreQueryDto,
    @UploadedFile() file?: Upload,
  ) {
    const backup = this.backup.read(contentOf(file));
    return this.backup.restore(userId, backup, query.mode);
  }
}
