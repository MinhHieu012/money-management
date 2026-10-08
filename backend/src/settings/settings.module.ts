import {
  Body,
  Controller,
  Get,
  Global,
  Injectable,
  Module,
  Patch,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { CurrentUserId } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

export class UpdateSettingsDto {
  /** Percentages of a budget at which a warning is raised, e.g. [70, 90, 100] */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(100, { each: true })
  budgetThresholds?: number[];
}

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: number) {
    const settings = await this.prisma.settings.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
    return {
      currency: settings.currency,
      budgetThresholds: settings.budgetThresholds.split(',').map(Number),
    };
  }

  async update(userId: number, dto: UpdateSettingsDto) {
    if (dto.budgetThresholds) {
      const budgetThresholds = [...dto.budgetThresholds]
        .sort((a, b) => a - b)
        .join(',');
      await this.prisma.settings.upsert({
        where: { userId },
        update: { budgetThresholds },
        create: { userId, budgetThresholds },
      });
    }
    return this.get(userId);
  }
}

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(@CurrentUserId() userId: number) {
    return this.settings.get(userId);
  }

  @Patch()
  update(@CurrentUserId() userId: number, @Body() dto: UpdateSettingsDto) {
    return this.settings.update(userId, dto);
  }
}

@Global()
@Module({
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
