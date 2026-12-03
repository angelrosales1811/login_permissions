import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Min } from 'class-validator';

export class CreateMenuMenuItemDto {
  @ApiProperty({ format: 'uuid', description: 'UUID del elemento que se asociará al menú' })
  @IsUUID()
  menu_item_id!: string;

  @ApiProperty({ example: 1, minimum: 0, description: 'Orden de visualización dentro del menú' })
  @IsInt()
  @Min(0)
  display_order!: number;
}
