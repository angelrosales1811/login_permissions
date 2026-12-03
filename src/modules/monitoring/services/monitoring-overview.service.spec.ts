import { DataSource } from 'typeorm';
import { SessionsService } from '../../sessions/sessions.service';
import { MonitoringOverviewService } from './monitoring-overview.service';

describe('MonitoringOverviewService', () => {
  it('returns aggregated catalog counts and reuses the sessions statistics service', async () => {
    const count = { total: 3, active: 2, inactive: 1 };
    const query = jest.fn<Promise<unknown>, [string, unknown[]?]>().mockResolvedValue([
      {
        generated_at: new Date('2026-12-01T12:00:00.000Z'),
        applications: count,
        roles: count,
        users: count,
        modules: count,
        resources: count,
        permissions: count,
        menus: count,
        menu_items: count,
        menu_item_associations: count,
        role_menus: count,
        user_roles: count,
      },
    ]);
    const dataSource = {
      query,
    };
    const sessionsService = {
      getStats: jest.fn().mockResolvedValue({ total: 4, active: 1, inactive: 3 }),
    };
    const service = new MonitoringOverviewService(
      dataSource as unknown as DataSource,
      sessionsService as unknown as SessionsService
    );

    await expect(service.getDashboard()).resolves.toMatchObject({
      generatedAt: '1 de diciembre de 2026 a las 06:00 horas',
      applications: count,
      menuItems: count,
      menuItemAssociations: count,
      roleMenus: count,
      userRoles: count,
      activeSessions: 1,
    });

    expect(dataSource.query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('SELECT');
    expect(query.mock.calls[0][0]).toContain('FROM public.menu_menu_items');
    expect(sessionsService.getStats).toHaveBeenCalledTimes(1);
  });
});
