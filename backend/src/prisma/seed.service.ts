import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DEFAULT_USER_ID } from '../common/constants';
import { PrismaService } from './prisma.service';

const EXPENSE_CATEGORIES = [
  ['Ăn uống', '🍜', '#F97316'],
  ['Đi lại', '🚗', '#3B82F6'],
  ['Nhà ở', '🏠', '#8B5CF6'],
  ['Mua sắm', '🛍️', '#EC4899'],
  ['Sức khỏe', '💊', '#EF4444'],
  ['Giải trí', '🎮', '#14B8A6'],
  ['Giáo dục', '📚', '#EAB308'],
  ['Tiết kiệm / đầu tư', '💰', '#22C55E'],
  ['Khác', '📦', '#64748B'],
];

const INCOME_CATEGORIES = [
  ['Lương', '💼', '#22C55E'],
  ['Thưởng', '🎁', '#EAB308'],
  ['Đầu tư', '📈', '#3B82F6'],
  ['Thu nhập khác', '💵', '#64748B'],
];

const PAYMENT_METHODS = [
  ['Tiền mặt', '💵'],
  ['Ngân hàng', '🏦'],
  ['Ví điện tử', '📱'],
  ['Thẻ', '💳'],
  ['Khác', '🔖'],
];

/** Creates the local user and its default data the first time the API starts on an empty database. */
@Injectable()
export class SeedService implements OnModuleInit {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    if ((await this.prisma.user.count()) > 0) return;

    const category = (type: string) => (row: string[]) => ({
      name: row[0],
      icon: row[1],
      color: row[2],
      type,
    });

    await this.prisma.user.create({
      data: {
        id: DEFAULT_USER_ID,
        name: 'Local user',
        settings: { create: {} },
        categories: {
          create: [
            ...EXPENSE_CATEGORIES.map(category('EXPENSE')),
            ...INCOME_CATEGORIES.map(category('INCOME')),
          ],
        },
        paymentMethods: {
          create: PAYMENT_METHODS.map(([name, icon]) => ({ name, icon })),
        },
        reminders: {
          create: {
            type: 'DAILY',
            title: 'Nhắc bạn nhập chi tiêu hôm nay',
            time: '21:00',
          },
        },
      },
    });
    this.logger.log('Seeded default user, categories and payment methods');
  }
}
