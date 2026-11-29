import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AssignModuleResourceDto {
  @ApiProperty({
    description: 'UUID del recurso que se asignará al módulo.',
    example: '08edb391-5051-48bc-b876-94dff41ce6ee',
  })
  @IsUUID()
  resourceId!: string;
}
