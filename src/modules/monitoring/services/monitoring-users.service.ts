import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AUDIT_ACTIONS } from '../../../common/constants/audit-actions.constant';
import {
  MonitoringInactiveUsersResponseDto,
  MonitoringTopUsersResponseDto,
  MonitoringUsersResponseDto,
} from '../dto/monitoring-response.dto';
import {
  MonitoringActiveUsersQueryDto,
  MonitoringPeriodPageQueryDto,
} from '../dto/monitoring-query.dto';
import { formatMonitoringDate, getMonitoringRange } from '../monitoring-date.util';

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

const periodActivityCtes = (explicit: boolean) => `
  WITH session_activity AS (
    SELECT user_id, COUNT(*)::int AS sessions, MAX(login_at) AS last_session
    FROM public.user_sessions
    WHERE ${explicit ? '($1::timestamptz IS NULL OR login_at >= $1) AND ($7::timestamptz IS NULL OR login_at < $7)' : 'login_at >= $1'}
    GROUP BY user_id
  ),
  access_activity AS (
    SELECT user_id, MAX(created_at) AS last_access
    FROM security.user_access_log
    WHERE ${explicit ? '($1::timestamptz IS NULL OR created_at >= $1) AND ($7::timestamptz IS NULL OR created_at < $7)' : 'created_at >= $1'}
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

  async getActiveUsers(query: MonitoringActiveUsersQueryDto): Promise<MonitoringUsersResponseDto> {
    const range = getMonitoringRange(query, query.days);
    const offset = (query.page - 1) * query.limit;
    const rows = await this.dataSource.query<UserActivityRaw[]>(
      `${periodActivityCtes(range.explicit)}
      SELECT
        COUNT(*) OVER()::int AS total,
        profile.id AS user_id,
        profile.email,
        activity.sessions,
        activity.last_activity AS last_access
      FROM activity
      INNER JOIN public.user_profiles profile ON profile.id = activity.user_id
      WHERE profile.active IS TRUE ${range.explicit ? '' : 'AND activity.last_activity >= $1'}
      ${query.user_id ? `AND profile.id = $${range.explicit ? 8 : 7}` : ''}
      ORDER BY activity.last_activity DESC, profile.id
      LIMIT $5 OFFSET $6`,
      [
        range.start,
        AUDIT_ACTIONS.ACCESS,
        ACTIVITY_MODULE,
        MONITORING_RESOURCE,
        query.limit,
        offset,
        ...(range.explicit ? [range.endExclusive] : []),
        ...(query.user_id ? [query.user_id] : []),
      ]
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
        user_email: row.email,
        sessions: Number(row.sessions),
        lastAccess: this.formatDateOrNull(row.last_access),
      })),
    };
  }

  async getTopUsers(query: MonitoringPeriodPageQueryDto): Promise<MonitoringTopUsersResponseDto> {
    const range = getMonitoringRange(query, query.days);
    const offset = (query.page - 1) * query.limit;
    const rows = await this.dataSource.query<UserActivityRaw[]>(
      `${periodActivityCtes(range.explicit)}
      SELECT
        COUNT(*) OVER()::int AS total,
        profile.id AS user_id,
        profile.email,
        activity.sessions,
        activity.last_activity AS last_access
      FROM activity
      INNER JOIN public.user_profiles profile ON profile.id = activity.user_id
      WHERE profile.active IS TRUE ${range.explicit ? '' : 'AND activity.last_activity >= $1'}
      ORDER BY activity.sessions DESC, activity.last_activity DESC, profile.id
      LIMIT $5 OFFSET $6`,
      [
        range.start,
        AUDIT_ACTIONS.ACCESS,
        ACTIVITY_MODULE,
        MONITORING_RESOURCE,
        query.limit,
        offset,
        ...(range.explicit ? [range.endExclusive] : []),
      ]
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
        user_email: row.email,
        sessions: Number(row.sessions),
        lastAccess: this.formatDateOrNull(row.last_access),
      })),
    };
  }

  async getInactiveUsers(
    query: MonitoringPeriodPageQueryDto
  ): Promise<MonitoringInactiveUsersResponseDto> {
    const range = getMonitoringRange(query, query.days);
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
        ${
          range.explicit
            ? `AND NOT EXISTS (
          SELECT 1 FROM public.user_sessions s
          WHERE s.user_id = profile.id
            AND ($1::timestamptz IS NULL OR s.login_at >= $1)
            AND ($7::timestamptz IS NULL OR s.login_at < $7)
          UNION ALL
          SELECT 1 FROM security.user_access_log a
          WHERE a.user_id = profile.id AND a.action = $2
            AND COALESCE(a.module_name, '') NOT IN ($3, $4)
            AND COALESCE(a.endpoint, '') NOT LIKE '%/monitoring/%'
            AND ($1::timestamptz IS NULL OR a.created_at >= $1)
            AND ($7::timestamptz IS NULL OR a.created_at < $7)
        )`
            : 'AND (activity.last_activity IS NULL OR activity.last_activity < $1)'
        }
      ORDER BY activity.last_activity ASC NULLS FIRST, profile.id
      LIMIT $5 OFFSET $6`,
      [
        range.start,
        AUDIT_ACTIONS.ACCESS,
        ACTIVITY_MODULE,
        MONITORING_RESOURCE,
        query.limit,
        offset,
        ...(range.explicit ? [range.endExclusive] : []),
      ]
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
        user_email: row.email,
        daysWithoutActivity:
          row.days_without_activity === null ? null : Number(row.days_without_activity),
        lastAccess: this.formatDateOrNull(row.last_access),
      })),
    };
  }

  private totalFrom(rows: Array<{ total: number | string }>): number {
    return rows.length === 0 ? 0 : Number(rows[0].total);
  }

  private formatDateOrNull(value: Date | string | null): string | null {
    return value === null ? null : formatMonitoringDate(value);
  }
}
