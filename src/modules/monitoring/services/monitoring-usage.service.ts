import { Injectable } from '@nestjs/common';
import { isIP } from 'node:net';
import { DataSource } from 'typeorm';
import { MonitoringAnalyticsQueryDto } from '../dto/monitoring-analytics-query.dto';
import {
  MonitoringUsageCatalogCategoryDto,
  MonitoringUsageCatalogItemDto,
  MonitoringUsageCatalogsResponseDto,
  MonitoringUsageSeriesPointDto,
  MonitoringUsageSeriesResponseDto,
  MonitoringUsageResponseDto,
  MonitoringUsageUserResponseDto,
  MonitoringUsageApiActivityResponseDto,
} from '../dto/monitoring-usage.dto';
import {
  getMonitoringAnalyticsRange,
  getMonitoringLocalDuration,
} from '../monitoring-analytics.util';

interface RawIpCount {
  ip: string | null;
  session_count: number | string;
}

interface RawUser {
  user_id: string;
  display_name: string | null;
  session_count: number | string;
  ips: RawIpCount[];
}

interface RawUserResponse {
  total_sessions_period: number | string;
  total_users: number | string;
  items: RawUser[];
}

interface RawCatalogItem {
  category: string;
  id: string;
  external_name: string | null;
  internal_name: string | null;
  application_id: string | null;
  usage_count: number | string;
  last_used_at: Date | string | null;
  total_items: number | string;
}

interface RawSeriesPoint {
  period_start: Date | string;
  period_end: Date | string;
  session_count: number | string;
}

interface RawApiActivity {
  last_processed_at: Date | string | null;
  initial_reconciliation_complete: boolean;
  forward_caught_up: boolean;
  total_items: number | string;
  items: Array<{
    application_id: string | null;
    resource: string;
    request_count: number | string;
    last_used_at: string;
  }>;
}

const CATEGORIES = [
  'applications',
  'roles',
  'modules',
  'resources',
  'permissions',
  'menus',
  'menu_items',
] as const;

const CATALOG_USAGE_METRIC =
  'Conteo de solicitudes registradas con action=ACCESS en security.user_access_log cuyo endpoint contiene el ID del registro. La tabla no registra status HTTP; las asignaciones RBAC no cuentan como uso.';

function maskIp(value: string): string {
  if (isIP(value) === 4) {
    const octets = value.split('.');
    return `${octets.slice(0, 3).join('.')}.0/24`;
  }
  if (isIP(value) === 6) {
    const [left = '', right = ''] = value.toLowerCase().split('::');
    const leftParts = left ? left.split(':') : [];
    const rightParts = right ? right.split(':') : [];
    const missing = Math.max(0, 8 - leftParts.length - rightParts.length);
    const parts = [...leftParts, ...Array.from({ length: missing }, () => '0'), ...rightParts];
    return `${parts.slice(0, 3).join(':')}::/48`;
  }
  return 'redacted';
}

function formatTimestamp(value: Date | string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

@Injectable()
export class MonitoringUsageService {
  constructor(private readonly dataSource: DataSource) {}

  async getUsage(query: MonitoringAnalyticsQueryDto): Promise<MonitoringUsageResponseDto> {
    const range = getMonitoringAnalyticsRange(query);
    const boundedQuery = Object.assign(new MonitoringAnalyticsQueryDto(), query, {
      startDate: range.start.toISOString(),
      endDate: range.endExclusive.toISOString(),
    });
    const [topUsers, topCatalogs, sessionSeries, apiActivity] = await Promise.all([
      this.getTopUsers(boundedQuery),
      this.getTopUsedCatalogs(boundedQuery),
      this.getSessionSeries(boundedQuery),
      this.getApiActivity(boundedQuery),
    ]);
    return {
      top_users: topUsers,
      top_catalogs: topCatalogs,
      session_series: sessionSeries,
      api_activity: apiActivity,
    };
  }

  async getTopUsers(query: MonitoringAnalyticsQueryDto): Promise<MonitoringUsageUserResponseDto> {
    const range = getMonitoringAnalyticsRange(query);
    const rows = await this.dataSource.query<RawUserResponse[]>(
      `WITH filtered_sessions AS (
        SELECT user_session.user_id, user_session.ip
        FROM public.user_sessions user_session
        WHERE user_session.login_at >= $1 AND user_session.login_at < $2
          AND ($3::uuid IS NULL OR user_session.application_id = $3)
      ),
      user_counts AS (
        SELECT user_id, COUNT(*)::int AS session_count
        FROM filtered_sessions
        GROUP BY user_id
      ),
      ip_counts AS (
        SELECT user_id, ip, COUNT(*)::int AS session_count
        FROM filtered_sessions
        WHERE ip IS NOT NULL AND ip <> ''
        GROUP BY user_id, ip
      ),
      ip_lists AS (
        SELECT user_id, jsonb_agg(jsonb_build_object(
          'ip', ip, 'session_count', session_count
        ) ORDER BY session_count DESC, ip) AS ips
        FROM ip_counts
        GROUP BY user_id
      ),
      ranked_users AS (
        SELECT profile.id AS user_id, NULLIF(profile.full_name, '') AS display_name,
          counts.session_count, COALESCE(ip_lists.ips, '[]'::jsonb) AS ips
        FROM user_counts counts
        JOIN public.user_profiles profile ON profile.id = counts.user_id
        LEFT JOIN ip_lists ON ip_lists.user_id = counts.user_id
      ),
      page_users AS (
        SELECT * FROM ranked_users
        ORDER BY session_count DESC, user_id
        LIMIT $4 OFFSET $5
      )
      SELECT
        (SELECT COUNT(*)::int FROM filtered_sessions) AS total_sessions_period,
        (SELECT COUNT(*)::int FROM ranked_users) AS total_users,
        COALESCE((SELECT jsonb_agg(to_jsonb(page_users)) FROM page_users), '[]'::jsonb) AS items`,
      [
        range.start,
        range.endExclusive,
        query.application_id ?? null,
        query.limit,
        (query.page - 1) * query.limit,
      ]
    );

    const result = rows[0];
    return {
      generated_at: new Date().toISOString(),
      period_start: range.start.toISOString(),
      period_end: range.endExclusive.toISOString(),
      total_sessions_period: Number(result.total_sessions_period),
      total_users: Number(result.total_users),
      page: query.page,
      limit: query.limit,
      items: result.items.map((item) => ({
        user_id: item.user_id,
        display_name: item.display_name,
        session_count: Number(item.session_count),
        ips: this.maskAndMergeIps(item.ips),
      })),
    };
  }

  async getTopUsedCatalogs(
    query: MonitoringAnalyticsQueryDto
  ): Promise<MonitoringUsageCatalogsResponseDto> {
    const range = getMonitoringAnalyticsRange(query);
    const rows = await this.dataSource.query<RawCatalogItem[]>(
      `WITH bounds AS (
        SELECT $1::timestamptz AS start_at, $2::timestamptz AS end_at,
          CASE WHEN $1::timestamptz = date_trunc('hour', $1::timestamptz, 'UTC')
            THEN $1::timestamptz
            ELSE date_trunc('hour', $1::timestamptz, 'UTC') + interval '1 hour'
          END AS full_start,
          date_trunc('hour', $2::timestamptz, 'UTC') AS full_end
      ),
      access_logs AS (
        SELECT summary.catalog_id, summary.request_count, summary.last_used_at AS created_at
        FROM security.monitoring_usage_catalog_hourly summary CROSS JOIN bounds
        WHERE summary.bucket_start >= bounds.full_start AND summary.bucket_start < bounds.full_end
          AND ($3::uuid IS NULL OR summary.application_id IS NULL OR summary.application_id = $3)
        UNION ALL
        SELECT catalog_id, 1::bigint, event.created_at
        FROM security.monitoring_usage_events event
        CROSS JOIN bounds
        CROSS JOIN LATERAL (VALUES
          (bounds.start_at, LEAST(bounds.full_start, bounds.end_at)),
          (GREATEST(bounds.full_start, bounds.full_end, bounds.start_at), bounds.end_at)
        ) AS edge(start_at, end_at)
        CROSS JOIN LATERAL unnest(event.catalog_ids) AS catalog_id
        WHERE event.created_at >= edge.start_at AND event.created_at < edge.end_at
          AND ($3::uuid IS NULL OR event.application_id IS NULL OR event.application_id = $3)
      ),
      catalog_usage AS (
        SELECT 'applications'::text AS category, item.id, item.name::text AS external_name,
          item.code::text AS internal_name, item.id AS application_id,
          COALESCE(SUM(log.request_count), 0)::bigint AS usage_count, MAX(log.created_at) AS last_used_at
        FROM public.applications item
        LEFT JOIN access_logs log ON log.catalog_id = item.id
        WHERE $3::uuid IS NULL OR item.id = $3
        GROUP BY item.id
        UNION ALL
        SELECT 'roles', item.id, item.external_name::text, item.internal_name::text,
          item.application_id, COALESCE(SUM(log.request_count), 0)::bigint, MAX(log.created_at)
        FROM public.roles item
        LEFT JOIN access_logs log ON log.catalog_id = item.id
        WHERE $3::uuid IS NULL OR item.application_id = $3
        GROUP BY item.id
        UNION ALL
        SELECT 'modules', item.id, item.external_name::text, item.internal_name::text,
          item.application_id, COALESCE(SUM(log.request_count), 0)::bigint, MAX(log.created_at)
        FROM public.modules item
        LEFT JOIN access_logs log ON log.catalog_id = item.id
        WHERE $3::uuid IS NULL OR item.application_id = $3
        GROUP BY item.id
        UNION ALL
        SELECT 'resources', item.id, item.external_name::text, item.internal_name::text,
          item.application_id, COALESCE(SUM(log.request_count), 0)::bigint, MAX(log.created_at)
        FROM public.resources item
        LEFT JOIN access_logs log ON log.catalog_id = item.id
        WHERE $3::uuid IS NULL OR item.application_id = $3
        GROUP BY item.id
        UNION ALL
        SELECT 'permissions', item.id, item.external_name::text, item.internal_name::text,
          NULL::uuid, COALESCE(SUM(log.request_count), 0)::bigint, MAX(log.created_at)
        FROM public.permissions item
        LEFT JOIN access_logs log ON log.catalog_id = item.id
        GROUP BY item.id
        UNION ALL
        SELECT 'menus', item.id, item.external_name::text, item.internal_name::text,
          item.application_id, COALESCE(SUM(log.request_count), 0)::bigint, MAX(log.created_at)
        FROM public.menus item
        LEFT JOIN access_logs log ON log.catalog_id = item.id
        WHERE $3::uuid IS NULL OR item.application_id = $3
        GROUP BY item.id
        UNION ALL
        SELECT 'menu_items', item.id, item.external_name::text, item.internal_name::text,
          item.application_id, COALESCE(SUM(log.request_count), 0)::bigint, MAX(log.created_at)
        FROM public.menu_items item
        LEFT JOIN access_logs log ON log.catalog_id = item.id
        WHERE $3::uuid IS NULL OR item.application_id = $3
        GROUP BY item.id
      ),
      ranked_usage AS (
        SELECT *, COUNT(*) OVER (PARTITION BY category)::int AS total_items,
          ROW_NUMBER() OVER (
            PARTITION BY category ORDER BY usage_count DESC, last_used_at DESC NULLS LAST, id
          ) AS rank
        FROM catalog_usage
        WHERE usage_count > 0
      )
      SELECT category, id, external_name, internal_name, application_id, usage_count,
        last_used_at, total_items
      FROM ranked_usage
      WHERE rank <= $4
      ORDER BY category, rank`,
      [range.start, range.endExclusive, query.application_id ?? null, query.limit]
    );

    const categories: MonitoringUsageCatalogCategoryDto[] = CATEGORIES.map((category) => {
      const items: MonitoringUsageCatalogItemDto[] = rows
        .filter((row) => row.category === category)
        .map((row) => ({
          id: row.id,
          external_name: row.external_name ?? row.internal_name ?? row.id,
          internal_name: row.internal_name ?? row.external_name ?? row.id,
          application_id: row.application_id,
          usage_count: Number(row.usage_count),
          last_used_at: formatTimestamp(row.last_used_at),
        }));
      return {
        category,
        metric: CATALOG_USAGE_METRIC,
        status: items.length ? 'DATA' : 'NO_USAGE_DATA',
        total_items: Number(rows.find((row) => row.category === category)?.total_items ?? 0),
        limit: query.limit,
        items,
      };
    });

    return {
      generated_at: new Date().toISOString(),
      period_start: range.start.toISOString(),
      period_end: range.endExclusive.toISOString(),
      coverage:
        'Solo eventos procesados; revise last_processed_at, initial_reconciliation_complete y forward_caught_up en api_activity. Pueden existir eventos tardíos.',
      categories,
    };
  }

  async getApiActivity(
    query: MonitoringAnalyticsQueryDto
  ): Promise<MonitoringUsageApiActivityResponseDto> {
    const range = getMonitoringAnalyticsRange(query);
    const rows = await this.dataSource.query<RawApiActivity[]>(
      `WITH bounds AS (
        SELECT $1::timestamptz AS start_at, $2::timestamptz AS end_at,
          CASE WHEN $1::timestamptz = date_trunc('hour', $1::timestamptz, 'UTC')
            THEN $1::timestamptz
            ELSE date_trunc('hour', $1::timestamptz, 'UTC') + interval '1 hour'
          END AS full_start,
          date_trunc('hour', $2::timestamptz, 'UTC') AS full_end
      ),
      activity AS (
        SELECT summary.application_id, summary.resource_key, summary.request_count, summary.last_used_at
        FROM security.monitoring_usage_resource_hourly summary CROSS JOIN bounds
        WHERE summary.bucket_start >= bounds.full_start AND summary.bucket_start < bounds.full_end
          AND ($3::uuid IS NULL OR summary.application_id IS NULL OR summary.application_id = $3)
        UNION ALL
        SELECT event.application_id, event.resource_key, 1::bigint, event.created_at
        FROM security.monitoring_usage_events event CROSS JOIN bounds
        CROSS JOIN LATERAL (VALUES
          (bounds.start_at, LEAST(bounds.full_start, bounds.end_at)),
          (GREATEST(bounds.full_start, bounds.full_end, bounds.start_at), bounds.end_at)
        ) AS edge(start_at, end_at)
        WHERE event.created_at >= edge.start_at AND event.created_at < edge.end_at
          AND ($3::uuid IS NULL OR event.application_id IS NULL OR event.application_id = $3)
      ),
      grouped AS (
        SELECT application_id, resource_key AS resource, SUM(request_count)::bigint AS request_count,
          MAX(last_used_at) AS last_used_at
        FROM activity
        GROUP BY application_id, resource_key
      ),
      page AS (
        SELECT * FROM grouped ORDER BY request_count DESC, resource, application_id NULLS LAST
        LIMIT $4 OFFSET $5
      )
      SELECT state.last_processed_at, state.initial_reconciliation_complete,
        state.forward_cursor >= COALESCE((SELECT MAX(id) FROM security.user_access_log), 0)
          AS forward_caught_up,
        (SELECT COUNT(*) FROM grouped) AS total_items,
        COALESCE((SELECT jsonb_agg(to_jsonb(page)) FROM page), '[]'::jsonb) AS items
      FROM security.monitoring_usage_processor state WHERE state.singleton`,
      [
        range.start,
        range.endExclusive,
        query.application_id ?? null,
        query.limit,
        (query.page - 1) * query.limit,
      ]
    );
    const result = rows[0];
    if (!result) throw new Error('No existe el estado del procesador de uso de monitoreo');
    return {
      metric:
        'Solicitudes ACCESS auditadas clasificadas por ruta y método; no son visitas ni clics. Monitoring incluye llamadas automáticas.',
      period_start: range.start.toISOString(),
      period_end: range.endExclusive.toISOString(),
      last_processed_at: formatTimestamp(result.last_processed_at),
      initial_reconciliation_complete: result.initial_reconciliation_complete,
      forward_caught_up: result.forward_caught_up,
      page: query.page,
      limit: query.limit,
      total_items: Number(result.total_items),
      items: result.items.map((item) => ({
        application_id: item.application_id,
        resource: item.resource,
        request_count: Number(item.request_count),
        last_used_at: new Date(item.last_used_at).toISOString(),
      })),
    };
  }

  async getSessionSeries(
    query: MonitoringAnalyticsQueryDto
  ): Promise<MonitoringUsageSeriesResponseDto> {
    const range = getMonitoringAnalyticsRange(query);
    const duration = range.endExclusive.getTime() - range.start.getTime();
    const localDuration = getMonitoringLocalDuration(range.start, range.endExclusive);
    const granularity =
      Math.min(duration, localDuration) <= 24 * 60 * 60 * 1000
        ? 'hour'
        : Math.min(duration, localDuration) <= 27 * 24 * 60 * 60 * 1000
          ? 'day'
          : 'week';
    const rows = await this.dataSource.query<RawSeriesPoint[]>(
      `WITH bounds AS (
        SELECT $1::timestamptz AS start_at, $2::timestamptz AS end_at
      ),
      hour_buckets AS (
        SELECT generated.bucket_start,
          generated.bucket_start + interval '1 hour' AS bucket_end
        FROM bounds
        CROSS JOIN LATERAL generate_series(
          start_at - make_interval(
            mins => EXTRACT(MINUTE FROM start_at AT TIME ZONE 'America/Mexico_City')::int,
            secs => EXTRACT(SECOND FROM start_at AT TIME ZONE 'America/Mexico_City')
          ),
          end_at - interval '1 microsecond',
          interval '1 hour'
        ) AS generated(bucket_start)
        WHERE $3 = 'hour'
      ),
      local_days AS (
        SELECT generated.bucket_start AS local_start,
          generated.bucket_start + interval '1 day' AS local_end
        FROM bounds
        CROSS JOIN LATERAL generate_series(
          (start_at AT TIME ZONE 'America/Mexico_City')::date::timestamp,
          ((end_at - interval '1 microsecond') AT TIME ZONE 'America/Mexico_City')::date::timestamp,
          interval '1 day'
        ) AS generated(bucket_start)
        WHERE $3 = 'day'
      ),
      local_weeks AS (
        SELECT generated.bucket_start AS local_start,
          generated.bucket_start + interval '7 days' AS local_end
        FROM bounds
        CROSS JOIN LATERAL generate_series(
          (date_trunc('day', (start_at AT TIME ZONE 'America/Mexico_City')::date::timestamp)
            - EXTRACT(DOW FROM start_at AT TIME ZONE 'America/Mexico_City')::int * interval '1 day'),
          (date_trunc('day', ((end_at - interval '1 microsecond') AT TIME ZONE 'America/Mexico_City')::date::timestamp)
            - EXTRACT(DOW FROM (end_at - interval '1 microsecond') AT TIME ZONE 'America/Mexico_City')::int * interval '1 day'),
          interval '7 days'
        ) AS generated(bucket_start)
        WHERE $3 = 'week'
      ),
      bucket_intervals AS (
        SELECT bucket_start, bucket_end FROM hour_buckets
        UNION ALL
        SELECT local_start AT TIME ZONE 'America/Mexico_City',
          local_end AT TIME ZONE 'America/Mexico_City'
        FROM local_days
        UNION ALL
        SELECT local_start AT TIME ZONE 'America/Mexico_City',
          local_end AT TIME ZONE 'America/Mexico_City'
        FROM local_weeks
      )
      SELECT GREATEST(bucket.bucket_start, bounds.start_at) AS period_start,
        LEAST(bucket.bucket_end, bounds.end_at) AS period_end,
        COUNT(user_session.id)::int AS session_count
      FROM bucket_intervals bucket
      CROSS JOIN bounds
      LEFT JOIN public.user_sessions user_session
        ON user_session.login_at >= GREATEST(bucket.bucket_start, bounds.start_at)
        AND user_session.login_at < LEAST(bucket.bucket_end, bounds.end_at)
        AND ($4::uuid IS NULL OR user_session.application_id = $4)
      GROUP BY bucket.bucket_start, bucket.bucket_end, bounds.start_at, bounds.end_at
      ORDER BY bucket.bucket_start`,
      [range.start, range.endExclusive, granularity, query.application_id ?? null]
    );

    const items: MonitoringUsageSeriesPointDto[] = rows.map((row) => ({
      period_start: new Date(row.period_start).toISOString(),
      period_end: new Date(row.period_end).toISOString(),
      granularity,
      session_count: Number(row.session_count),
    }));
    return {
      generated_at: new Date().toISOString(),
      period_start: range.start.toISOString(),
      period_end: range.endExclusive.toISOString(),
      granularity,
      items,
    };
  }

  private maskAndMergeIps(ips: RawIpCount[]): Array<{ ip: string; session_count: number }> {
    const masked = new Map<string, number>();
    for (const item of ips) {
      const key = item.ip ? maskIp(item.ip) : 'redacted';
      masked.set(key, (masked.get(key) ?? 0) + Number(item.session_count));
    }
    return [...masked.entries()]
      .map(([ip, session_count]) => ({ ip, session_count }))
      .sort((a, b) => b.session_count - a.session_count || a.ip.localeCompare(b.ip));
  }
}
