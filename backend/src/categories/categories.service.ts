import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Category } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './categories.dto';

function toDto(category: Category) {
  return {
    id: category.id,
    name: category.name,
    type: category.type,
    icon: category.icon,
    color: category.color,
    archived: category.archivedAt !== null,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: number, query: ListCategoriesQueryDto) {
    const categories = await this.prisma.category.findMany({
      where: {
        userId,
        type: query.type,
        archivedAt: query.includeArchived ? undefined : null,
      },
      orderBy: { id: 'asc' },
    });
    return categories.map(toDto);
  }

  async create(userId: number, dto: CreateCategoryDto) {
    return toDto(
      await this.prisma.category.create({ data: { ...dto, userId } }),
    );
  }

  async update(userId: number, id: number, dto: UpdateCategoryDto) {
    await this.getOwned(userId, id);
    return toDto(
      await this.prisma.category.update({ where: { id }, data: dto }),
    );
  }

  async setArchived(userId: number, id: number, archived: boolean) {
    await this.getOwned(userId, id);
    return toDto(
      await this.prisma.category.update({
        where: { id },
        data: { archivedAt: archived ? new Date() : null },
      }),
    );
  }

  /**
   * A category that still has transactions is never deleted silently: the caller
   * either archives it or passes `reassignTo` to move the transactions first.
   */
  async remove(userId: number, id: number, reassignTo?: number) {
    const category = await this.getOwned(userId, id);
    const transactionCount = await this.prisma.transaction.count({
      where: { categoryId: id, deletedAt: null },
    });

    if (transactionCount > 0 && reassignTo === undefined) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        message: `Danh mục đang có ${transactionCount} giao dịch. Hãy lưu trữ danh mục hoặc chuyển giao dịch sang danh mục khác trước khi xóa.`,
        transactionCount,
      });
    }

    if (reassignTo !== undefined) {
      const target = await this.getOwned(userId, reassignTo);
      if (
        target.id === id ||
        target.type !== category.type ||
        target.archivedAt
      ) {
        throw new BadRequestException(
          'Danh mục nhận giao dịch phải cùng loại, đang hoạt động và khác danh mục bị xóa',
        );
      }
    }

    await this.prisma.$transaction([
      reassignTo !== undefined
        ? this.prisma.transaction.updateMany({
            where: { categoryId: id },
            data: { categoryId: reassignTo },
          })
        : // Only soft-deleted transactions can be left here; they go with the category.
          this.prisma.transaction.deleteMany({ where: { categoryId: id } }),
      this.prisma.category.delete({ where: { id } }),
    ]);
  }

  private async getOwned(userId: number, id: number) {
    const category = await this.prisma.category.findFirst({
      where: { id, userId },
    });
    if (!category) throw new NotFoundException('Không tìm thấy danh mục');
    return category;
  }
}
