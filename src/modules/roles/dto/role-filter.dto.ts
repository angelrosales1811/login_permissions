import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { CatalogFilterDto } from '../../../common/dto/catalog-filter.dto';

export class RoleFilterDto extends CatalogFilterDto {
  @ApiPropertyOptional({
    description: 'Filtra roles por su aplicación propietaria.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  applicationId?: string;

  @ApiPropertyOptional({
    description: 'Busca por nombre interno o visible del rol.',
    example: 'administrador',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  search?: string;
}
