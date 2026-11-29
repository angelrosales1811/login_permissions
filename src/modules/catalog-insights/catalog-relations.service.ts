import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import {
  CatalogRelatedUserDto,
  CatalogRelationItemDto,
  CatalogRelationsResponseDto,
} from '../../common/dto/catalog-relations-response.dto';
import { CatalogUsersResponseDto } from '../../common/dto/catalog-users-response.dto';

export type CatalogEntityType =
  'application' | 'role' | 'module' | 'resource' | 'permission' | 'menu';

type RelationCategory =
  | 'related_applications'
  | 'related_roles'
  | 'related_modules'
  | 'related_resources'
  | 'related_permissions'
  | 'related_menus'
  | 'related_menu_items'
  | 'related_users';

interface CatalogEntityRow {
  id: string;
  label: string;
  active: boolean;
}

interface CatalogRelationRow extends CatalogEntityRow {
  relation: RelationCategory;
  email: string | null;
  username: string | null;
}

interface CatalogUserRow {
  id: string;
  email: string;
  display_name: string | null;
  active: boolean;
}

const ROOT_CATALOGS: Record<CatalogEntityType, { table: string; labelExpression: string }> = {
  application: { table: 'applications', labelExpression: 'name' },
  role: { table: 'roles', labelExpression: 'external_name' },
  module: { table: 'modules', labelExpression: 'external_name' },
  resource: { table: 'resources', labelExpression: 'external_name' },
  permission: {
    table: 'permissions',
    labelExpression: `external_name || ' (' || permission_code || ')'`,
  },
  menu: { table: 'menus', labelExpression: 'external_name' },
};

@Injectable()
export class CatalogRelationsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getApplicationRelations(
    id: string,
    filters?: CatalogFilterDto
  ): Promise<CatalogRelationsResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT 'related_roles'::text AS relation, r.id::text AS id, r.external_name AS label,
        r.active, NULL::text AS email, NULL::text AS username
      FROM public.roles r
      WHERE (
        EXISTS (SELECT 1 FROM public.role_modules rm WHERE rm.role_id = r.id AND rm.application_id = $1${a('rm', includeInactive)})
        OR EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = r.id AND rp.application_id = $1${a('rp', includeInactive)})
      )${a('r', includeInactive)}
      UNION
      SELECT 'related_modules', m.id::text, m.external_name, m.active, NULL::text, NULL::text
      FROM public.modules m
      WHERE m.application_id = $1${a('m', includeInactive)}
      UNION
      SELECT 'related_resources', r.id::text, r.external_name, r.active, NULL::text, NULL::text
      FROM public.resources r
      WHERE r.application_id = $1${a('r', includeInactive)}
      UNION
      SELECT 'related_permissions', p.id::text, p.external_name || ' (' || p.permission_code || ')',
        p.active, NULL::text, NULL::text
      FROM public.permissions p
      JOIN public.role_permissions rp ON rp.permission_id = p.id
      WHERE rp.application_id = $1${a('rp', includeInactive)}${a('p', includeInactive)}
      UNION
      SELECT 'related_menus', m.id::text, m.external_name, m.active, NULL::text, NULL::text
      FROM public.menus m
      WHERE m.application_id = $1${a('m', includeInactive)}
      UNION
      SELECT 'related_menu_items', mi.id::text, mi.external_name, mi.active, NULL::text, NULL::text
      FROM public.menu_items mi
      WHERE mi.application_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_users', u.id::text, COALESCE(NULLIF(u.full_name, ''), u.email), u.active, u.email, NULL::text
      FROM public.user_profiles u
      WHERE EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.roles r ON r.id = ur.role_id${a('r', includeInactive)}
        WHERE ur.user_id = u.id${a('ur', includeInactive)}
          AND (
            EXISTS (SELECT 1 FROM public.role_modules rm WHERE rm.role_id = r.id AND rm.application_id = $1${a('rm', includeInactive)})
            OR EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = r.id AND rp.application_id = $1${a('rp', includeInactive)})
          )
      )${a('u', includeInactive)}
    `;

    return this.queryRelations('application', id, sql, includeInactive);
  }

  async getRoleRelations(
    id: string,
    filters?: CatalogFilterDto
  ): Promise<CatalogRelationsResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT 'related_applications'::text AS relation, app.id::text AS id, app.name AS label,
        app.active, NULL::text AS email, NULL::text AS username
      FROM public.applications app
      WHERE (
        EXISTS (SELECT 1 FROM public.role_modules rm WHERE rm.role_id = $1 AND rm.application_id = app.id${a('rm', includeInactive)})
        OR EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = $1 AND rp.application_id = app.id${a('rp', includeInactive)})
      )${a('app', includeInactive)}
      UNION
      SELECT 'related_modules', m.id::text, m.external_name, m.active, NULL::text, NULL::text
      FROM public.role_modules rm
      JOIN public.modules m ON m.id = rm.module_id${a('m', includeInactive)}
      WHERE rm.role_id = $1${a('rm', includeInactive)}
      UNION
      SELECT 'related_resources', res.id::text, res.external_name, res.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.resources res ON res.id = rp.resource_id${a('res', includeInactive)}
      WHERE rp.role_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_permissions', p.id::text, p.external_name || ' (' || p.permission_code || ')',
        p.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.id = rp.permission_id${a('p', includeInactive)}
      WHERE rp.role_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_menus', menu.id::text, menu.external_name, menu.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.menu_permissions mp ON mp.permission_id = rp.permission_id
        AND mp.application_id = rp.application_id${a('mp', includeInactive)}
      JOIN public.menu_items mi ON mi.id = mp.menu_item_id${a('mi', includeInactive)}
      JOIN public.menus menu ON menu.id = mi.menu_id${a('menu', includeInactive)}
      WHERE rp.role_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_menu_items', mi.id::text, mi.external_name, mi.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.menu_permissions mp ON mp.permission_id = rp.permission_id
        AND mp.application_id = rp.application_id${a('mp', includeInactive)}
      JOIN public.menu_items mi ON mi.id = mp.menu_item_id${a('mi', includeInactive)}
      WHERE rp.role_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_users', u.id::text, COALESCE(NULLIF(u.full_name, ''), u.email), u.active, u.email, NULL::text
      FROM public.user_roles ur
      JOIN public.user_profiles u ON u.id = ur.user_id${a('u', includeInactive)}
      WHERE ur.role_id = $1${a('ur', includeInactive)}
    `;

    return this.queryRelations('role', id, sql, includeInactive);
  }

  async getModuleRelations(
    id: string,
    filters?: CatalogFilterDto
  ): Promise<CatalogRelationsResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT 'related_applications'::text AS relation, app.id::text AS id, app.name AS label,
        app.active, NULL::text AS email, NULL::text AS username
      FROM public.modules m
      JOIN public.applications app ON app.id = m.application_id${a('app', includeInactive)}
      WHERE m.id = $1${a('m', includeInactive)}
      UNION
      SELECT 'related_roles', r.id::text, r.external_name, r.active, NULL::text, NULL::text
      FROM public.role_modules rm
      JOIN public.roles r ON r.id = rm.role_id${a('r', includeInactive)}
      WHERE rm.module_id = $1${a('rm', includeInactive)}
      UNION
      SELECT 'related_resources', res.id::text, res.external_name, res.active, NULL::text, NULL::text
      FROM public.module_resources mr
      JOIN public.resources res ON res.id = mr.resource_id${a('res', includeInactive)}
      WHERE mr.module_id = $1${a('mr', includeInactive)}
      UNION
      SELECT 'related_permissions', p.id::text, p.external_name || ' (' || p.permission_code || ')',
        p.active, NULL::text, NULL::text
      FROM public.role_modules rm
      JOIN public.role_permissions rp ON rp.role_id = rm.role_id${a('rp', includeInactive)}
      JOIN public.module_resources mr ON mr.module_id = rm.module_id AND mr.resource_id = rp.resource_id${a('mr', includeInactive)}
      JOIN public.permissions p ON p.id = rp.permission_id${a('p', includeInactive)}
      WHERE rm.module_id = $1${a('rm', includeInactive)}
      UNION
      SELECT 'related_menus', menu.id::text, menu.external_name, menu.active, NULL::text, NULL::text
      FROM public.menu_items mi
      JOIN public.menus menu ON menu.id = mi.menu_id${a('menu', includeInactive)}
      WHERE mi.module_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_menu_items', mi.id::text, mi.external_name, mi.active, NULL::text, NULL::text
      FROM public.menu_items mi
      WHERE mi.module_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_users', u.id::text, COALESCE(NULLIF(u.full_name, ''), u.email), u.active, u.email, NULL::text
      FROM public.user_profiles u
      JOIN public.user_roles ur ON ur.user_id = u.id${a('ur', includeInactive)}
      JOIN public.roles r ON r.id = ur.role_id${a('r', includeInactive)}
      JOIN public.role_modules rm ON rm.role_id = r.id${a('rm', includeInactive)}
      WHERE rm.module_id = $1${a('u', includeInactive)}
    `;

    return this.queryRelations('module', id, sql, includeInactive);
  }

  async getResourceRelations(
    id: string,
    filters?: CatalogFilterDto
  ): Promise<CatalogRelationsResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT 'related_applications'::text AS relation, app.id::text AS id, app.name AS label,
        app.active, NULL::text AS email, NULL::text AS username
      FROM public.resources res
      JOIN public.applications app ON app.id = res.application_id${a('app', includeInactive)}
      WHERE res.id = $1${a('res', includeInactive)}
      UNION
      SELECT 'related_modules', m.id::text, m.external_name, m.active, NULL::text, NULL::text
      FROM public.module_resources mr
      JOIN public.modules m ON m.id = mr.module_id${a('m', includeInactive)}
      WHERE mr.resource_id = $1${a('mr', includeInactive)}
      UNION
      SELECT 'related_roles', r.id::text, r.external_name, r.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.roles r ON r.id = rp.role_id${a('r', includeInactive)}
      WHERE rp.resource_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_permissions', p.id::text, p.external_name || ' (' || p.permission_code || ')',
        p.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.id = rp.permission_id${a('p', includeInactive)}
      WHERE rp.resource_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_menus', menu.id::text, menu.external_name, menu.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.menu_permissions mp ON mp.permission_id = rp.permission_id
        AND mp.application_id = rp.application_id${a('mp', includeInactive)}
      JOIN public.menu_items mi ON mi.id = mp.menu_item_id${a('mi', includeInactive)}
      JOIN public.menus menu ON menu.id = mi.menu_id${a('menu', includeInactive)}
      WHERE rp.resource_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_menu_items', mi.id::text, mi.external_name, mi.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.menu_permissions mp ON mp.permission_id = rp.permission_id
        AND mp.application_id = rp.application_id${a('mp', includeInactive)}
      JOIN public.menu_items mi ON mi.id = mp.menu_item_id${a('mi', includeInactive)}
      WHERE rp.resource_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_users', u.id::text, COALESCE(NULLIF(u.full_name, ''), u.email), u.active, u.email, NULL::text
      FROM public.user_profiles u
      JOIN public.user_roles ur ON ur.user_id = u.id${a('ur', includeInactive)}
      JOIN public.roles r ON r.id = ur.role_id${a('r', includeInactive)}
      JOIN public.role_permissions rp ON rp.role_id = r.id${a('rp', includeInactive)}
      WHERE rp.resource_id = $1${a('u', includeInactive)}
    `;

    return this.queryRelations('resource', id, sql, includeInactive);
  }

  async getPermissionRelations(
    id: string,
    filters?: CatalogFilterDto
  ): Promise<CatalogRelationsResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT 'related_applications'::text AS relation, app.id::text AS id, app.name AS label,
        app.active, NULL::text AS email, NULL::text AS username
      FROM public.role_permissions rp
      JOIN public.applications app ON app.id = rp.application_id${a('app', includeInactive)}
      WHERE rp.permission_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_roles', r.id::text, r.external_name, r.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.roles r ON r.id = rp.role_id${a('r', includeInactive)}
      WHERE rp.permission_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_resources', res.id::text, res.external_name, res.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.resources res ON res.id = rp.resource_id${a('res', includeInactive)}
      WHERE rp.permission_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_modules', m.id::text, m.external_name, m.active, NULL::text, NULL::text
      FROM public.role_permissions rp
      JOIN public.role_modules rm ON rm.role_id = rp.role_id${a('rm', includeInactive)}
      JOIN public.module_resources mr ON mr.module_id = rm.module_id AND mr.resource_id = rp.resource_id${a('mr', includeInactive)}
      JOIN public.modules m ON m.id = rm.module_id${a('m', includeInactive)}
      WHERE rp.permission_id = $1${a('rp', includeInactive)}
      UNION
      SELECT 'related_menus', menu.id::text, menu.external_name, menu.active, NULL::text, NULL::text
      FROM public.menu_permissions mp
      JOIN public.menu_items mi ON mi.id = mp.menu_item_id${a('mi', includeInactive)}
      JOIN public.menus menu ON menu.id = mi.menu_id${a('menu', includeInactive)}
      WHERE mp.permission_id = $1${a('mp', includeInactive)}
      UNION
      SELECT 'related_menu_items', mi.id::text, mi.external_name, mi.active, NULL::text, NULL::text
      FROM public.menu_permissions mp
      JOIN public.menu_items mi ON mi.id = mp.menu_item_id${a('mi', includeInactive)}
      WHERE mp.permission_id = $1${a('mp', includeInactive)}
      UNION
      SELECT 'related_users', u.id::text, COALESCE(NULLIF(u.full_name, ''), u.email), u.active, u.email, NULL::text
      FROM public.user_profiles u
      JOIN public.user_roles ur ON ur.user_id = u.id${a('ur', includeInactive)}
      JOIN public.roles r ON r.id = ur.role_id${a('r', includeInactive)}
      JOIN public.role_permissions rp ON rp.role_id = r.id${a('rp', includeInactive)}
      WHERE rp.permission_id = $1${a('u', includeInactive)}
    `;

    return this.queryRelations('permission', id, sql, includeInactive);
  }

  async getMenuRelations(
    id: string,
    filters?: CatalogFilterDto
  ): Promise<CatalogRelationsResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT 'related_applications'::text AS relation, app.id::text AS id, app.name AS label,
        app.active, NULL::text AS email, NULL::text AS username
      FROM public.menus menu
      JOIN public.applications app ON app.id = menu.application_id${a('app', includeInactive)}
      WHERE menu.id = $1${a('menu', includeInactive)}
      UNION
      SELECT 'related_modules', m.id::text, m.external_name, m.active, NULL::text, NULL::text
      FROM public.menu_items mi
      JOIN public.modules m ON m.id = mi.module_id${a('m', includeInactive)}
      WHERE mi.menu_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_roles', r.id::text, r.external_name, r.active, NULL::text, NULL::text
      FROM public.menu_items mi
      JOIN public.menu_permissions mp ON mp.menu_item_id = mi.id${a('mp', includeInactive)}
      JOIN public.role_permissions rp ON rp.permission_id = mp.permission_id
        AND rp.application_id = mp.application_id${a('rp', includeInactive)}
      JOIN public.roles r ON r.id = rp.role_id${a('r', includeInactive)}
      WHERE mi.menu_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_resources', res.id::text, res.external_name, res.active, NULL::text, NULL::text
      FROM public.menu_items mi
      JOIN public.menu_permissions mp ON mp.menu_item_id = mi.id${a('mp', includeInactive)}
      JOIN public.role_permissions rp ON rp.permission_id = mp.permission_id
        AND rp.application_id = mp.application_id${a('rp', includeInactive)}
      JOIN public.resources res ON res.id = rp.resource_id${a('res', includeInactive)}
      WHERE mi.menu_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_permissions', p.id::text, p.external_name || ' (' || p.permission_code || ')',
        p.active, NULL::text, NULL::text
      FROM public.menu_items mi
      JOIN public.menu_permissions mp ON mp.menu_item_id = mi.id${a('mp', includeInactive)}
      JOIN public.permissions p ON p.id = mp.permission_id${a('p', includeInactive)}
      WHERE mi.menu_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_menu_items', mi.id::text, mi.external_name, mi.active, NULL::text, NULL::text
      FROM public.menu_items mi
      WHERE mi.menu_id = $1${a('mi', includeInactive)}
      UNION
      SELECT 'related_users', u.id::text, COALESCE(NULLIF(u.full_name, ''), u.email), u.active, u.email, NULL::text
      FROM public.user_profiles u
      JOIN public.user_roles ur ON ur.user_id = u.id${a('ur', includeInactive)}
      JOIN public.roles r ON r.id = ur.role_id${a('r', includeInactive)}
      JOIN public.role_modules rm ON rm.role_id = r.id${a('rm', includeInactive)}
      JOIN public.menu_items mi ON mi.module_id = rm.module_id${a('mi', includeInactive)}
      JOIN public.menu_permissions mp ON mp.menu_item_id = mi.id${a('mp', includeInactive)}
      JOIN security.permission_cache pc ON pc.user_id = u.id
        AND pc.permission_id = mp.permission_id
        AND pc.application_id = mi.application_id${a('pc', includeInactive)}
      WHERE mi.menu_id = $1
        AND mp.application_id = mi.application_id${a('u', includeInactive)}
    `;

    return this.queryRelations('menu', id, sql, includeInactive);
  }

  async getApplicationUsers(
    id: string,
    filters?: CatalogFilterDto
  ): Promise<CatalogUsersResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT DISTINCT u.id::text AS id, u.email,
        NULLIF(u.full_name, '') AS display_name, u.active
      FROM public.user_profiles u
      JOIN public.user_roles ur ON ur.user_id = u.id${a('ur', includeInactive)}
      JOIN public.roles r ON r.id = ur.role_id${a('r', includeInactive)}
      WHERE (
        EXISTS (SELECT 1 FROM public.role_modules rm WHERE rm.role_id = r.id AND rm.application_id = $1${a('rm', includeInactive)})
        OR EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = r.id AND rp.application_id = $1${a('rp', includeInactive)})
      )${a('u', includeInactive)}
      ORDER BY id
    `;

    return this.queryUsers('application', id, sql, includeInactive);
  }

  async getRoleUsers(id: string, filters?: CatalogFilterDto): Promise<CatalogUsersResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT DISTINCT u.id::text AS id, u.email,
        NULLIF(u.full_name, '') AS display_name, u.active
      FROM public.user_roles ur
      JOIN public.user_profiles u ON u.id = ur.user_id${a('u', includeInactive)}
      WHERE ur.role_id = $1${a('ur', includeInactive)}
      ORDER BY id
    `;

    return this.queryUsers('role', id, sql, includeInactive);
  }

  async getMenuUsers(id: string, filters?: CatalogFilterDto): Promise<CatalogUsersResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const a = this.active;
    const sql = `
      SELECT DISTINCT u.id::text AS id, u.email,
        NULLIF(u.full_name, '') AS display_name, u.active
      FROM public.user_profiles u
      JOIN public.user_roles ur ON ur.user_id = u.id${a('ur', includeInactive)}
      JOIN public.roles r ON r.id = ur.role_id${a('r', includeInactive)}
      JOIN public.role_modules rm ON rm.role_id = r.id${a('rm', includeInactive)}
      JOIN public.menu_items mi ON mi.module_id = rm.module_id${a('mi', includeInactive)}
      JOIN public.menu_permissions mp ON mp.menu_item_id = mi.id
        AND mp.application_id = mi.application_id${a('mp', includeInactive)}
      JOIN security.permission_cache pc ON pc.user_id = u.id
        AND pc.permission_id = mp.permission_id AND pc.application_id = mi.application_id${a('pc', includeInactive)}
      WHERE mi.menu_id = $1${a('u', includeInactive)}
      ORDER BY id
    `;

    return this.queryUsers('menu', id, sql, includeInactive);
  }

  async getEntitySummary(
    entityType: CatalogEntityType,
    id: string,
    includeInactive = false
  ): Promise<CatalogRelationItemDto> {
    const catalog = ROOT_CATALOGS[entityType];
    const activeFilter = includeInactive ? '' : ' AND active = TRUE';
    const rows = await this.dataSource.query<CatalogEntityRow[]>(
      `SELECT id::text AS id, ${catalog.labelExpression} AS label, active
       FROM public.${catalog.table}
       WHERE id = $1${activeFilter}`,
      [id]
    );
    const entity = rows[0];
    if (!entity) {
      throw new NotFoundException(`${entityType} with id ${id} was not found`);
    }

    return entity;
  }

  private async queryRelations(
    entityType: CatalogEntityType,
    id: string,
    sql: string,
    includeInactive: boolean
  ): Promise<CatalogRelationsResponseDto> {
    await this.getEntitySummary(entityType, id, includeInactive);
    const rows = await this.dataSource.query<CatalogRelationRow[]>(
      `SELECT relation, id, label, active, email, username
       FROM (${sql}) AS relations
       ORDER BY relation, label, id`,
      [id]
    );
    const response: CatalogRelationsResponseDto = {
      entity_type: entityType,
      entity_id: id,
      related_applications: [],
      related_roles: [],
      related_modules: [],
      related_resources: [],
      related_permissions: [],
      related_menus: [],
      related_menu_items: [],
      related_users: [],
    };

    for (const row of rows) {
      if (row.relation === 'related_users') {
        response.related_users.push(this.toRelatedUser(row));
      } else {
        response[row.relation].push({
          id: row.id,
          label: row.label,
          active: row.active,
        });
      }
    }

    return response;
  }

  private async queryUsers(
    entityType: CatalogEntityType,
    id: string,
    sql: string,
    includeInactive: boolean
  ): Promise<CatalogUsersResponseDto> {
    await this.getEntitySummary(entityType, id, includeInactive);
    const rows = await this.dataSource.query<CatalogUserRow[]>(sql, [id]);
    const users = rows.map((row) =>
      this.toRelatedUser({ ...row, label: row.display_name ?? row.email, username: null })
    );

    return {
      entity_type: entityType,
      entity_id: id,
      total_users: users.length,
      users,
    };
  }

  private toRelatedUser(
    row: CatalogEntityRow & { email: string | null; username: string | null }
  ): CatalogRelatedUserDto {
    return {
      id: row.id,
      username: row.username,
      email: row.email ?? '',
      display_name: row.label,
      active: row.active,
    };
  }

  private active(this: void, alias: string, includeInactive: boolean): string {
    return includeInactive ? '' : ` AND ${alias}.active = TRUE`;
  }
}
