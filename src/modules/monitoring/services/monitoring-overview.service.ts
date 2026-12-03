import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SessionsService } from '../../sessions/sessions.service';
import { MonitoringCountDto, MonitoringDashboardDto } from '../dto/monitoring-response.dto';
import { formatMonitoringDate } from '../monitoring-date.util';

interface CountRaw {
  total: number | string;
  active: number | string;
  inactive: number | string;
}

interface DashboardRaw {
  generated_at: Date | string;
  applications: CountRaw;
  roles: CountRaw;
  users: CountRaw;
  modules: CountRaw;
  resources: CountRaw;
  permissions: CountRaw;
  menus: CountRaw;
  menu_items: CountRaw;
  menu_item_associations: CountRaw;
  role_menus: CountRaw;
  user_roles: CountRaw;
}

@Injectable()
export class MonitoringOverviewService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly sessionsService: SessionsService
  ) {}

  async getDashboard(): Promise<MonitoringDashboardDto> {
    const [rows, sessionStats] = await Promise.all([
      this.dataSource.query<DashboardRaw[]>(`
      SELECT
        CURRENT_TIMESTAMP AS generated_at,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.applications) AS applications,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.roles) AS roles,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.user_profiles) AS users,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.modules) AS modules,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.resources) AS resources,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.permissions) AS permissions,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.menus) AS menus,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.menu_items) AS menu_items,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.menu_menu_items) AS menu_item_associations,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.role_menus) AS role_menus,
        (SELECT jsonb_build_object(
          'total', COUNT(*)::int,
          'active', COUNT(*) FILTER (WHERE active IS TRUE)::int,
          'inactive', COUNT(*) FILTER (WHERE active IS NOT TRUE)::int
        ) FROM public.user_roles) AS user_roles
    `),
      this.sessionsService.getStats(),
    ]);
    const [row] = rows;

    return {
      generatedAt: formatMonitoringDate(row.generated_at),
      applications: this.toCount(row.applications),
      roles: this.toCount(row.roles),
      users: this.toCount(row.users),
      modules: this.toCount(row.modules),
      resources: this.toCount(row.resources),
      permissions: this.toCount(row.permissions),
      menus: this.toCount(row.menus),
      menuItems: this.toCount(row.menu_items),
      menuItemAssociations: this.toCount(row.menu_item_associations),
      roleMenus: this.toCount(row.role_menus),
      userRoles: this.toCount(row.user_roles),
      activeSessions: sessionStats.active,
    };
  }

  private toCount(raw: CountRaw): MonitoringCountDto {
    return {
      total: Number(raw.total),
      active: Number(raw.active),
      inactive: Number(raw.inactive),
    };
  }
}
