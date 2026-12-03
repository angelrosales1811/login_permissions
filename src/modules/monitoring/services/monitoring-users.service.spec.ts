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
});
