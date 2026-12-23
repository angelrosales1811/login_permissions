import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AUDIT_ACTIONS } from '../../../common/constants/audit-actions.constant';
import {
  MonitoringApplicationsCatalogResponseDto,
  MonitoringApplicationsUsageResponseDto,
  MonitoringOrphanSummaryDto,
  MonitoringOrphansResponseDto,
  MonitoringRecentCatalogResponseDto,
  MonitoringTopUsedResponseDto,
} from '../dto/monitoring-response.dto';
import {
  MonitoringPageQueryDto,
  MonitoringPeriodLimitQueryDto,
  MonitoringRecentQueryDto,
} from '../dto/monitoring-query.dto';
import { formatMonitoringDate, getMonitoringRange } from '../monitoring-date.util';

interface ApplicationCatalogRaw {
  application_id: string;
  code: string;
  name: string;
  active: boolean;
  roles: number | string;
  users: number | string;
  modules: number | string;
  resources: number | string;
  permissions: number | string;
  menus: number | string;
  menu_items: number | string;
  menu_item_associations: number | string;
  role_menus: number | string;
  user_roles: number | string;
}

interface OrphansRaw {
  summary: Partial<Record<keyof MonitoringOrphanSummaryDto, number>>;
  total: number | string;
  details: Array<{
    type: keyof MonitoringOrphanSummaryDto;
    entity_id: string;
    entity_name: string | null;
  }>;
}

interface TopUsedRaw {
  entity_type: string;
  entity_name: string;
  hits: number | string;
  last_access: Date | string;
}

interface ApplicationUsageRaw {
  application_id: string;
  code: string;
  name: string;
  hits: number | string;
  last_access: Date | string;
}

interface RecentCatalogRaw {
  entity_type: string;
  name: string;
  created_at: Date | string;
  days_ago: number | string;
  active: boolean;
}

export const ORPHAN_ROWS_CTE = `
  WITH orphan_rows AS (
    SELECT 'rolesWithoutPermissions'::text AS type, role.id::text AS entity_id,
      role.internal_name::text AS entity_name, role.application_id
    FROM public.roles role
    WHERE role.active IS TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.role_permissions role_permission
        INNER JOIN public.resources resource
          ON resource.id = role_permission.resource_id
          AND resource.active IS TRUE
          AND resource.application_id = role_permission.application_id
        INNER JOIN public.permissions permission
          ON permission.id = role_permission.permission_id
          AND permission.active IS TRUE
        INNER JOIN public.applications application
          ON application.id = role_permission.application_id
          AND application.active IS TRUE
        WHERE role_permission.role_id = role.id
          AND role_permission.active IS TRUE
      )

    UNION ALL

    SELECT 'modulesWithoutResources', module.id::text, module.internal_name::text, module.application_id
    FROM public.modules module
    WHERE module.active IS TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.module_resources module_resource
        INNER JOIN public.resources resource
          ON resource.id = module_resource.resource_id
          AND resource.active IS TRUE
          AND resource.application_id = module.application_id
        INNER JOIN public.applications application
          ON application.id = module.application_id
          AND application.active IS TRUE
        WHERE module_resource.module_id = module.id
          AND module_resource.active IS TRUE
      )

    UNION ALL

    SELECT 'menusWithoutItems', menu.id::text, menu.internal_name::text, menu.application_id
    FROM public.menus menu
    WHERE menu.active IS TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.menu_menu_items menu_item_link
        INNER JOIN public.menu_items menu_item
          ON menu_item.id = menu_item_link.menu_item_id
          AND menu_item.application_id = menu_item_link.application_id
          AND menu_item.active IS TRUE
        WHERE menu_item_link.menu_id = menu.id
          AND menu_item_link.application_id = menu.application_id
          AND menu_item_link.active IS TRUE
      )

    UNION ALL

    SELECT 'menusWithoutRoles', menu.id::text, menu.internal_name::text, menu.application_id
    FROM public.menus menu
    WHERE menu.active IS TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.role_menus role_menu
        INNER JOIN public.roles role
          ON role.id = role_menu.role_id
          AND role.active IS TRUE
        INNER JOIN public.applications application
          ON application.id = role_menu.application_id
          AND application.active IS TRUE
        WHERE role_menu.menu_id = menu.id
          AND role_menu.application_id = menu.application_id
          AND role_menu.active IS TRUE
      )

    UNION ALL

    SELECT 'resourcesWithoutPermissions', resource.id::text, resource.internal_name::text, resource.application_id
    FROM public.resources resource
    WHERE resource.active IS TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.role_permissions role_permission
        INNER JOIN public.roles role
          ON role.id = role_permission.role_id
          AND role.active IS TRUE
        INNER JOIN public.permissions permission
          ON permission.id = role_permission.permission_id
          AND permission.active IS TRUE
        INNER JOIN public.applications application
          ON application.id = role_permission.application_id
          AND application.active IS TRUE
        WHERE role_permission.resource_id = resource.id
          AND role_permission.application_id = resource.application_id
          AND role_permission.active IS TRUE
      )

    UNION ALL

    SELECT 'usersWithoutRoles', profile.id::text, NULL::text, NULL::uuid
    FROM public.user_profiles profile
    WHERE profile.active IS TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.user_roles user_role
        INNER JOIN public.roles role
          ON role.id = user_role.role_id
          AND role.active IS TRUE
        WHERE user_role.user_id = profile.id
          AND user_role.active IS TRUE
      )
  )`;

const ORPHANS_CTE = `${ORPHAN_ROWS_CTE},
  summary AS (
    SELECT type, COUNT(*)::int AS total
    FROM orphan_rows
    GROUP BY type
  ),
  summary_json AS (
    SELECT jsonb_object_agg(checks.type, COALESCE(summary.total, 0)) AS summary
    FROM (
      VALUES
        ('rolesWithoutPermissions'),
        ('modulesWithoutResources'),
        ('menusWithoutItems'),
        ('menusWithoutRoles'),
        ('resourcesWithoutPermissions'),
        ('usersWithoutRoles')
    ) AS checks(type)
    LEFT JOIN summary ON summary.type = checks.type
  ),
  page_json AS (
    SELECT jsonb_agg(
      jsonb_build_object(
        'type', page.type,
        'entity_id', page.entity_id,
        'entity_name', page.entity_name
      )
      ORDER BY page.type, page.entity_name NULLS LAST, page.entity_id
    ) AS details
    FROM (
      SELECT type, entity_id, entity_name
      FROM orphan_rows
      ORDER BY type, entity_name NULLS LAST, entity_id
      LIMIT $1 OFFSET $2
    ) page
  )
`;

@Injectable()
export class MonitoringCatalogsService {
  constructor(private readonly dataSource: DataSource) {}

  async getByApplication(): Promise<MonitoringApplicationsCatalogResponseDto> {
    const rows = await this.dataSource.query<ApplicationCatalogRaw[]>(`
      WITH app_role_edges AS (
        SELECT role_permission.application_id, role_permission.role_id
        FROM public.role_permissions role_permission
        INNER JOIN public.roles role
          ON role.id = role_permission.role_id AND role.active IS TRUE
        INNER JOIN public.resources resource
          ON resource.id = role_permission.resource_id
          AND resource.active IS TRUE
          AND resource.application_id = role_permission.application_id
        INNER JOIN public.permissions permission
          ON permission.id = role_permission.permission_id AND permission.active IS TRUE
        INNER JOIN public.applications application
          ON application.id = role_permission.application_id AND application.active IS TRUE
        WHERE role_permission.active IS TRUE

        UNION

        SELECT role_module.application_id, role_module.role_id
        FROM public.role_modules role_module
        INNER JOIN public.roles role
          ON role.id = role_module.role_id AND role.active IS TRUE
        INNER JOIN public.modules module
          ON module.id = role_module.module_id
          AND module.active IS TRUE
          AND module.application_id = role_module.application_id
        INNER JOIN public.applications application
          ON application.id = role_module.application_id AND application.active IS TRUE
        WHERE role_module.active IS TRUE

        UNION

        SELECT role_menu.application_id, role_menu.role_id
        FROM public.role_menus role_menu
        INNER JOIN public.roles role
          ON role.id = role_menu.role_id AND role.active IS TRUE
        INNER JOIN public.menus menu
          ON menu.id = role_menu.menu_id
          AND menu.active IS TRUE
          AND menu.application_id = role_menu.application_id
        INNER JOIN public.applications application
          ON application.id = role_menu.application_id AND application.active IS TRUE
        WHERE role_menu.active IS TRUE
      ),
      app_user_role_edges AS (
        SELECT DISTINCT app_role.application_id, user_role.id AS user_role_id,
          user_role.user_id, user_role.role_id
        FROM app_role_edges app_role
        INNER JOIN public.user_roles user_role
          ON user_role.role_id = app_role.role_id AND user_role.active IS TRUE
        INNER JOIN public.user_profiles profile
          ON profile.id = user_role.user_id AND profile.active IS TRUE
      ),
      role_counts AS (
        SELECT application_id, COUNT(DISTINCT role_id)::int AS total
        FROM app_role_edges GROUP BY application_id
      ),
      user_role_counts AS (
        SELECT application_id, COUNT(DISTINCT user_role_id)::int AS total,
          COUNT(DISTINCT user_id)::int AS users
        FROM app_user_role_edges GROUP BY application_id
      ),
      module_counts AS (
        SELECT application_id, COUNT(*)::int AS total
        FROM public.modules WHERE active IS TRUE GROUP BY application_id
      ),
      resource_counts AS (
        SELECT application_id, COUNT(*)::int AS total
        FROM public.resources WHERE active IS TRUE GROUP BY application_id
      ),
      permission_counts AS (
        SELECT role_permission.application_id, COUNT(DISTINCT permission.id)::int AS total
        FROM public.role_permissions role_permission
        INNER JOIN public.roles role
          ON role.id = role_permission.role_id AND role.active IS TRUE
        INNER JOIN public.resources resource
          ON resource.id = role_permission.resource_id
          AND resource.active IS TRUE
          AND resource.application_id = role_permission.application_id
        INNER JOIN public.permissions permission
          ON permission.id = role_permission.permission_id AND permission.active IS TRUE
        INNER JOIN public.applications application
          ON application.id = role_permission.application_id AND application.active IS TRUE
        WHERE role_permission.active IS TRUE
        GROUP BY role_permission.application_id
      ),
      menu_counts AS (
        SELECT application_id, COUNT(*)::int AS total
        FROM public.menus WHERE active IS TRUE GROUP BY application_id
      ),
      menu_item_counts AS (
        SELECT application_id, COUNT(*)::int AS total
        FROM public.menu_items
        WHERE active IS TRUE
        GROUP BY application_id
      ),
      menu_item_association_counts AS (
        SELECT application_id, COUNT(*)::int AS total
        FROM public.menu_menu_items
        WHERE active IS TRUE
        GROUP BY application_id
      ),
      role_menu_counts AS (
        SELECT role_menu.application_id, COUNT(*)::int AS total
        FROM public.role_menus role_menu
        INNER JOIN public.roles role
          ON role.id = role_menu.role_id AND role.active IS TRUE
        INNER JOIN public.menus menu
          ON menu.id = role_menu.menu_id
          AND menu.active IS TRUE
          AND menu.application_id = role_menu.application_id
        WHERE role_menu.active IS TRUE
        GROUP BY role_menu.application_id
      )
      SELECT
        application.id AS application_id,
        application.code,
        application.name,
        application.active,
        COALESCE(role_counts.total, 0)::int AS roles,
        COALESCE(user_role_counts.users, 0)::int AS users,
        COALESCE(module_counts.total, 0)::int AS modules,
        COALESCE(resource_counts.total, 0)::int AS resources,
        COALESCE(permission_counts.total, 0)::int AS permissions,
        COALESCE(menu_counts.total, 0)::int AS menus,
        COALESCE(menu_item_counts.total, 0)::int AS menu_items,
        COALESCE(menu_item_association_counts.total, 0)::int AS menu_item_associations,
        COALESCE(role_menu_counts.total, 0)::int AS role_menus,
        COALESCE(user_role_counts.total, 0)::int AS user_roles
      FROM public.applications application
      LEFT JOIN role_counts ON role_counts.application_id = application.id
      LEFT JOIN user_role_counts ON user_role_counts.application_id = application.id
      LEFT JOIN module_counts ON module_counts.application_id = application.id
      LEFT JOIN resource_counts ON resource_counts.application_id = application.id
      LEFT JOIN permission_counts ON permission_counts.application_id = application.id
      LEFT JOIN menu_counts ON menu_counts.application_id = application.id
      LEFT JOIN menu_item_counts ON menu_item_counts.application_id = application.id
      LEFT JOIN menu_item_association_counts
        ON menu_item_association_counts.application_id = application.id
      LEFT JOIN role_menu_counts ON role_menu_counts.application_id = application.id
      ORDER BY application.name, application.id
    `);

    return {
      generatedAt: formatMonitoringDate(new Date()),
      applications: rows.map((row) => ({
        applicationId: row.application_id,
        code: row.code,
        name: row.name,
        active: row.active,
        roles: Number(row.roles),
        users: Number(row.users),
        modules: Number(row.modules),
        resources: Number(row.resources),
        permissions: Number(row.permissions),
        menus: Number(row.menus),
        menuItems: Number(row.menu_items),
        menuItemAssociations: Number(row.menu_item_associations),
        roleMenus: Number(row.role_menus),
        userRoles: Number(row.user_roles),
      })),
    };
  }

  async getOrphans(query: MonitoringPageQueryDto): Promise<MonitoringOrphansResponseDto> {
    const offset = (query.page - 1) * query.limit;
    const [row] = await this.dataSource.query<OrphansRaw[]>(
      `${ORPHANS_CTE}
      SELECT
        summary_json.summary,
        (SELECT COUNT(*)::int FROM orphan_rows) AS total,
        COALESCE(page_json.details, '[]'::jsonb) AS details
      FROM summary_json CROSS JOIN page_json`,
      [query.limit, offset]
    );
    const summary = row.summary;

    return {
      generatedAt: formatMonitoringDate(new Date()),
      summary: {
        rolesWithoutPermissions: Number(summary.rolesWithoutPermissions ?? 0),
        modulesWithoutResources: Number(summary.modulesWithoutResources ?? 0),
        menusWithoutItems: Number(summary.menusWithoutItems ?? 0),
        menusWithoutRoles: Number(summary.menusWithoutRoles ?? 0),
        resourcesWithoutPermissions: Number(summary.resourcesWithoutPermissions ?? 0),
        usersWithoutRoles: Number(summary.usersWithoutRoles ?? 0),
      },
      total: Number(row.total),
      page: query.page,
      limit: query.limit,
      details: row.details.map((detail) => ({
        type: detail.type,
        entityId: detail.entity_id,
        entityName: detail.entity_name,
      })),
    };
  }

  async getTopUsed(query: MonitoringPeriodLimitQueryDto): Promise<MonitoringTopUsedResponseDto> {
    const range = getMonitoringRange(query, query.days);
    const rows = await this.dataSource.query<TopUsedRaw[]>(
      `SELECT
        COALESCE(NULLIF(module_name, ''), 'UNKNOWN') AS entity_type,
        regexp_replace(
          split_part(COALESCE(endpoint, ''), '?', 1),
          '/[0-9A-Fa-f-]{36}',
          '/:id',
          'g'
        ) AS entity_name,
        COUNT(*)::int AS hits,
        MAX(created_at) AS last_access
      FROM security.user_access_log
      WHERE ${range.explicit ? '($1::timestamptz IS NULL OR created_at >= $1) AND ($4::timestamptz IS NULL OR created_at < $4)' : 'created_at >= $1'}
        AND action = $2
        AND COALESCE(module_name, '') NOT IN ('MONITORING', 'resource_monitoring')
        AND COALESCE(endpoint, '') NOT LIKE '%/monitoring/%'
        AND (
          split_part(COALESCE(endpoint, ''), '?', 1) LIKE '%/applications%'
          OR split_part(COALESCE(endpoint, ''), '?', 1) LIKE '%/roles%'
          OR split_part(COALESCE(endpoint, ''), '?', 1) LIKE '%/modules%'
          OR split_part(COALESCE(endpoint, ''), '?', 1) LIKE '%/resources%'
          OR split_part(COALESCE(endpoint, ''), '?', 1) LIKE '%/permissions%'
          OR split_part(COALESCE(endpoint, ''), '?', 1) LIKE '%/navigation%'
          OR split_part(COALESCE(endpoint, ''), '?', 1) LIKE '%/users%'
        )
      GROUP BY entity_type, entity_name
      ORDER BY hits DESC, last_access DESC, entity_type, entity_name
      LIMIT $3`,
      [
        range.start,
        AUDIT_ACTIONS.ACCESS,
        query.limit,
        ...(range.explicit ? [range.endExclusive] : []),
      ]
    );

    return {
      generatedAt: formatMonitoringDate(new Date()),
      days: query.days,
      items: rows.map((row) => ({
        entityType: row.entity_type,
        entityName: row.entity_name,
        hits: Number(row.hits),
        lastAccess: formatMonitoringDate(row.last_access),
      })),
    };
  }

  async getTopUsedApplications(
    query: MonitoringPeriodLimitQueryDto
  ): Promise<MonitoringApplicationsUsageResponseDto> {
    const range = getMonitoringRange(query, query.days);
    const rows = await this.dataSource.query<ApplicationUsageRaw[]>(
      `SELECT
        application.id AS application_id,
        application.code,
        application.name,
        COUNT(*)::int AS hits,
        MAX(access_log.created_at) AS last_access
      FROM security.user_access_log access_log
      INNER JOIN public.applications application
        ON application.id = access_log.application_id
      WHERE ${range.explicit ? '($1::timestamptz IS NULL OR access_log.created_at >= $1) AND ($4::timestamptz IS NULL OR access_log.created_at < $4)' : 'access_log.created_at >= $1'}
        AND access_log.action = $2
        AND COALESCE(access_log.module_name, '') NOT IN ('MONITORING', 'resource_monitoring')
        AND COALESCE(access_log.endpoint, '') NOT LIKE '%/monitoring/%'
      GROUP BY application.id, application.code, application.name
      ORDER BY hits DESC, last_access DESC, application.name, application.id
      LIMIT $3`,
      [
        range.start,
        AUDIT_ACTIONS.ACCESS,
        query.limit,
        ...(range.explicit ? [range.endExclusive] : []),
      ]
    );

    return {
      generatedAt: formatMonitoringDate(new Date()),
      days: query.days,
      items: rows.map((row) => ({
        applicationId: row.application_id,
        code: row.code,
        name: row.name,
        hits: Number(row.hits),
        lastAccess: formatMonitoringDate(row.last_access),
      })),
    };
  }

  async getRecent(query: MonitoringRecentQueryDto): Promise<MonitoringRecentCatalogResponseDto> {
    const range = getMonitoringRange(query, query.days);
    const rows = await this.dataSource.query<RecentCatalogRaw[]>(
      `WITH recent_catalog AS (
        SELECT 'applications'::text AS entity_type, name, created_at, COALESCE(active, FALSE) AS active, id::text AS id
        FROM public.applications
        UNION ALL
        SELECT 'roles', external_name, created_at, COALESCE(active, FALSE), id::text
        FROM public.roles
        UNION ALL
        SELECT 'modules', external_name, created_at, COALESCE(active, FALSE), id::text
        FROM public.modules
        UNION ALL
        SELECT 'resources', external_name, created_at, COALESCE(active, FALSE), id::text
        FROM public.resources
        UNION ALL
        SELECT 'permissions', COALESCE(external_name, internal_name), created_at, COALESCE(active, FALSE), id::text
        FROM public.permissions
        UNION ALL
        SELECT 'menus', external_name, created_at, COALESCE(active, FALSE), id::text
        FROM public.menus
        UNION ALL
        SELECT 'menuItems', external_name, created_at, COALESCE(active, FALSE), id::text
        FROM public.menu_items
      )
      SELECT
        entity_type,
        name,
        created_at,
        FLOOR(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - created_at)) / 86400)::int AS days_ago,
        active
      FROM recent_catalog
      WHERE ${range.explicit ? '($1::timestamptz IS NULL OR created_at >= $1) AND ($3::timestamptz IS NULL OR created_at < $3)' : 'created_at >= $1 AND created_at <= CURRENT_TIMESTAMP'}
      ORDER BY created_at DESC, entity_type, id
      LIMIT $2`,
      [range.start, query.limit, ...(range.explicit ? [range.endExclusive] : [])]
    );

    return {
      generatedAt: formatMonitoringDate(new Date()),
      days: query.days,
      items: rows.map((row) => ({
        entityType: row.entity_type,
        name: row.name,
        createdAt: formatMonitoringDate(row.created_at),
        daysAgo: Number(row.days_ago),
        active: row.active,
      })),
    };
  }
}
