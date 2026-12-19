import { BadRequestException } from '@nestjs/common';
import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { UserDateRangeQueryDto } from '../dto/user-date-range-query.dto';
import { applyDateRange } from './date-range.util';

type UserDateFilters = UserDateRangeQueryDto & { userId?: string };

export function resolveUserId(filters: { user_id?: string; userId?: string }): string | undefined {
  if (
    filters.user_id &&
    filters.userId &&
    filters.user_id.toLowerCase() !== filters.userId.toLowerCase()
  ) {
    throw new BadRequestException('user_id y userId deben identificar al mismo usuario');
  }
  return filters.user_id ?? filters.userId;
}

export function applyUserDateFilters<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  dateColumn: string,
  userColumn: string,
  filters: UserDateFilters
): void {
  const userId = resolveUserId(filters);
  applyDateRange(query, dateColumn, filters);
  if (userId) {
    query.andWhere(`${userColumn} = :filterUserId`, { filterUserId: userId });
  }
}
