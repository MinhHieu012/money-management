import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags, OmitType, PartialType } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { MAX_AMOUNT, REMINDER_TYPES } from '../common/constants';
import type { ReminderType } from '../common/constants';
import { CurrentUserId } from '../common/current-user.decorator';
import { toNumber } from '../common/money.util';
import { IsTime } from '../common/validators';
import { PrismaService } from '../prisma/prisma.service';

export class CreateReminderDto {
  /** DAILY needs `time`; RECURRING_PAYMENT needs `amount` and `dayOfMonth` */
  @IsIn(REMINDER_TYPES)
  type: ReminderType;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 100)
  title: string;

  /** HH:mm at which a DAILY reminder becomes due */
  @IsOptional()
  @IsTime()
  time?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  amount?: number | null;

  /** 1-31; months with fewer days use their last day */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number | null;

  /** Expense category suggested when the payment is recorded */
  @IsOptional()
  @IsInt()
  categoryId?: number | null;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateReminderDto extends PartialType(
  OmitType(CreateReminderDto, ['type'] as const),
) {}

const include = {
  category: { select: { id: true, name: true, icon: true, color: true } },
} satisfies Prisma.ReminderInclude;

type ReminderWithCategory = Prisma.ReminderGetPayload<{
  include: typeof include;
}>;

function toDto(reminder: ReminderWithCategory) {
  return {
    id: reminder.id,
    type: reminder.type,
    title: reminder.title,
    time: reminder.time,
    amount: reminder.amount === null ? null : toNumber(reminder.amount),
    dayOfMonth: reminder.dayOfMonth,
    category: reminder.category,
    enabled: reminder.enabled,
  };
}

@Injectable()
export class RemindersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: number) {
    const reminders = await this.prisma.reminder.findMany({
      where: { userId },
      include,
      orderBy: { id: 'asc' },
    });
    return reminders.map(toDto);
  }

  async create(userId: number, dto: CreateReminderDto) {
    const data = await this.normalize(userId, dto.type, dto);
    return toDto(
      await this.prisma.reminder.create({
        data: { ...data, userId, type: dto.type, title: dto.title },
        include,
      }),
    );
  }

  async update(userId: number, id: number, dto: UpdateReminderDto) {
    const current = await this.prisma.reminder.findFirst({
      where: { id, userId },
    });
    if (!current) throw new NotFoundException('Không tìm thấy nhắc nhở');

    const data = await this.normalize(userId, current.type as ReminderType, {
      time: dto.time === undefined ? current.time : dto.time,
      amount:
        dto.amount === undefined
          ? current.amount === null
            ? null
            : toNumber(current.amount)
          : dto.amount,
      dayOfMonth:
        dto.dayOfMonth === undefined ? current.dayOfMonth : dto.dayOfMonth,
      categoryId:
        dto.categoryId === undefined ? current.categoryId : dto.categoryId,
      enabled: dto.enabled ?? current.enabled,
    });
    return toDto(
      await this.prisma.reminder.update({
        where: { id },
        data: { ...data, title: dto.title },
        include,
      }),
    );
  }

  async remove(userId: number, id: number) {
    const { count } = await this.prisma.reminder.deleteMany({
      where: { id, userId },
    });
    if (count === 0) throw new NotFoundException('Không tìm thấy nhắc nhở');
  }

  /** Checks the fields each reminder type requires and drops the ones it does not use. */
  private async normalize(
    userId: number,
    type: ReminderType,
    fields: Pick<
      CreateReminderDto,
      'time' | 'amount' | 'dayOfMonth' | 'categoryId' | 'enabled'
    >,
  ) {
    if (type === 'DAILY') {
      if (!fields.time) {
        throw new BadRequestException('Nhắc nhở hằng ngày cần có giờ nhắc');
      }
      return {
        time: fields.time,
        amount: null,
        dayOfMonth: null,
        categoryId: null,
        enabled: fields.enabled,
      };
    }

    if (!fields.amount || !fields.dayOfMonth) {
      throw new BadRequestException(
        'Khoản thanh toán định kỳ cần có số tiền và ngày trong tháng',
      );
    }
    if (fields.categoryId != null) {
      const category = await this.prisma.category.findFirst({
        where: { id: fields.categoryId, userId, type: 'EXPENSE' },
      });
      if (!category) {
        throw new BadRequestException('Danh mục chi tiêu không tồn tại');
      }
    }
    return {
      time: null,
      amount: BigInt(fields.amount),
      dayOfMonth: fields.dayOfMonth,
      categoryId: fields.categoryId ?? null,
      enabled: fields.enabled,
    };
  }
}

@ApiTags('reminders')
@Controller('reminders')
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Get()
  findAll(@CurrentUserId() userId: number) {
    return this.reminders.findAll(userId);
  }

  @Post()
  create(@CurrentUserId() userId: number, @Body() dto: CreateReminderDto) {
    return this.reminders.create(userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateReminderDto,
  ) {
    return this.reminders.update(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.reminders.remove(userId, id);
  }
}

@Module({
  controllers: [RemindersController],
  providers: [RemindersService],
})
export class RemindersModule {}
