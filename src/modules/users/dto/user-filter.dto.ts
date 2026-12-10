import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString } from 'class-validator';
import { CatalogFilterDto } from '../../../common/dto/catalog-filter.dto';

export class UserFilterDto extends CatalogFilterDto {
  @ApiPropertyOptional({
    description: 'Busca por correo electrónico o nombre completo.',
    example: 'usuario@example.com',
  })
  @IsOptional()
  @Transform(({ value }): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  search?: string;
}
