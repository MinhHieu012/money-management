import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../common/current-user.decorator';
import {
  BudgetMonthQueryDto,
  CopyBudgetsDto,
  CreateBudgetDto,
  UpdateBudgetDto,
} from './budgets.dto';
import { BudgetsService } from './budgets.service';

@ApiTags('budgets')
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  /** Budgets of one month, each with spent / remaining / percent / status */
  @Get()
  findByMonth(
    @CurrentUserId() userId: number,
    @Query() query: BudgetMonthQueryDto,
  ) {
    return this.budgets.findByMonth(userId, query.month);
  }

  @Post()
  create(@CurrentUserId() userId: number, @Body() dto: CreateBudgetDto) {
    return this.budgets.create(userId, dto);
  }

  @Post('copy')
  @HttpCode(200)
  copy(@CurrentUserId() userId: number, @Body() dto: CopyBudgetsDto) {
    return this.budgets.copy(userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBudgetDto,
  ) {
    return this.budgets.update(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.budgets.remove(userId, id);
  }
}

@Module({
  controllers: [BudgetsController],
  providers: [BudgetsService],
  exports: [BudgetsService],
})
export class BudgetsModule {}
