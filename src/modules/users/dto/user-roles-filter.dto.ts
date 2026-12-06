import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { CatalogFilterDto } from '../../../common/dto/catalog-filter.dto';

export class UserRolesFilterDto extends CatalogFilterDto {
  @ApiPropertyOptional({
    description: 'Filtra las asignaciones por la aplicación propietaria del rol.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  applicationId?: string;
}
