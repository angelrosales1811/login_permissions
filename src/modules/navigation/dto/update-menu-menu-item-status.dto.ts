import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateMenuMenuItemStatusDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  active!: boolean;
}
