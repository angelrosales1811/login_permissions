import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateMenuItemDto {
  @ApiProperty({ example: 'f5015b9e-41d3-4e06-b900-4d1183eb6ba5' })
  @IsUUID()
  module_id!: string;

  @ApiProperty({ example: 'menu_item_portfolio_e_home', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  internal_name!: string;

  @ApiProperty({ example: 'Inicio', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  external_name!: string;

  @ApiPropertyOptional({ example: '/' })
  @IsString()
  @IsOptional()
  route?: string;

  @ApiPropertyOptional({ example: 'home' })
  @IsString()
  @IsOptional()
  icon?: string;

  @ApiProperty({ example: '4dedef44-9b8f-488d-8c10-f6c296d9025b' })
  @IsUUID()
  application_id!: string;
}
