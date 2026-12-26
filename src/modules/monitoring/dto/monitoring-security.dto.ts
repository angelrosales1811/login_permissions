import { ApiProperty } from '@nestjs/swagger';

export class MonitoringSecurityEventGroupDto {
  @ApiProperty({ example: '2026-12-18' })
  local_date!: string;

  @ApiProperty()
  severity!: string;

  @ApiProperty()
  event_type!: string;

  @ApiProperty()
  count!: number;
}

export class MonitoringLoginFailureGroupDto {
  @ApiProperty({ example: '2026-12-18' })
  local_date!: string;

  @ApiProperty({ example: '***@example.com' })
  email!: string;

  @ApiProperty({ nullable: true })
  failure_reason!: string | null;

  @ApiProperty()
  count!: number;
}

export class MonitoringRiskIndicatorDto {
  @ApiProperty()
  indicator!: string;

  @ApiProperty({ enum: ['NONE', 'LOW', 'MEDIUM', 'HIGH'] })
  level!: string;

  @ApiProperty()
  count!: number;

  @ApiProperty()
  window_seconds!: number;

  @ApiProperty({ type: Object })
  evidence!: Record<string, number>;
}

export class MonitoringSecurityResponseDto {
  @ApiProperty({ type: String, format: 'date-time' })
  generated_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_start!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  period_end!: string;

  @ApiProperty({ type: [MonitoringSecurityEventGroupDto] })
  security_events!: MonitoringSecurityEventGroupDto[];

  @ApiProperty()
  security_events_total!: number;

  @ApiProperty({ type: [MonitoringLoginFailureGroupDto] })
  login_failures!: MonitoringLoginFailureGroupDto[];

  @ApiProperty()
  login_failures_total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [MonitoringRiskIndicatorDto] })
  risk_indicators!: MonitoringRiskIndicatorDto[];
}
