import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

// Payment methods are rows owned by the user, so letting users manage their own
// later only needs POST/PATCH/DELETE here. The MVP ships the seeded defaults.
@ApiTags('payment-methods')
@Controller('payment-methods')
export class PaymentMethodsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  findAll(@CurrentUserId() userId: number) {
    return this.prisma.paymentMethod.findMany({
      where: { userId, archivedAt: null },
      select: { id: true, name: true, icon: true },
      orderBy: { id: 'asc' },
    });
  }
}

@Module({ controllers: [PaymentMethodsController] })
export class PaymentMethodsModule {}
