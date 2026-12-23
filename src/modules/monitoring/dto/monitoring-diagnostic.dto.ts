import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { MonitoringPageQueryDto } from './monitoring-query.dto';

export enum DiagnosticCategory {
  RBAC = 'RBAC',
  NAVIGATION = 'NAVIGATION',
  COVERAGE = 'COVERAGE',
}

export enum DiagnosticSeverity {
  CRITICAL = 'CRITICAL',
  WARNING = 'WARNING',
  INFO = 'INFO',
}

export enum DiagnosticEntityType {
  ROLE = 'ROLE',
  MODULE = 'MODULE',
  MENU = 'MENU',
  RESOURCE = 'RESOURCE',
  USER = 'USER',
}

export class DiagnosticFilterDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'UUID de aplicación; excluye hallazgos sin aplicación identificable.',
  })
  @IsOptional()
  @IsUUID()
  aplication?: string;

  @ApiPropertyOptional({ enum: DiagnosticCategory })
  @IsOptional()
  @IsEnum(DiagnosticCategory)
  category?: DiagnosticCategory;

  @ApiPropertyOptional({ enum: DiagnosticSeverity })
  @IsOptional()
  @IsEnum(DiagnosticSeverity)
  severity?: DiagnosticSeverity;

  @ApiPropertyOptional({ enum: DiagnosticEntityType })
  @IsOptional()
  @IsEnum(DiagnosticEntityType)
  entityType?: DiagnosticEntityType;
}

export class DiagnosticIssuesQueryDto extends DiagnosticFilterDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}

export class DiagnosticSummaryQueryDto extends DiagnosticFilterDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 1000000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  topPage = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  topLimit = 10;
}

export class DiagnosticIssueDto {
  @ApiProperty({ example: 'RBAC_ROLE_WITHOUT_PERMISSIONS_V1:123e4567-e89b-42d3-a456-426614174000' })
  id!: string;

  @ApiProperty({ enum: DiagnosticCategory })
  category!: DiagnosticCategory;

  @ApiProperty({ enum: DiagnosticSeverity })
  severity!: DiagnosticSeverity;

  @ApiProperty({ example: 'RBAC_ROLE_WITHOUT_PERMISSIONS_V1' })
  code!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ enum: DiagnosticEntityType })
  entityType!: DiagnosticEntityType;

  @ApiProperty({ format: 'uuid' })
  entityId!: string;

  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  applicationId!: string | null;

  @ApiProperty({
    example: '22 de diciembre de 2026 a las 15:13 horas',
    description: 'Instante de observación de esta evaluación, en hora de Ciudad de México.',
  })
  observedAt!: string;

  @ApiProperty({
    enum: ['OPEN'],
    description: 'Detectado actualmente; no es un estado persistido.',
  })
  status!: 'OPEN';

  @ApiProperty({ description: 'Evidencia mínima; no contiene datos personales ni secretos.' })
  evidence!: string;

  @ApiProperty()
  recommendation!: string;
}

export class DiagnosticCategoryCountDto {
  @ApiProperty({ enum: DiagnosticCategory })
  category!: DiagnosticCategory;

  @ApiProperty()
  total!: number;
}

export class DiagnosticSummaryResponseDto {
  @ApiProperty()
  critical!: number;

  @ApiProperty()
  warnings!: number;

  @ApiProperty()
  info!: number;

  @ApiProperty({ description: 'Reglas evaluadas sin hallazgos, no entidades saludables.' })
  healthy!: number;

  @ApiProperty({ description: 'Número de reglas incluidas en la evaluación filtrada.' })
  evaluatedChecks!: number;

  @ApiProperty()
  totalIssues!: number;

  @ApiProperty({ description: 'Instante de esta evaluación en hora de Ciudad de México.' })
  lastEvaluation!: string;

  @ApiProperty({ type: [DiagnosticCategoryCountDto] })
  categories!: DiagnosticCategoryCountDto[];

  @ApiProperty({ type: [DiagnosticIssueDto] })
  topIssues!: DiagnosticIssueDto[];

  @ApiProperty()
  topPage!: number;

  @ApiProperty()
  topLimit!: number;
}

export class DiagnosticIssuesResponseDto extends MonitoringPageQueryDto {
  @ApiProperty()
  total!: number;

  @ApiProperty({ description: 'Instante de esta evaluación en hora de Ciudad de México.' })
  lastEvaluation!: string;

  @ApiProperty({ type: [DiagnosticIssueDto] })
  items!: DiagnosticIssueDto[];
}
