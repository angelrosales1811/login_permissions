import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AssignMenuPermissionToMenuDto {
  @ApiProperty({
    description: 'UUID del permiso que se asociará a todos los MenuItems activos del menú.',
    example: 'd355eea1-0984-4cfd-ad34-726d2e238661',
  })
  @IsUUID('4')
  permissionId!: string;
}
