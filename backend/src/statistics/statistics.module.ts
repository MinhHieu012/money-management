import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../common/current-user.decorator';
import {
  CategoryStatsQueryDto,
  RangeQueryDto,
  TimeseriesQueryDto,
} from './statistics.dto';
import { StatisticsService } from './statistics.service';

// Every endpoint takes a plain date range, so any client (web dashboard, statistics
// page, a future mobile app) composes the views it needs from the same three calls.
@ApiTags('statistics')
@Controller('statistics')
export class StatisticsController {
  constructor(private readonly statistics: StatisticsService) {}

  /** Income, expense, balance and the change versus the previous period */
  @Get('summary')
  summary(@CurrentUserId() userId: number, @Query() query: RangeQueryDto) {
    return this.statistics.summary(userId, query.from, query.to);
  }

  /** Totals per category with percentages, largest first */
  @Get('categories')
  byCategory(
    @CurrentUserId() userId: number,
    @Query() query: CategoryStatsQueryDto,
  ) {
    return this.statistics.byCategory(userId, query.from, query.to, query.type);
  }

  /** Income and expense per day or month */
  @Get('timeseries')
  timeseries(
    @CurrentUserId() userId: number,
    @Query() query: TimeseriesQueryDto,
  ) {
    return this.statistics.timeseries(
      userId,
      query.from,
      query.to,
      query.granularity,
    );
  }
}

@Module({
  controllers: [StatisticsController],
  providers: [StatisticsService],
})
export class StatisticsModule {}
