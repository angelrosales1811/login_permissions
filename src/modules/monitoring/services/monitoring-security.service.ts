import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { MonitoringAnalyticsQueryDto } from '../dto/monitoring-analytics-query.dto';
import {
  MonitoringLoginFailureGroupDto,
  MonitoringRiskIndicatorDto,
  MonitoringSecurityEventGroupDto,
  MonitoringSecurityResponseDto,
} from '../dto/monitoring-security.dto';
import { getMonitoringAnalyticsRange } from '../monitoring-analytics.util';

interface PagedRaw<T> {
  total: number | string;
  items: T[];
}

interface SecurityRiskRaw {
  brute_force_windows: number | string;
  max_brute_force_count: number | string;
  brute_force_events: number | string;
  stuffing_windows: number | string;
  max_accounts_per_ip: number | string;
  token_windows: number | string;
  max_token_events: number | string;
  known_token_events: number | string;
  refresh_token_reuse_events: number | string;
}

type SecurityEventRaw = MonitoringSecurityEventGroupDto;

type LoginFailureRaw = MonitoringLoginFailureGroupDto;

interface RiskConfig {
  bruteForceThreshold: number;
  stuffingThreshold: number;
  tokenThreshold: number;
  windowSeconds: number;
  tokenWindowSeconds: number;
}

@Injectable()
export class MonitoringSecurityService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService
  ) {}

  async getSecurity(query: MonitoringAnalyticsQueryDto): Promise<MonitoringSecurityResponseDto> {
    const range = getMonitoringAnalyticsRange(query);
    const config = this.getRiskConfig();
    const page = query.page;
    const limit = query.limit;
    const offset = (page - 1) * limit;
    const applicationId = query.application_id ?? null;

    const [eventRows, loginRows, riskRows] = await Promise.all([
      this.dataSource.query<PagedRaw<SecurityEventRaw>[]>(
        `WITH grouped_events AS (
          SELECT (event.occurred_at AT TIME ZONE 'America/Mexico_City')::date::text
              AS local_date,
            event.severity, event.action AS event_type, COUNT(*)::int AS count
          FROM security.security_events event
          WHERE event.occurred_at >= $1 AND event.occurred_at < $2
            AND ($3::uuid IS NULL OR event.application_id IS NULL OR event.application_id = $3)
          GROUP BY (event.occurred_at AT TIME ZONE 'America/Mexico_City')::date,
            event.severity, event.action
        )
        SELECT
          (SELECT COUNT(*)::int FROM grouped_events) AS total,
          COALESCE((SELECT jsonb_agg(to_jsonb(page_rows)) FROM (
            SELECT local_date, severity, event_type, count
            FROM grouped_events
            ORDER BY local_date, severity, event_type
            LIMIT $4 OFFSET $5
          ) page_rows), '[]'::jsonb) AS items`,
        [range.start, range.endExclusive, applicationId, limit, offset]
      ),
      this.dataSource.query<PagedRaw<LoginFailureRaw>[]>(
        `WITH attempts AS (
          SELECT attempted_at, email, failure_reason
          FROM security.login_attempts
          WHERE success IS FALSE AND attempted_at >= $1 AND attempted_at < $2
            AND ($3::uuid IS NULL OR application_id IS NULL OR application_id = $3)
          UNION ALL
          SELECT attempted_at, email, failure_reason
          FROM security.unattributed_login_attempts
          WHERE success IS FALSE AND attempted_at >= $1 AND attempted_at < $2
        ),
        grouped_failures AS (
          SELECT (attempted_at AT TIME ZONE 'America/Mexico_City')::date::text AS local_date,
            CASE WHEN POSITION('@' IN COALESCE(email, '')) > 1
              THEN '***@' || SPLIT_PART(LOWER(email), '@', 2)
              ELSE '***'
            END AS email,
            failure_reason, COUNT(*)::int AS count
          FROM attempts
          GROUP BY (attempted_at AT TIME ZONE 'America/Mexico_City')::date,
            CASE WHEN POSITION('@' IN COALESCE(email, '')) > 1
              THEN '***@' || SPLIT_PART(LOWER(email), '@', 2)
              ELSE '***'
            END,
            failure_reason
        )
        SELECT
          (SELECT COUNT(*)::int FROM grouped_failures) AS total,
          COALESCE((SELECT jsonb_agg(to_jsonb(page_rows)) FROM (
            SELECT local_date, email, failure_reason, count
            FROM grouped_failures
            ORDER BY local_date, count DESC, email, failure_reason NULLS FIRST
            LIMIT $4 OFFSET $5
          ) page_rows), '[]'::jsonb) AS items`,
        [range.start, range.endExclusive, applicationId, limit, offset]
      ),
      this.dataSource.query<SecurityRiskRaw[]>(
        `WITH attempts AS (
          SELECT attempted_at, LOWER(email) AS email, ip
          FROM security.login_attempts
          WHERE success IS FALSE AND attempted_at >= $1 AND attempted_at < $2
            AND ($6::uuid IS NULL OR application_id IS NULL OR application_id = $6)
          UNION ALL
          SELECT attempted_at, LOWER(email) AS email, ip
          FROM security.unattributed_login_attempts
          WHERE success IS FALSE AND attempted_at >= $1 AND attempted_at < $2
        ),
        ip_windows AS (
          SELECT ip,
            date_bin(make_interval(secs => $3::double precision), attempted_at,
              TIMESTAMPTZ '2000-01-01 00:00:00+00') AS window_start,
            COUNT(*)::int AS attempt_count,
            COUNT(DISTINCT email)::int AS account_count
          FROM attempts
          WHERE ip IS NOT NULL
          GROUP BY ip, date_bin(make_interval(secs => $3::double precision), attempted_at,
            TIMESTAMPTZ '2000-01-01 00:00:00+00')
        ),
        account_windows AS (
          SELECT email,
            date_bin(make_interval(secs => $3::double precision), attempted_at,
              TIMESTAMPTZ '2000-01-01 00:00:00+00') AS window_start,
            COUNT(*)::int AS attempt_count
          FROM attempts
          WHERE email IS NOT NULL
          GROUP BY email, date_bin(make_interval(secs => $3::double precision), attempted_at,
            TIMESTAMPTZ '2000-01-01 00:00:00+00')
        ),
        token_events AS (
          SELECT ip, action, occurred_at
          FROM security.security_events
          WHERE occurred_at >= $1 AND occurred_at < $2
            AND action = ANY($7::varchar[])
            AND ($6::uuid IS NULL OR application_id IS NULL OR application_id = $6)
          UNION ALL
          SELECT ip, action, created_at AS occurred_at
          FROM security.audit_log
          WHERE created_at >= $1 AND created_at < $2
            AND action = 'REFRESH_TOKEN_REUSE_DETECTED'
            AND ($6::uuid IS NULL OR application_id IS NULL OR application_id = $6)
        ),
        token_windows AS (
          SELECT ip, action,
            date_bin(make_interval(secs => $8::double precision), occurred_at,
              TIMESTAMPTZ '2000-01-01 00:00:00+00') AS window_start,
            COUNT(*)::int AS event_count
          FROM token_events
          WHERE ip IS NOT NULL
          GROUP BY ip, action, date_bin(make_interval(secs => $8::double precision), occurred_at,
            TIMESTAMPTZ '2000-01-01 00:00:00+00')
        )
        SELECT
          (SELECT COUNT(*)::int FROM (
            SELECT ip, window_start FROM ip_windows
            WHERE attempt_count >= $4
            UNION
            SELECT email, window_start FROM account_windows
            WHERE attempt_count >= $4
          ) qualifying_brute_windows) AS brute_force_windows,
          GREATEST(
            COALESCE((SELECT MAX(attempt_count) FROM ip_windows), 0),
            COALESCE((SELECT MAX(attempt_count) FROM account_windows), 0)
          )::int AS max_brute_force_count,
          (SELECT COUNT(*)::int FROM security.security_events
            WHERE occurred_at >= $1 AND occurred_at < $2
              AND action = 'BRUTE_FORCE_SUSPECTED'
              AND ($6::uuid IS NULL OR application_id IS NULL OR application_id = $6)
          ) AS brute_force_events,
          (SELECT COUNT(*)::int FROM ip_windows WHERE account_count >= $5)
            AS stuffing_windows,
          COALESCE((SELECT MAX(account_count) FROM ip_windows), 0)::int AS max_accounts_per_ip,
          (SELECT COUNT(*)::int FROM token_windows WHERE event_count >= $9) AS token_windows,
          COALESCE((SELECT MAX(event_count) FROM token_windows), 0)::int AS max_token_events,
          (SELECT COUNT(*)::int FROM token_events) AS known_token_events,
          (SELECT COUNT(*)::int FROM security.audit_log
            WHERE created_at >= $1 AND created_at < $2
              AND action = 'REFRESH_TOKEN_REUSE_DETECTED'
              AND ($6::uuid IS NULL OR application_id IS NULL OR application_id = $6)
          ) AS refresh_token_reuse_events`,
        [
          range.start,
          range.endExclusive,
          config.windowSeconds,
          config.bruteForceThreshold,
          config.stuffingThreshold,
          applicationId,
          [
            'JWT_EXPIRED',
            'JWT_INVALID',
            'JWT_INVALID_SIGNATURE',
            'JWT_MALFORMED',
            'REPEATED_EXPIRED_TOKEN_USE',
            'REPEATED_INVALID_TOKEN_USE',
          ],
          config.tokenWindowSeconds,
          config.tokenThreshold,
        ]
      ),
    ]);

    const events = eventRows[0];
    const failures = loginRows[0];
    const risk = riskRows[0];
    const indicators: MonitoringRiskIndicatorDto[] = [
      this.indicator(
        'BRUTE_FORCE_POTENTIAL',
        Number(risk.max_brute_force_count),
        config.bruteForceThreshold,
        config.windowSeconds,
        {
          qualifying_windows: Number(risk.brute_force_windows),
          correlated_security_events: Number(risk.brute_force_events),
        }
      ),
      this.indicator(
        'CREDENTIAL_STUFFING_POTENTIAL',
        Number(risk.max_accounts_per_ip),
        config.stuffingThreshold,
        config.windowSeconds,
        { qualifying_ip_windows: Number(risk.stuffing_windows) }
      ),
      this.indicator(
        'ANOMALOUS_TOKEN_ACTIVITY_POTENTIAL',
        Math.max(
          Number(risk.max_token_events),
          Number(risk.refresh_token_reuse_events) > 0 ? 1 : 0
        ),
        config.tokenThreshold,
        config.tokenWindowSeconds,
        {
          qualifying_ip_windows: Number(risk.token_windows),
          observed_known_token_events: Number(risk.known_token_events),
          refresh_token_reuse_events: Number(risk.refresh_token_reuse_events),
        }
      ),
    ];

    return {
      generated_at: new Date().toISOString(),
      period_start: range.start.toISOString(),
      period_end: range.endExclusive.toISOString(),
      security_events: events.items,
      security_events_total: Number(events.total),
      login_failures: failures.items,
      login_failures_total: Number(failures.total),
      page,
      limit,
      risk_indicators: indicators,
    };
  }

  private getRiskConfig(): RiskConfig {
    return {
      bruteForceThreshold: this.readPositiveInteger(
        'SECURITY_BRUTE_FORCE_THRESHOLD',
        5,
        2,
        2_147_483_647
      ),
      stuffingThreshold: this.readPositiveInteger(
        'SECURITY_CREDENTIAL_STUFFING_THRESHOLD',
        5,
        2,
        2_147_483_647
      ),
      tokenThreshold: this.readPositiveInteger('SECURITY_REPEAT_THRESHOLD', 5, 2, 2_147_483_647),
      windowSeconds: this.readPositiveInteger('SECURITY_BRUTE_FORCE_WINDOW_SECONDS', 120, 1, 3600),
      tokenWindowSeconds: this.readPositiveInteger(
        'SECURITY_REPEAT_WINDOW_SECONDS',
        120,
        1,
        86_400
      ),
    };
  }

  private readPositiveInteger(
    key: string,
    defaultValue: number,
    minimum: number,
    maximum: number
  ): number {
    const configured = this.configService.get<string>(key);
    const value = configured === undefined ? defaultValue : Number(configured);
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
      throw new Error(`${key} debe ser un entero entre ${minimum} y ${maximum}`);
    }
    return value;
  }

  private indicator(
    indicator: string,
    count: number,
    threshold: number,
    windowSeconds: number,
    evidence: Record<string, number>
  ): MonitoringRiskIndicatorDto {
    return {
      indicator,
      level:
        count === 0
          ? 'NONE'
          : count >= threshold * 2
            ? 'HIGH'
            : count >= threshold
              ? 'MEDIUM'
              : 'LOW',
      count,
      window_seconds: windowSeconds,
      evidence,
    };
  }
}
