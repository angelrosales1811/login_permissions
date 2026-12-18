import { DataSource } from 'typeorm';
import {
  MonitoringPageQueryDto,
  MonitoringPeriodLimitQueryDto,
  MonitoringRecentQueryDto,
} from '../dto/monitoring-query.dto';
import { MonitoringCatalogsService } from './monitoring-catalogs.service';

describe('MonitoringCatalogsService', () => {
  let query: jest.Mock<Promise<unknown>, [string, unknown[]?]>;
  let service: MonitoringCatalogsService;

  beforeEach(() => {
    query = jest.fn<Promise<unknown>, [string, unknown[]?]>();
    service = new MonitoringCatalogsService({ query } as unknown as DataSource);
  });

  it('returns per-application counts without multiplying role or user assignments', async () => {
    query.mockResolvedValue([
      {
        application_id: 'app-1',
        code: 'app_aim',
        name: 'Identity Access Management',
        active: true,
        roles: '2',
        users: '3',
        modules: '4',
        resources: '5',
        permissions: '6',
        menus: '7',
        menu_items: '8',
        menu_item_associations: '12',
        role_menus: '9',
        user_roles: '10',
      },
    ]);

    const result = await service.getByApplication();

    expect(result.applications[0]).toMatchObject({
      applicationId: 'app-1',
      roles: 2,
      users: 3,
      userRoles: 10,
      roleMenus: 9,
      menuItems: 8,
      menuItemAssociations: 12,
    });
    expect(query.mock.calls[0][0]).toContain('WITH app_role_edges');
    expect(query.mock.calls[0][0]).toContain('menu_item_counts AS');
    expect(query.mock.calls[0][0]).toContain('FROM public.menu_items');
    expect(query.mock.calls[0][0]).toContain('menu_item_association_counts AS');
    expect(query.mock.calls[0][0]).toContain('FROM public.menu_menu_items');
  });

  it('returns zero-valued orphan checks and paginates details without selecting email', async () => {
    query.mockResolvedValue([
      {
        summary: {
          rolesWithoutPermissions: 0,
          modulesWithoutResources: 0,
          menusWithoutItems: 0,
          menusWithoutRoles: 0,
          resourcesWithoutPermissions: 0,
          usersWithoutRoles: 0,
        },
        total: '0',
        details: [],
      },
    ]);

    const result = await service.getOrphans(
      Object.assign(new MonitoringPageQueryDto(), { page: 2, limit: 20 })
    );

    expect(result).toMatchObject({
      total: 0,
      summary: {
        rolesWithoutPermissions: 0,
        usersWithoutRoles: 0,
      },
      details: [],
    });
    expect(query.mock.calls[0][0]).not.toMatch(/profile\.email/i);
    expect(query.mock.calls[0][1]).toEqual([20, 20]);
  });

  it('excludes Monitoring accesses from catalog usage and applies a bounded limit', async () => {
    query.mockResolvedValue([
      {
        entity_type: 'resource_iam_users',
        entity_name: '/api/v1/users/:id',
        hits: '12',
        last_access: new Date('2026-12-01T12:00:00.000Z'),
      },
    ]);

    const result = await service.getTopUsed(
      Object.assign(new MonitoringPeriodLimitQueryDto(), { days: 30, limit: 5 })
    );

    expect(result.items[0]).toMatchObject({
      entityType: 'resource_iam_users',
      entityName: '/api/v1/users/:id',
      hits: 12,
      lastAccess: '1 de diciembre de 2026 a las 06:00 horas',
    });
    expect(query.mock.calls[0][0]).toContain("NOT LIKE '%/monitoring/%'");
    expect(query.mock.calls[0][0]).toContain("LIKE '%/applications%'");
    expect(query.mock.calls[0][1]).toEqual([expect.any(Date), 'ACCESS', 5]);
  });

  it('returns recent catalog rows with active state', async () => {
    query.mockResolvedValue([
      {
        entity_type: 'roles',
        name: 'Auditor',
        created_at: new Date('2026-12-01T12:00:00.000Z'),
        days_ago: '1',
        active: true,
      },
    ]);

    const result = await service.getRecent(
      Object.assign(new MonitoringRecentQueryDto(), { days: 30, limit: 25 })
    );

    expect(result.items[0]).toMatchObject({
      entityType: 'roles',
      name: 'Auditor',
      createdAt: '1 de diciembre de 2026 a las 06:00 horas',
      daysAgo: 1,
      active: true,
    });
    expect(query.mock.calls[0][0]).toContain('UNION ALL');
    expect(query.mock.calls[0][1]).toEqual([expect.any(Date), 25]);
  });

  it.each([
    ['getTopUsed', MonitoringPeriodLimitQueryDto, 4],
    ['getTopUsedApplications', MonitoringPeriodLimitQueryDto, 4],
    ['getRecent', MonitoringRecentQueryDto, 3],
  ] as const)(
    '%s filters the underlying timestamps before aggregation',
    async (method, Dto, index) => {
      query.mockResolvedValue([]);
      await service[method](
        Object.assign(new Dto(), {
          startDate: '2026-12-01',
          endDate: '2026-12-31',
        })
      );

      expect(query.mock.calls[0][0]).toContain(`created_at < $${index}`);
      expect(query.mock.calls[0][1]?.[0]).toEqual(new Date('2026-12-01T00:00:00.000Z'));
      expect(query.mock.calls[0][1]?.[index - 1]).toEqual(new Date('2027-01-01T00:00:00.000Z'));
    }
  );

  it.each([
    ['getTopUsed', MonitoringPeriodLimitQueryDto, 4],
    ['getTopUsedApplications', MonitoringPeriodLimitQueryDto, 4],
    ['getRecent', MonitoringRecentQueryDto, 3],
  ] as const)('%s uses exact UTC instant bounds', async (method, Dto, index) => {
    query.mockResolvedValue([]);
    await service[method](
      Object.assign(new Dto(), {
        startDate: '2026-12-01T06:00:00.000Z',
        endDate: '2026-12-18T06:00:00.000Z',
      })
    );
    expect(query.mock.calls[0][1]?.[0]).toEqual(new Date('2026-12-01T06:00:00.000Z'));
    expect(query.mock.calls[0][1]?.[index - 1]).toEqual(new Date('2026-12-18T06:00:00.000Z'));
  });
});
