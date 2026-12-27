import { ApiProperty } from '@nestjs/swagger';

export class MonitoringHealthCatalogIssueDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true })
  external_name!: string | null;

  @ApiProperty({ nullable: true })
  internal_name!: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  application_id!: string | null;

  @ApiProperty()
  type!: string;

  @ApiProperty({ enum: ['INACTIVE', 'ORPHANED'] })
  reason!: string;
}

export class MonitoringHealthRelationEndpointDto {
  @ApiProperty()
  entity_type!: string;

  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true })
  name!: string | null;
}

export class MonitoringHealthRelationIssueDto {
  @ApiProperty({ format: 'uuid' })
  relation_id!: string;

  @ApiProperty()
  type!: string;

  @ApiProperty({ example: false })
  active!: boolean;

  @ApiProperty({ format: 'uuid', nullable: true })
  application_id!: string | null;

  @ApiProperty({ type: [MonitoringHealthRelationEndpointDto] })
  endpoints!: MonitoringHealthRelationEndpointDto[];
}

export class MonitoringHealthUserIssueDto {
  @ApiProperty({ format: 'uuid' })
  user_id!: string;

  @ApiProperty({ nullable: true })
  display_name!: string | null;

  @ApiProperty()
  type!: string;

  @ApiProperty()
  reason!: string;

  @ApiProperty()
  active!: boolean;
}

export class MonitoringHealthCatalogTypeSummaryDto {
  @ApiProperty()
  type!: string;

  @ApiProperty({ description: 'Total de registros del catálogo, incluidos activos e inactivos.' })
  total!: number;

  @ApiProperty()
  inactive!: number;

  @ApiProperty()
  orphaned!: number;
}

export class MonitoringHealthApplicationSummaryDto {
  @ApiProperty({ format: 'uuid', nullable: true })
  application_id!: string | null;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  inactive!: number;

  @ApiProperty()
  orphaned!: number;
}

export class MonitoringHealthResponseDto {
  @ApiProperty({ type: String, format: 'date-time' })
  generated_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_start!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_end!: string;

  @ApiProperty()
  application_id!: string | null;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  catalogs_total!: number;

  @ApiProperty({ type: [MonitoringHealthCatalogTypeSummaryDto] })
  catalogs_by_type!: MonitoringHealthCatalogTypeSummaryDto[];

  @ApiProperty({ type: [MonitoringHealthApplicationSummaryDto] })
  catalogs_by_application!: MonitoringHealthApplicationSummaryDto[];

  @ApiProperty({ type: [MonitoringHealthCatalogIssueDto] })
  catalog_issues!: MonitoringHealthCatalogIssueDto[];

  @ApiProperty()
  relations_total!: number;

  @ApiProperty({ type: [MonitoringHealthRelationIssueDto] })
  inactive_relations!: MonitoringHealthRelationIssueDto[];

  @ApiProperty({
    description: 'Usuarios únicos relacionados con un rol de la aplicación solicitada.',
  })
  total_user!: number;

  @ApiProperty()
  users_without_roles_total!: number;

  @ApiProperty()
  inactive_users_total!: number;

  @ApiProperty()
  users_without_sessions_total!: number;

  @ApiProperty({ type: [MonitoringHealthUserIssueDto] })
  user_issues!: MonitoringHealthUserIssueDto[];
}
