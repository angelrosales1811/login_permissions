import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class UpdateMenuPermissionsToMenuDto {
  @ApiProperty({
    description: 'Lista completa de UUIDs de permisos para los MenuItems activos.',
    type: [String],
    example: ['d355eea1-0984-4cfd-ad34-726d2e238661'],
  })
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  permissionIds!: string[];
}
