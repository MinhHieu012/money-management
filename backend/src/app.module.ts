import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { BudgetsModule } from './budgets/budgets.module';
import { CategoriesModule } from './categories/categories.module';
import { languageMiddleware } from './common/i18n';
import { DataModule } from './data/data.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PaymentMethodsModule } from './payment-methods/payment-methods.module';
import { PrismaModule } from './prisma/prisma.module';
import { RemindersModule } from './reminders/reminders.module';
import { SettingsModule } from './settings/settings.module';
import { StatisticsModule } from './statistics/statistics.module';
import { TransactionsModule } from './transactions/transactions.module';

@Module({
  imports: [
    PrismaModule,
    SettingsModule,
    CategoriesModule,
    PaymentMethodsModule,
    TransactionsModule,
    BudgetsModule,
    StatisticsModule,
    RemindersModule,
    NotificationsModule,
    DataModule,
  ],
})
export class AppModule implements NestModule {
  // Registered here rather than with app.use(): module middleware runs after the body
  // parser, which would otherwise drop the request's language on requests with a body.
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(languageMiddleware).forRoutes('*');
  }
}
