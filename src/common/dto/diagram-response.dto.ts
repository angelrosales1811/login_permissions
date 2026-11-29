import { ApiProperty } from '@nestjs/swagger';

export class DiagramNodeDto {
  @ApiProperty({ example: '676ba779-7c0e-406e-bfbf-ddacee9a769c' })
  id!: string;

  @ApiProperty({ example: 'role' })
  type!: string;

  @ApiProperty({ example: 'Administrator' })
  label!: string;
}

export class DiagramEdgeDto {
  @ApiProperty({ example: '676ba779-7c0e-406e-bfbf-ddacee9a769c' })
  source!: string;

  @ApiProperty({ example: '4a0d4cda-2053-48a5-9d6c-263c57175ab5' })
  target!: string;

  @ApiProperty({ example: 'related modules' })
  label!: string;
}

export class DiagramResponseDto {
  @ApiProperty({ type: [DiagramNodeDto] })
  nodes!: DiagramNodeDto[];

  @ApiProperty({ type: [DiagramEdgeDto] })
  edges!: DiagramEdgeDto[];

  @ApiProperty({
    example:
      'graph TD\nrole_676ba779["Administrator"] -->|related modules| module_4a0d4cda["Users"]',
  })
  mermaid!: string;
}
