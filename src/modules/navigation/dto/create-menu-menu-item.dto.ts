import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID, Min } from 'class-validator';

export class CreateMenuMenuItemDto {
  @ApiProperty({
    format: 'uuid',
    description: 'UUID del menú',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID()
  menu_id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'UUID del elemento que se asociará al menú',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @IsUUID()
  menu_item_id!: string;

  @ApiProperty({
    required: false,
    example: 1,
    minimum: 0,
    description: 'Orden dentro del menú; si se omite, se asigna al final',
  })
  @IsInt()
  @Min(0)
  @IsOptional()
  display_order?: number;
}
