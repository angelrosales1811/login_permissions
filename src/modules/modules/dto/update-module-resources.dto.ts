import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID } from 'class-validator';

export class UpdateModuleResourcesDto {
  @ApiProperty({
    type: [String],
    description:
      'Estado final de recursos del módulo para la operación PUT; los omitidos se desactivan lógicamente.',
    example: ['08edb391-5051-48bc-b876-94dff41ce6ee'],
  })
  @IsArray()
  @IsUUID('4', { each: true })
  resourceIds!: string[];
}
