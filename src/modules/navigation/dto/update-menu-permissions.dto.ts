import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID } from 'class-validator';

export class UpdateMenuPermissionsDto {
  @ApiProperty({
    type: [String],
    description:
      'Estado final de permisos de un MenuItem; los permisos omitidos se desactivan lógicamente.',
    example: ['d355eea1-0984-4cfd-ad34-726d2e238661'],
  })
  @IsArray()
  @IsUUID('4', { each: true })
  permission_ids!: string[];
}
