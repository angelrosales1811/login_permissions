import { BadRequestException } from '@nestjs/common';
import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { DateRangeQueryDto } from '../dto/date-range-query.dto';

export function getDateRange(filters: DateRangeQueryDto): {
  start?: Date;
  endExclusive?: Date;
} {
  const { startDate, endDate } = filters;
  if (startDate && endDate && startDate > endDate) {
    throw new BadRequestException('startDate no puede ser posterior a endDate');
  }
  const start = startDate ? new Date(`${startDate}T00:00:00.000Z`) : undefined;
  const endExclusive = endDate ? new Date(`${endDate}T00:00:00.000Z`) : undefined;
  if (endExclusive) {
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  }
  return { start, endExclusive };
}

export function applyDateRange<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  column: string,
  filters: DateRangeQueryDto
): void {
  applyDateRangeBounds(query, column, getDateRange(filters));
}

export function applyDateRangeBounds<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  column: string,
  { start, endExclusive }: { start?: Date; endExclusive?: Date }
): void {
  if (start) {
    query.andWhere(`${column} >= :startDate`, { startDate: start });
  }
  if (endExclusive) {
    query.andWhere(`${column} < :endExclusive`, { endExclusive });
  }
}

export function rejectMixedDateFilters(filters: DateRangeQueryDto, legacyDates: unknown[]): void {
  if ((filters.startDate || filters.endDate) && legacyDates.some((value) => value != null)) {
    throw new BadRequestException('No se pueden combinar startDate/endDate con filtros anteriores');
  }
}
