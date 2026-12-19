import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { DateRangeQueryDto } from './date-range-query.dto';

export class UserIdQueryDto {
  @ApiPropertyOptional({
    example: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
    description: 'UUID del usuario asociado al evento.',
  })
  @IsOptional()
  @IsUUID()
  user_id?: string;
}

export class UserDateRangeQueryDto extends IntersectionType(DateRangeQueryDto, UserIdQueryDto) {}
