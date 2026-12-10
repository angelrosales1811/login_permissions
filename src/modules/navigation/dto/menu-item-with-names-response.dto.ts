import { ApiProperty } from '@nestjs/swagger';
import { MenuItemResponseDto } from './menu-item-response.dto';

export class MenuItemWithNamesResponseDto extends MenuItemResponseDto {
  @ApiProperty()
  internal_name!: string;

  @ApiProperty()
  external_name!: string;
}
