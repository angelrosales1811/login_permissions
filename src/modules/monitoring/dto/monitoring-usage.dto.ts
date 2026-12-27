import { ApiProperty } from '@nestjs/swagger';

export class MonitoringUsageIpDto {
  @ApiProperty({ description: 'IP agregada a su prefijo de red; el host no se expone.' })
  ip!: string;

  @ApiProperty()
  session_count!: number;
}

export class MonitoringUsageUserDto {
  @ApiProperty({ format: 'uuid' })
  user_id!: string;

  @ApiProperty({ nullable: true })
  display_name!: string | null;

  @ApiProperty()
  session_count!: number;

  @ApiProperty({ type: [MonitoringUsageIpDto] })
  ips!: MonitoringUsageIpDto[];
}

export class MonitoringUsageUserResponseDto {
  @ApiProperty({ type: String, format: 'date-time' })
  generated_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_start!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_end!: string;

  @ApiProperty()
  total_sessions_period!: number;

  @ApiProperty()
  total_users!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [MonitoringUsageUserDto] })
  items!: MonitoringUsageUserDto[];
}

export class MonitoringUsageCatalogItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  external_name!: string;

  @ApiProperty()
  internal_name!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  application_id!: string | null;

  @ApiProperty()
  usage_count!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  last_used_at!: string | null;
}

export class MonitoringUsageCatalogCategoryDto {
  @ApiProperty()
  category!: string;

  @ApiProperty()
  metric!: string;

  @ApiProperty({ enum: ['DATA', 'NO_USAGE_DATA'] })
  status!: string;

  @ApiProperty()
  total_items!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [MonitoringUsageCatalogItemDto] })
  items!: MonitoringUsageCatalogItemDto[];
}

export class MonitoringUsageCatalogsResponseDto {
  @ApiProperty({ type: String, format: 'date-time' })
  generated_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_start!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_end!: string;

  @ApiProperty({
    description: 'Los conteos incluyen únicamente eventos ya procesados por el lote.',
  })
  coverage!: string;

  @ApiProperty({ type: [MonitoringUsageCatalogCategoryDto] })
  categories!: MonitoringUsageCatalogCategoryDto[];
}

export class MonitoringUsageSeriesPointDto {
  @ApiProperty({ type: String, format: 'date-time' })
  period_start!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_end!: string;

  @ApiProperty({ enum: ['hour', 'day', 'week'] })
  granularity!: string;

  @ApiProperty()
  session_count!: number;
}

export class MonitoringUsageSeriesResponseDto {
  @ApiProperty({ type: String, format: 'date-time' })
  generated_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_start!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_end!: string;

  @ApiProperty({ enum: ['hour', 'day', 'week'] })
  granularity!: string;

  @ApiProperty({ type: [MonitoringUsageSeriesPointDto] })
  items!: MonitoringUsageSeriesPointDto[];
}

export class MonitoringUsageApiActivityItemDto {
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'Null indica aplicación no atribuida.',
  })
  application_id!: string | null;

  @ApiProperty({ description: 'Recurso API; monitoring y unclassified se presentan por separado.' })
  resource!: string;

  @ApiProperty()
  request_count!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  last_used_at!: string;
}

export class MonitoringUsageApiActivityResponseDto {
  @ApiProperty()
  metric!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_start!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_end!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  last_processed_at!: string | null;

  @ApiProperty({
    description:
      'El primer recorrido de conciliación terminó; no garantiza ausencia de eventos tardíos.',
  })
  initial_reconciliation_complete!: boolean;

  @ApiProperty({ description: 'El cursor principal alcanzó el ID máximo visible al consultar.' })
  forward_caught_up!: boolean;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total_items!: number;

  @ApiProperty({ type: [MonitoringUsageApiActivityItemDto] })
  items!: MonitoringUsageApiActivityItemDto[];
}

export class MonitoringUsageResponseDto {
  @ApiProperty({ type: MonitoringUsageUserResponseDto })
  top_users!: MonitoringUsageUserResponseDto;

  @ApiProperty({ type: MonitoringUsageCatalogsResponseDto })
  top_catalogs!: MonitoringUsageCatalogsResponseDto;

  @ApiProperty({ type: MonitoringUsageSeriesResponseDto })
  session_series!: MonitoringUsageSeriesResponseDto;

  @ApiProperty({ type: MonitoringUsageApiActivityResponseDto })
  api_activity!: MonitoringUsageApiActivityResponseDto;
}
