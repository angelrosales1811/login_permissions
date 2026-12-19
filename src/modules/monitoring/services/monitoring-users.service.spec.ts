import { DataSource } from 'typeorm';
import { MonitoringPeriodPageQueryDto } from '../dto/monitoring-query.dto';
import { MonitoringUsersService } from './monitoring-users.service';

describe('MonitoringUsersService', () => {
  let query: jest.Mock<Promise<unknown>, [string, unknown[]?]>;
  let service: MonitoringUsersService;

  beforeEach(() => {
    query = jest.fn<Promise<unknown>, [string, unknown[]?]>();
    service = new MonitoringUsersService({ query } as unknown as DataSource);
  });

  it('returns only active profiles with recent sessions or successful API access', async () => {
    query.mockResolvedValue([
      {
        total: '1',
        user_id: 'user-1',
        email: 'active@example.test',
        sessions: '2',
        last_access: new Date('2026-12-01T12:00:00.000Z'),
      },
    ]);

    const result = await service.getActiveUsers(
      Object.assign(new MonitoringPeriodPageQueryDto(), { days: 30, page: 2, limit: 10 })
    );

    expect(result).toMatchObject({
      total: 1,
      page: 2,
      limit: 10,
      items: [
        {
          userId: 'user-1',
          email: 'active@example.test',
          sessions: 2,
          lastAccess: '1 de diciembre de 2026 a las 06:00 horas',
        },
      ],
    });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('FULL OUTER JOIN'), [
      expect.any(Date),
      'ACCESS',
      'MONITORING',
      'resource_monitoring',
      10,
      10,
    ]);
  });

  it('assigns stable ranks after applying the requested page offset', async () => {
    query.mockResolvedValue([
      {
        total: '4',
        user_id: 'user-3',
        email: 'third@example.test',
        sessions: '3',
        last_access: new Date('2026-12-01T12:00:00.000Z'),
      },
      {
        total: '4',
        user_id: 'user-4',
        email: 'fourth@example.test',
        sessions: '2',
        last_access: new Date('2026-12-01T11:00:00.000Z'),
      },
    ]);

    const result = await service.getTopUsers(
      Object.assign(new MonitoringPeriodPageQueryDto(), { days: 14, page: 2, limit: 2 })
    );

    expect(result.items.map((item) => item.rank)).toEqual([3, 4]);
    expect(query.mock.calls[0][0]).toContain('ORDER BY activity.sessions DESC');
    expect(query.mock.calls[0][1]).toEqual([
      expect.any(Date),
      'ACCESS',
      'MONITORING',
      'resource_monitoring',
      2,
      2,
    ]);
  });

  it.each([false, true])(
    'filters active users by UUID with explicit range: %s',
    async (explicit) => {
      query.mockResolvedValue([]);
      const userId = '123e4567-e89b-42d3-a456-426614174000';
      await service.getActiveUsers(
        Object.assign(new MonitoringPeriodPageQueryDto(), {
          user_id: userId,
          ...(explicit ? { startDate: '2026-12-01', endDate: '2026-12-31' } : {}),
        })
      );
      expect(query.mock.calls[0][0]).toContain(`AND profile.id = $${explicit ? 8 : 7}`);
      expect(query.mock.calls[0][1]?.[explicit ? 7 : 6]).toBe(userId);
    }
  );

  it('represents users with no activity without inventing a last access time', async () => {
    query.mockResolvedValue([
      {
        total: '1',
        user_id: 'user-never-active',
        email: 'new@example.test',
        sessions: '0',
        last_access: null,
        days_without_activity: null,
      },
    ]);

    const result = await service.getInactiveUsers(
      Object.assign(new MonitoringPeriodPageQueryDto(), { days: 30 })
    );

    expect(result.items[0]).toMatchObject({
      userId: 'user-never-active',
      lastAccess: null,
      daysWithoutActivity: null,
    });
  });

  it.each(['getActiveUsers', 'getTopUsers'] as const)(
    '%s uses the requested range instead of days and returns user_email',
    async (method) => {
      query.mockResolvedValue([
        {
          total: 1,
          user_id: 'user-1',
          email: 'user@example.test',
          sessions: 1,
          last_access: null,
        },
      ]);
      const filters = Object.assign(new MonitoringPeriodPageQueryDto(), {
        startDate: '2024-02-29',
        endDate: '2024-02-29',
        days: 7,
      });
      const result = await service[method](filters);
      expect(result.items[0].user_email).toBe('user@example.test');
      expect(query.mock.calls[0][0]).toContain('login_at < $7');
      expect(query.mock.calls[0][0]).toContain('created_at < $7');
      expect(query.mock.calls[0][1]).toEqual([
        new Date('2024-02-29T00:00:00.000Z'),
        'ACCESS',
        'MONITORING',
        'resource_monitoring',
        25,
        0,
        new Date('2024-03-01T00:00:00.000Z'),
      ]);
    }
  );

  it('selects users with no activity inside an open-ended range', async () => {
    query.mockResolvedValue([]);
    await service.getInactiveUsers(
      Object.assign(new MonitoringPeriodPageQueryDto(), {
        endDate: '2026-12-31',
      })
    );
    expect(query.mock.calls[0][0]).toContain('AND NOT EXISTS');
    expect(query.mock.calls[0][1]).toEqual([
      null,
      'ACCESS',
      'MONITORING',
      'resource_monitoring',
      25,
      0,
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
  });

  it.each(['getActiveUsers', 'getTopUsers', 'getInactiveUsers'] as const)(
    '%s uses exact UTC instants for the period',
    async (method) => {
      query.mockResolvedValue([]);
      await service[method](
        Object.assign(new MonitoringPeriodPageQueryDto(), {
          startDate: '2026-12-01T06:00:00.000Z',
          endDate: '2026-12-18T06:00:00.000Z',
        })
      );
      expect(query.mock.calls[0][1]?.[0]).toEqual(new Date('2026-12-01T06:00:00.000Z'));
      expect(query.mock.calls[0][1]?.[6]).toEqual(new Date('2026-12-18T06:00:00.000Z'));
    }
  );

  it('rejects a reversed range without querying the database', async () => {
    await expect(
      service.getActiveUsers(
        Object.assign(new MonitoringPeriodPageQueryDto(), {
          startDate: '2026-12-02',
          endDate: '2026-12-01',
        })
      )
    ).rejects.toThrow('startDate no puede ser posterior a endDate');
    expect(query).not.toHaveBeenCalled();
  });
});
