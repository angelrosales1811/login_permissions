import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { DateRangeQueryDto } from '../../../common/dto/date-range-query.dto';

export class SessionQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Identificador de la aplicación.' })
  @IsOptional()
  @IsUUID()
  application_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identificador del usuario. En /sessions/me solo se consultan sesiones del usuario autenticado.',
  })
  @IsOptional()
  @IsUUID()
  user_id?: string;
}
