import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module';
import { BackupService } from './backup.service';
import { DataController } from './data.controller';
import { ExcelService } from './excel.service';

@Module({
  imports: [TransactionsModule],
  controllers: [DataController],
  providers: [ExcelService, BackupService],
})
export class DataModule {}
