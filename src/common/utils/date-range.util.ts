import { BadRequestException } from '@nestjs/common';
import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { DateRangeQueryDto } from '../dto/date-range-query.dto';

export function getDateRange(filters: DateRangeQueryDto): {
  start?: Date;
  endExclusive?: Date;
} {
  const { startDate, endDate } = filters;
  const start = startDate
    ? new Date(startDate.length === 10 ? `${startDate}T00:00:00.000Z` : startDate)
    : undefined;
  const endExclusive = endDate
    ? new Date(endDate.length === 10 ? `${endDate}T00:00:00.000Z` : endDate)
    : undefined;
  if (
    (start && !Number.isFinite(start.getTime())) ||
    (endExclusive && !Number.isFinite(endExclusive.getTime()))
  ) {
    throw new BadRequestException('Fechas UTC inválidas');
  }
  if (endExclusive && endDate?.length === 10) {
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  }
  if (start && endExclusive && start >= endExclusive) {
    throw new BadRequestException(
      'startDate no puede ser posterior a endDate ni igual a un fin exclusivo'
    );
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
