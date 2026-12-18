import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, Matches } from 'class-validator';
import { DateRangeQueryDto } from '../../../common/dto/date-range-query.dto';

export class SessionQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-16T06:00:00.000Z',
    description: 'Instante UTC inicial inclusivo; no combinar con startDate/endDate.',
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/)
  @IsDateString({ strict: true })
  startAt?: string;

  @ApiPropertyOptional({
    example: '2026-12-17T06:00:00.000Z',
    description: 'Instante UTC final exclusivo; no combinar con startDate/endDate.',
  })
  @IsOptional()
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/)
  @IsDateString({ strict: true })
  endBefore?: string;
}
