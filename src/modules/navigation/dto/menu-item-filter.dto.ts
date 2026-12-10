import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { CatalogFilterDto } from '../../../common/dto/catalog-filter.dto';

export class MenuItemFilterDto extends CatalogFilterDto {
  @ApiPropertyOptional({
    description: 'Filtra Menu Items por su aplicación propietaria.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  applicationId?: string;

  @ApiPropertyOptional({
    description: 'Busca por nombre interno o visible del Menu Item.',
    example: 'inicio',
  })
  @IsOptional()
  @Transform(({ value }): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  search?: string;
}
