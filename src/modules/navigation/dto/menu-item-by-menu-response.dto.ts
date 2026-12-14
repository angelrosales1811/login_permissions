import { ApiProperty, OmitType } from '@nestjs/swagger';
import { MenuItemResponseDto } from './menu-item-response.dto';

export class MenuItemByMenuResponseDto extends OmitType(MenuItemResponseDto, [
  'internal_name',
  'nombre',
] as const) {
  @ApiProperty({ format: 'uuid', description: 'Identificador del menú.' })
  menu_id!: string;

  @ApiProperty({ description: 'Nombre visible del menú.' })
  menu_name!: string;

  @ApiProperty({ format: 'uuid', description: 'Identificador del Menu Item.' })
  menu_item_id!: string;

  @ApiProperty({ description: 'Nombre visible del Menu Item.' })
  menu_item_name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Descripción de la asociación.' })
  description!: string | null;

  @ApiProperty({ type: Number, description: 'Orden de la asociación dentro del menú.' })
  display_order!: number;

  @ApiProperty({ description: 'Estado de la asociación entre el menú y el Menu Item.' })
  declare active: boolean;
}
