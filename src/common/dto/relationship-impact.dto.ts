import { ApiProperty } from '@nestjs/swagger';

export class AffectedRelationshipDto {
  @ApiProperty({ example: 'user_role' })
  relation_type!: string;

  @ApiProperty({
    type: [String],
    example: [
      '676ba779-7c0e-406e-bfbf-ddacee9a769c',
      'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
    ],
  })
  entity_ids!: string[];

  @ApiProperty({
    example: 'deactivate',
    enum: ['add', 'deactivate', 'update'],
  })
  action!: 'add' | 'deactivate' | 'update';
}

export class RelationshipImpactResponseDto {
  @ApiProperty({ example: 23 })
  current!: number;

  @ApiProperty({ example: 17 })
  incoming!: number;

  @ApiProperty({ example: 4 })
  toAdd!: number;

  @ApiProperty({ example: 13 })
  toKeep!: number;

  @ApiProperty({ example: 10 })
  toDeactivate!: number;

  @ApiProperty({
    type: [String],
    example: ['La operación desactivará 10 relaciones existentes.'],
  })
  warnings!: string[];

  @ApiProperty({ type: [AffectedRelationshipDto] })
  affectedEntities!: AffectedRelationshipDto[];
}
