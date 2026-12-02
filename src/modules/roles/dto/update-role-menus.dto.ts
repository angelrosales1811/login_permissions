import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID } from 'class-validator';

export class UpdateRoleMenusDto {
  @ApiProperty({
    type: [String],
    description: 'Lista completa de UUIDs de menús activos que quedarán asociados al rol.',
  })
  @IsArray()
  @IsUUID('4', { each: true })
  menuIds!: string[];
}
