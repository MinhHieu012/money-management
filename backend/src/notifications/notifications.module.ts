import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { BudgetsModule } from '../budgets/budgets.module';
import { BudgetsService } from '../budgets/budgets.service';
import { CurrentUserId } from '../common/current-user.decorator';
import { localTime, localToday, monthOf } from '../common/date.util';
import { toNumber } from '../common/money.util';
import { IsLocalDate, IsTime } from '../common/validators';
import { PrismaService } from '../prisma/prisma.service';
import { budgetNotifications, reminderNotifications } from './due';

export class NotificationsQueryDto {
  /** The client's local date; defaults to the server's */
  @IsOptional()
  @IsLocalDate()
  date?: string;

  /** The client's local time (HH:mm); defaults to the server's */
  @IsOptional()
  @IsTime()
  time?: string;
}

export class DismissNotificationDto {
  @IsString()
  @Length(1, 100)
  key: string;
}

/**
 * Notifications are derived on request from reminders, budgets and transactions,
 * so nothing has to run in the background. A push channel (Web Push, mobile push)
 * can later call `list` from a scheduler and deliver the same items.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly budgets: BudgetsService,
  ) {}

  async list(userId: number, date = localToday(), time = localTime()) {
    const [reminders, transactionsToday, budgets, dismissals] =
      await Promise.all([
        this.prisma.reminder.findMany({ where: { userId, enabled: true } }),
        this.prisma.transaction.count({
          where: { userId, deletedAt: null, date },
        }),
        this.budgets.findByMonth(userId, monthOf(date)),
        this.prisma.notificationDismissal.findMany({
          where: { userId },
          select: { key: true },
        }),
      ]);

    const dismissed = new Set(dismissals.map((d) => d.key));
    const all = [
      ...budgetNotifications([
        ...(budgets.overall ? [budgets.overall] : []),
        ...budgets.categories,
      ]),
      ...reminderNotifications(
        reminders.map((r) => ({
          ...r,
          amount: r.amount === null ? null : toNumber(r.amount),
        })),
        { date, time, hasTransactionToday: transactionsToday > 0 },
      ),
    ];
    return all.filter((notification) => !dismissed.has(notification.key));
  }

  async dismiss(userId: number, key: string) {
    await this.prisma.notificationDismissal.upsert({
      where: { userId_key: { userId, key } },
      update: {},
      create: { userId, key },
    });
  }
}

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** Reminders and budget alerts that are due now and have not been dismissed */
  @Get()
  list(@CurrentUserId() userId: number, @Query() query: NotificationsQueryDto) {
    return this.notifications.list(userId, query.date, query.time);
  }

  @Post('dismiss')
  @HttpCode(204)
  dismiss(
    @CurrentUserId() userId: number,
    @Body() dto: DismissNotificationDto,
  ) {
    return this.notifications.dismiss(userId, dto.key);
  }
}

@Module({
  imports: [BudgetsModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
