import { ApiProperty } from '@nestjs/swagger';
import { MenuItemResponseDto } from './menu-item-response.dto';

export class MenuItemWithNamesResponseDto extends MenuItemResponseDto {
  @ApiProperty({ description: 'Nombre interno del Menu Item.' })
  internal_name_item!: string;

  @ApiProperty({ description: 'Nombre visible del Menu Item.' })
  external_name_item!: string;
}
