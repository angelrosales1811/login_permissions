import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MonitoringAnalyticsQueryDto } from '../dto/monitoring-analytics-query.dto';
import {
  MonitoringHealthRelationIssueDto,
  MonitoringHealthResponseDto,
  MonitoringHealthUserIssueDto,
} from '../dto/monitoring-health.dto';
import { getMonitoringAnalyticsRange } from '../monitoring-analytics.util';
import { ORPHAN_ROWS_CTE } from './monitoring-catalogs.service';

interface CatalogIssueRaw {
  id: string;
  external_name: string | null;
  internal_name: string | null;
  application_id: string | null;
  type: string;
  reason: string;
}

type RelationIssueRaw = MonitoringHealthRelationIssueDto;
type UserIssueRaw = MonitoringHealthUserIssueDto;

interface CatalogSummaryRaw {
  type: string;
  total: number | string;
  inactive: number | string;
  orphaned: number | string;
}

interface CatalogApplicationSummaryRaw {
  application_id: string | null;
  total: number | string;
  inactive: number | string;
  orphaned: number | string;
}

interface HealthRaw<T> {
  total: number | string;
  summary?: CatalogSummaryRaw[];
  by_application?: CatalogApplicationSummaryRaw[];
  items: T[];
  without_roles?: number | string;
  inactive_users?: number | string;
  without_sessions?: number | string;
}

interface UserHealthRaw extends HealthRaw<UserIssueRaw> {
  total_user: number | string;
}

@Injectable()
export class MonitoringHealthService {
  constructor(private readonly dataSource: DataSource) {}

  async getHealth(query: MonitoringAnalyticsQueryDto): Promise<MonitoringHealthResponseDto> {
    const range = getMonitoringAnalyticsRange(query);
    const limit = query.limit;
    const offset = (query.page - 1) * limit;
    const applicationId = query.application_id ?? null;

    const [catalogRows, relationRows, userRows] = await Promise.all([
      this.dataSource.query<HealthRaw<CatalogIssueRaw>[]>(
        `${ORPHAN_ROWS_CTE},
        catalog_records AS (
          SELECT id, 'applications'::text AS type, name::text AS external_name,
            code::text AS internal_name, id AS application_id, active
          FROM public.applications
          UNION ALL
          SELECT id, 'roles', external_name::text, internal_name::text, application_id, active
          FROM public.roles
          UNION ALL
          SELECT id, 'modules', external_name::text, internal_name::text, application_id, active
          FROM public.modules
          UNION ALL
          SELECT id, 'resources', external_name::text, internal_name::text, application_id, active
          FROM public.resources
          UNION ALL
          SELECT id, 'permissions', external_name::text, internal_name::text, NULL::uuid, active
          FROM public.permissions
          UNION ALL
          SELECT id, 'menus', external_name::text, internal_name::text, application_id, active
          FROM public.menus
          UNION ALL
          SELECT id, 'menu_items', external_name::text, internal_name::text, application_id, active
          FROM public.menu_items
        ),
        catalog_issues AS (
          SELECT id, external_name, internal_name, application_id, type,
            'INACTIVE'::text AS reason
          FROM catalog_records
          WHERE active IS FALSE
            AND ($1::uuid IS NULL OR application_id IS NULL OR application_id = $1)
          UNION ALL
          SELECT record.id, record.external_name, record.internal_name, record.application_id,
            record.type, orphan.type AS reason
          FROM orphan_rows orphan
          INNER JOIN catalog_records record
            ON record.id::text = orphan.entity_id
            AND record.type = CASE orphan.type
              WHEN 'rolesWithoutPermissions' THEN 'roles'
              WHEN 'modulesWithoutResources' THEN 'modules'
              WHEN 'menusWithoutItems' THEN 'menus'
              WHEN 'menusWithoutRoles' THEN 'menus'
              WHEN 'resourcesWithoutPermissions' THEN 'resources'
              ELSE ''
            END
          WHERE orphan.type <> 'usersWithoutRoles'
            AND ($1::uuid IS NULL OR orphan.application_id IS NULL OR orphan.application_id = $1)
        ),
        catalog_totals AS (
          SELECT type, COUNT(*)::int AS total
          FROM catalog_records
          WHERE $1::uuid IS NULL OR application_id IS NULL OR application_id = $1
          GROUP BY type
        ),
        summary AS (
          SELECT types.type, COALESCE(totals.total, 0)::int AS total,
            COUNT(issues.id) FILTER (WHERE issues.reason = 'INACTIVE')::int AS inactive,
            COUNT(issues.id) FILTER (WHERE issues.reason <> 'INACTIVE')::int AS orphaned
          FROM (VALUES
            ('applications'), ('roles'), ('modules'), ('resources'), ('permissions'),
            ('menus'), ('menu_items')
          ) AS types(type)
          LEFT JOIN catalog_totals totals ON totals.type = types.type
          LEFT JOIN catalog_issues issues ON issues.type = types.type
          GROUP BY types.type, totals.total
        ),
        application_summary AS (
          SELECT application_id, COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE reason = 'INACTIVE')::int AS inactive,
            COUNT(*) FILTER (WHERE reason <> 'INACTIVE')::int AS orphaned
          FROM catalog_issues
          GROUP BY application_id
        )
        SELECT
          COALESCE((SELECT SUM(inactive + orphaned)::int FROM summary), 0)::int AS total,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'type', type, 'total', total, 'inactive', inactive, 'orphaned', orphaned
          ) ORDER BY type) FROM summary), '[]'::jsonb) AS summary,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'application_id', application_id, 'total', total,
            'inactive', inactive, 'orphaned', orphaned
          ) ORDER BY application_id NULLS FIRST) FROM application_summary),
            '[]'::jsonb) AS by_application,
          COALESCE((SELECT jsonb_agg(to_jsonb(page)) FROM (
            SELECT id, external_name, internal_name, application_id, type, reason
            FROM catalog_issues
            ORDER BY type, reason, internal_name NULLS LAST, id
            LIMIT $2 OFFSET $3
          ) page), '[]'::jsonb) AS items`,
        [applicationId, limit, offset]
      ),
      this.dataSource.query<HealthRaw<RelationIssueRaw>[]>(
        `WITH inactive_relations AS (
          SELECT link.id AS relation_id, 'user_roles'::text AS type,
            role.application_id,
            jsonb_build_array(
              jsonb_build_object('entity_type', 'user', 'id', profile.id,
                'name', NULLIF(profile.full_name, '')),
              jsonb_build_object('entity_type', 'role', 'id', role.id,
                'name', COALESCE(role.external_name, role.internal_name))
            ) AS endpoints
          FROM public.user_roles link
          JOIN public.user_profiles profile ON profile.id = link.user_id
          JOIN public.roles role ON role.id = link.role_id
          WHERE link.active IS FALSE

          UNION ALL
          SELECT link.id, 'role_modules', link.application_id,
            jsonb_build_array(
              jsonb_build_object('entity_type', 'role', 'id', role.id,
                'name', COALESCE(role.external_name, role.internal_name)),
              jsonb_build_object('entity_type', 'module', 'id', module.id,
                'name', COALESCE(module.external_name, module.internal_name))
            )
          FROM public.role_modules link
          JOIN public.roles role ON role.id = link.role_id
          JOIN public.modules module ON module.id = link.module_id
          WHERE link.active IS FALSE

          UNION ALL
          SELECT link.id, 'module_resources', module.application_id,
            jsonb_build_array(
              jsonb_build_object('entity_type', 'module', 'id', module.id,
                'name', COALESCE(module.external_name, module.internal_name)),
              jsonb_build_object('entity_type', 'resource', 'id', resource.id,
                'name', COALESCE(resource.external_name, resource.internal_name))
            )
          FROM public.module_resources link
          JOIN public.modules module ON module.id = link.module_id
          JOIN public.resources resource ON resource.id = link.resource_id
          WHERE link.active IS FALSE

          UNION ALL
          SELECT link.id, 'role_permissions', link.application_id,
            jsonb_build_array(
              jsonb_build_object('entity_type', 'role', 'id', role.id,
                'name', COALESCE(role.external_name, role.internal_name)),
              jsonb_build_object('entity_type', 'resource', 'id', resource.id,
                'name', COALESCE(resource.external_name, resource.internal_name)),
              jsonb_build_object('entity_type', 'permission', 'id', permission.id,
                'name', COALESCE(permission.external_name, permission.internal_name))
            )
          FROM public.role_permissions link
          JOIN public.roles role ON role.id = link.role_id
          JOIN public.resources resource ON resource.id = link.resource_id
          JOIN public.permissions permission ON permission.id = link.permission_id
          WHERE link.active IS FALSE

          UNION ALL
          SELECT link.id, 'role_menus', link.application_id,
            jsonb_build_array(
              jsonb_build_object('entity_type', 'role', 'id', role.id,
                'name', COALESCE(role.external_name, role.internal_name)),
              jsonb_build_object('entity_type', 'menu', 'id', menu.id,
                'name', COALESCE(menu.external_name, menu.internal_name))
            )
          FROM public.role_menus link
          JOIN public.roles role ON role.id = link.role_id
          JOIN public.menus menu ON menu.id = link.menu_id
          WHERE link.active IS FALSE

          UNION ALL
          SELECT link.id, 'menu_menu_items', link.application_id,
            jsonb_build_array(
              jsonb_build_object('entity_type', 'menu', 'id', menu.id,
                'name', COALESCE(menu.external_name, menu.internal_name)),
              jsonb_build_object('entity_type', 'menu_item', 'id', item.id,
                'name', COALESCE(item.external_name, item.internal_name))
            )
          FROM public.menu_menu_items link
          JOIN public.menus menu ON menu.id = link.menu_id
          JOIN public.menu_items item ON item.id = link.menu_item_id
          WHERE link.active IS FALSE
        )
        SELECT
          (SELECT COUNT(*)::int FROM inactive_relations
            WHERE $1::uuid IS NULL OR application_id IS NULL OR application_id = $1) AS total,
          COALESCE((SELECT jsonb_agg(to_jsonb(page_rows)) FROM (
            SELECT relation_id, type, false AS active, application_id, endpoints
            FROM inactive_relations
            WHERE $1::uuid IS NULL OR application_id IS NULL OR application_id = $1
            ORDER BY type, relation_id
            LIMIT $2 OFFSET $3
          ) page_rows), '[]'::jsonb) AS items`,
        [applicationId, limit, offset]
      ),
      this.dataSource.query<UserHealthRaw[]>(
        `WITH scoped_users AS (
          SELECT profile.id, profile.full_name, profile.active
          FROM public.user_profiles profile
          WHERE EXISTS (
            SELECT 1
            FROM public.user_roles user_role
            JOIN public.roles role ON role.id = user_role.role_id
            WHERE user_role.user_id = profile.id
              AND ($3::uuid IS NULL OR role.application_id = $3)
          )
        ),
        user_issues AS (
          SELECT profile.id AS user_id, NULLIF(profile.full_name, '') AS display_name,
            'WITHOUT_ROLES'::text AS type,
            'No tiene asignaciones vigentes a roles activos.'::text AS reason,
            profile.active
          FROM scoped_users profile
          WHERE NOT EXISTS (
              SELECT 1
              FROM public.user_roles user_role
              JOIN public.roles role ON role.id = user_role.role_id AND role.active IS TRUE
              WHERE user_role.user_id = profile.id AND user_role.active IS TRUE
                AND ($3::uuid IS NULL OR role.application_id = $3)
            )

          UNION ALL
          SELECT profile.id, NULLIF(profile.full_name, ''), 'INACTIVE_PROFILE',
            'El perfil está inactivo; esto no demuestra un bloqueo de autenticación.',
            profile.active
          FROM scoped_users profile
          WHERE profile.active IS FALSE

          UNION ALL
          SELECT profile.id, NULLIF(profile.full_name, ''), 'WITHOUT_SESSIONS',
            'No se creó ninguna sesión en el período solicitado.',
            profile.active
          FROM scoped_users profile
          WHERE NOT EXISTS (
              SELECT 1 FROM public.user_sessions user_session
              WHERE user_session.user_id = profile.id
                AND user_session.login_at >= $1 AND user_session.login_at < $2
                AND ($3::uuid IS NULL OR user_session.application_id = $3)
            )
        ),
        summary AS (
          SELECT
            COUNT(*) FILTER (WHERE type = 'WITHOUT_ROLES')::int AS without_roles,
            COUNT(*) FILTER (WHERE type = 'INACTIVE_PROFILE')::int AS inactive_users,
            COUNT(*) FILTER (WHERE type = 'WITHOUT_SESSIONS')::int AS without_sessions
          FROM user_issues
        )
        SELECT
          (SELECT COUNT(*)::int FROM user_issues) AS total,
          (SELECT COUNT(*)::int FROM scoped_users) AS total_user,
          (SELECT without_roles FROM summary) AS without_roles,
          (SELECT inactive_users FROM summary) AS inactive_users,
          (SELECT without_sessions FROM summary) AS without_sessions,
          COALESCE((SELECT jsonb_agg(to_jsonb(page)) FROM (
            SELECT user_id, display_name, type, reason, active
            FROM user_issues
            ORDER BY type, display_name NULLS LAST, user_id
            LIMIT $4 OFFSET $5
          ) page), '[]'::jsonb) AS items`,
        [range.start, range.endExclusive, applicationId, limit, offset]
      ),
    ]);

    const catalog = catalogRows[0];
    const users = userRows[0];
    return {
      generated_at: new Date().toISOString(),
      period_start: range.start.toISOString(),
      period_end: range.endExclusive.toISOString(),
      application_id: applicationId,
      page: query.page,
      limit,
      catalogs_total: Number(catalog.total),
      catalogs_by_type: (catalog.summary ?? []).map((item) => ({
        type: item.type,
        total: Number(item.total),
        inactive: Number(item.inactive),
        orphaned: Number(item.orphaned),
      })),
      catalogs_by_application: (catalog.by_application ?? []).map((item) => ({
        application_id: item.application_id,
        total: Number(item.total),
        inactive: Number(item.inactive),
        orphaned: Number(item.orphaned),
      })),
      catalog_issues: catalog.items,
      relations_total: relationRows.length === 0 ? 0 : Number(relationRows[0].total),
      inactive_relations: relationRows[0]?.items ?? [],
      total_user: Number(users.total_user),
      users_without_roles_total: Number(users.without_roles),
      inactive_users_total: Number(users.inactive_users),
      users_without_sessions_total: Number(users.without_sessions),
      user_issues: users.items,
    };
  }
}
