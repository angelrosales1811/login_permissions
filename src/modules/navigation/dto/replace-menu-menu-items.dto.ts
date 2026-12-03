import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsInt, IsUUID, Min, ValidateNested } from 'class-validator';

export class ReplaceMenuMenuItemEntryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  menu_item_id!: string;

  @ApiProperty({ example: 1, minimum: 0 })
  @IsInt()
  @Min(0)
  display_order!: number;
}

export class ReplaceMenuMenuItemsDto {
  @ApiProperty({
    type: [ReplaceMenuMenuItemEntryDto],
    description: 'Conjunto completo de elementos y su orden dentro del menú.',
  })
  @IsArray()
  @ArrayUnique((entry: ReplaceMenuMenuItemEntryDto) => entry.menu_item_id)
  @ValidateNested({ each: true })
  @Type(() => ReplaceMenuMenuItemEntryDto)
  items!: ReplaceMenuMenuItemEntryDto[];
}
