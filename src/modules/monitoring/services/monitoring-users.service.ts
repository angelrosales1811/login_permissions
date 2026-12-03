import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AUDIT_ACTIONS } from '../../../common/constants/audit-actions.constant';
import {
  MonitoringInactiveUsersResponseDto,
  MonitoringTopUsersResponseDto,
  MonitoringUsersResponseDto,
} from '../dto/monitoring-response.dto';
import { MonitoringPeriodPageQueryDto } from '../dto/monitoring-query.dto';
import { formatMonitoringDate } from '../monitoring-date.util';

interface UserActivityRaw {
  total: number | string;
  user_id: string;
  email: string;
  sessions: number | string;
  last_access: Date | string | null;
}

interface InactiveUserRaw {
  total: number | string;
  user_id: string;
  email: string;
  last_access: Date | string | null;
  days_without_activity: number | string | null;
}

const ACTIVITY_MODULE = 'MONITORING';
const MONITORING_RESOURCE = 'resource_monitoring';

const PERIOD_ACTIVITY_CTES = `
  WITH session_activity AS (
    SELECT user_id, COUNT(*)::int AS sessions, MAX(login_at) AS last_session
    FROM public.user_sessions
    WHERE login_at >= $1
    GROUP BY user_id
  ),
  access_activity AS (
    SELECT user_id, MAX(created_at) AS last_access
    FROM security.user_access_log
    WHERE created_at >= $1
      AND user_id IS NOT NULL
      AND action = $2
      AND COALESCE(module_name, '') NOT IN ($3, $4)
      AND COALESCE(endpoint, '') NOT LIKE '%/monitoring/%'
    GROUP BY user_id
  ),
  activity AS (
    SELECT
      COALESCE(session_activity.user_id, access_activity.user_id) AS user_id,
      COALESCE(session_activity.sessions, 0)::int AS sessions,
      GREATEST(session_activity.last_session, access_activity.last_access) AS last_activity
    FROM session_activity
    FULL OUTER JOIN access_activity
      ON access_activity.user_id = session_activity.user_id
  )
`;

const HISTORY_ACTIVITY_CTES = `
  WITH session_activity AS (
    SELECT user_id, MAX(login_at) AS last_session
    FROM public.user_sessions
    GROUP BY user_id
  ),
  access_activity AS (
    SELECT user_id, MAX(created_at) AS last_access
    FROM security.user_access_log
    WHERE user_id IS NOT NULL
      AND action = $2
      AND COALESCE(module_name, '') NOT IN ($3, $4)
      AND COALESCE(endpoint, '') NOT LIKE '%/monitoring/%'
    GROUP BY user_id
  ),
  activity AS (
    SELECT
      COALESCE(session_activity.user_id, access_activity.user_id) AS user_id,
      GREATEST(session_activity.last_session, access_activity.last_access) AS last_activity
    FROM session_activity
    FULL OUTER JOIN access_activity
      ON access_activity.user_id = session_activity.user_id
  )
`;

@Injectable()
export class MonitoringUsersService {
  constructor(private readonly dataSource: DataSource) {}

  async getActiveUsers(query: MonitoringPeriodPageQueryDto): Promise<MonitoringUsersResponseDto> {
    const cutoff = this.cutoff(query.days);
    const offset = (query.page - 1) * query.limit;
    const rows = await this.dataSource.query<UserActivityRaw[]>(
      `${PERIOD_ACTIVITY_CTES}
      SELECT
        COUNT(*) OVER()::int AS total,
        profile.id AS user_id,
        profile.email,
        activity.sessions,
        activity.last_activity AS last_access
      FROM activity
      INNER JOIN public.user_profiles profile ON profile.id = activity.user_id
      WHERE profile.active IS TRUE AND activity.last_activity >= $1
      ORDER BY activity.last_activity DESC, profile.id
      LIMIT $5 OFFSET $6`,
      [cutoff, AUDIT_ACTIONS.ACCESS, ACTIVITY_MODULE, MONITORING_RESOURCE, query.limit, offset]
    );

    return {
      generatedAt: formatMonitoringDate(new Date()),
      days: query.days,
      total: this.totalFrom(rows),
      page: query.page,
      limit: query.limit,
      items: rows.map((row) => ({
        userId: row.user_id,
        email: row.email,
        sessions: Number(row.sessions),
        lastAccess: this.formatDateOrNull(row.last_access),
      })),
    };
  }

  async getTopUsers(query: MonitoringPeriodPageQueryDto): Promise<MonitoringTopUsersResponseDto> {
    const cutoff = this.cutoff(query.days);
    const offset = (query.page - 1) * query.limit;
    const rows = await this.dataSource.query<UserActivityRaw[]>(
      `${PERIOD_ACTIVITY_CTES}
      SELECT
        COUNT(*) OVER()::int AS total,
        profile.id AS user_id,
        profile.email,
        activity.sessions,
        activity.last_activity AS last_access
      FROM activity
      INNER JOIN public.user_profiles profile ON profile.id = activity.user_id
      WHERE profile.active IS TRUE AND activity.last_activity >= $1
      ORDER BY activity.sessions DESC, activity.last_activity DESC, profile.id
      LIMIT $5 OFFSET $6`,
      [cutoff, AUDIT_ACTIONS.ACCESS, ACTIVITY_MODULE, MONITORING_RESOURCE, query.limit, offset]
    );

    return {
      generatedAt: formatMonitoringDate(new Date()),
      days: query.days,
      total: this.totalFrom(rows),
      page: query.page,
      limit: query.limit,
      items: rows.map((row, index) => ({
        rank: offset + index + 1,
        userId: row.user_id,
        email: row.email,
        sessions: Number(row.sessions),
        lastAccess: this.formatDateOrNull(row.last_access),
      })),
    };
  }

  async getInactiveUsers(
    query: MonitoringPeriodPageQueryDto
  ): Promise<MonitoringInactiveUsersResponseDto> {
    const cutoff = this.cutoff(query.days);
    const offset = (query.page - 1) * query.limit;
    const rows = await this.dataSource.query<InactiveUserRaw[]>(
      `${HISTORY_ACTIVITY_CTES}
      SELECT
        COUNT(*) OVER()::int AS total,
        profile.id AS user_id,
        profile.email,
        activity.last_activity AS last_access,
        CASE
          WHEN activity.last_activity IS NOT NULL
            THEN FLOOR(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - activity.last_activity)) / 86400)::int
          WHEN profile.created_at IS NOT NULL
            THEN FLOOR(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - profile.created_at)) / 86400)::int
          ELSE NULL
        END AS days_without_activity
      FROM public.user_profiles profile
      LEFT JOIN activity ON activity.user_id = profile.id
      WHERE profile.active IS TRUE
        AND (activity.last_activity IS NULL OR activity.last_activity < $1)
      ORDER BY activity.last_activity ASC NULLS FIRST, profile.id
      LIMIT $5 OFFSET $6`,
      [cutoff, AUDIT_ACTIONS.ACCESS, ACTIVITY_MODULE, MONITORING_RESOURCE, query.limit, offset]
    );

    return {
      generatedAt: formatMonitoringDate(new Date()),
      days: query.days,
      total: this.totalFrom(rows),
      page: query.page,
      limit: query.limit,
      items: rows.map((row) => ({
        userId: row.user_id,
        email: row.email,
        daysWithoutActivity:
          row.days_without_activity === null ? null : Number(row.days_without_activity),
        lastAccess: this.formatDateOrNull(row.last_access),
      })),
    };
  }

  private cutoff(days: number): Date {
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  }

  private totalFrom(rows: Array<{ total: number | string }>): number {
    return rows.length === 0 ? 0 : Number(rows[0].total);
  }

  private formatDateOrNull(value: Date | string | null): string | null {
    return value === null ? null : formatMonitoringDate(value);
  }
}
