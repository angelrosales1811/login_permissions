import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { UserDateRangeQueryDto } from '../../../common/dto/user-date-range-query.dto';

export class NavigationExportQueryDto extends UserDateRangeQueryDto {
  @ApiPropertyOptional({
    enum: ['json', 'csv'],
    default: 'json',
  })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: 'json' | 'csv' = 'json';
}
