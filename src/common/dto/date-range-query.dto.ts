import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, Matches } from 'class-validator';

export class DateRangeQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01T06:00:00.000Z',
    description: 'Inicio inclusivo UTC: YYYY-MM-DD o instante ISO 8601 con Z.',
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z)?$/)
  @IsDateString({ strict: true })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-12-18T06:00:00.000Z',
    description: 'Fin UTC: día inclusivo para YYYY-MM-DD o instante exclusivo con Z.',
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z)?$/)
  @IsDateString({ strict: true })
  endDate?: string;
}
