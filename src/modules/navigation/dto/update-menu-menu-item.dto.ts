import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpdateMenuMenuItemDto {
  @ApiPropertyOptional({ example: 2, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  display_order?: number;

  @ApiPropertyOptional({
    maxLength: 500,
    description: 'Snapshot descriptivo visual; no se usa como identidad ni regla de negocio.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
