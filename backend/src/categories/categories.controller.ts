import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../common/current-user.decorator';
import {
  CreateCategoryDto,
  DeleteCategoryQueryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './categories.dto';
import { CategoriesService } from './categories.service';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  findAll(
    @CurrentUserId() userId: number,
    @Query() query: ListCategoriesQueryDto,
  ) {
    return this.categories.findAll(userId, query);
  }

  @Post()
  create(@CurrentUserId() userId: number, @Body() dto: CreateCategoryDto) {
    return this.categories.create(userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categories.update(userId, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.categories.setArchived(userId, id, true);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.categories.setArchived(userId, id, false);
  }

  /** Responds 409 with `transactionCount` when the category still has transactions and no `reassignTo` is given. */
  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: DeleteCategoryQueryDto,
  ) {
    return this.categories.remove(userId, id, query.reassignTo);
  }
}
