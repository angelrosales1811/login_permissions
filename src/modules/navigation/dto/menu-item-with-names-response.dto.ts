import { ApiProperty } from '@nestjs/swagger';
import { MenuItemResponseDto } from './menu-item-response.dto';

export class MenuItemWithNamesResponseDto extends MenuItemResponseDto {
  @ApiProperty({ description: 'Estado de la asociación entre el menú y el Menu Item.' })
  declare active: boolean;
}
