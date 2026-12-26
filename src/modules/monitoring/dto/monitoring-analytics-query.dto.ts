import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';

const DATE_FILTER_PATTERN =
  /^(?!0000)\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z)?$/;

export class MonitoringAnalyticsQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description:
      'Inicio inclusivo. YYYY-MM-DD se interpreta como medianoche de America/Mexico_City; ISO con Z se interpreta en UTC.',
  })
  @IsOptional()
  @Matches(DATE_FILTER_PATTERN)
  @IsDateString({ strict: true })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-12-18',
    description:
      'Fin inclusivo para YYYY-MM-DD en America/Mexico_City; un instante ISO con Z es límite exclusivo UTC. Omitido: hora actual del servidor.',
  })
  @IsOptional()
  @Matches(DATE_FILTER_PATTERN)
  @IsDateString({ strict: true })
  endDate?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  application_id?: string;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 365 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days = 30;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page = 1;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}
