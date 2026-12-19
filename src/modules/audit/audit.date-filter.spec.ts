import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AuditService } from './audit.service';
import { AuditLog } from './entities/audit-log.entity';
import { UserAccessLog } from './entities/user-access-log.entity';

describe('Audit history date filters and user emails', () => {
  const query = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(),
    getMany: jest.fn(),
    getCount: jest.fn(),
  };
  const profiles = { find: jest.fn() };
  const repository = {
    createQueryBuilder: jest.fn().mockReturnValue(query),
    manager: { getRepository: jest.fn().mockReturnValue(profiles) },
  };
  const service = new AuditService(
    repository as unknown as Repository<AuditLog>,
    repository as unknown as Repository<UserAccessLog>
  );
  const dates = { startDate: '2026-12-01', endDate: '2026-12-01' };

  beforeEach(() => {
    jest.clearAllMocks();
    profiles.find.mockResolvedValue([{ id: 'user-id', email: 'user@example.test' }]);
  });

  it.each(['history', 'rbac', 'entity', 'record', 'access'])(
    'filters %s before returning the associated email',
    async (kind) => {
      const item =
        kind === 'access' ? { id: 1, user_id: 'user-id' } : { id: '1', userId: 'user-id' };
      query.getManyAndCount.mockResolvedValue([[item], 1]);
      query.getMany.mockResolvedValue([item]);
      const results = {
        history: () => service.getHistory(dates),
        rbac: () => service.getRbacHistory({ page: 1, limit: 50, ...dates }),
        entity: () => service.getRbacEntityHistory('roles', dates),
        record: () => service.getRbacRecordHistory('roles', 'record-id', dates),
        access: () => service.getAccessHistory(dates),
      };
      const result = await results[kind as keyof typeof results]();
      const items = Array.isArray(result) ? result : result.items;
      expect(items[0].user_email).toBe('user@example.test');
      const alias = kind === 'access' ? 'access' : 'audit';
      expect(query.andWhere).toHaveBeenCalledWith(`${alias}.created_at >= :startDate`, {
        startDate: new Date('2026-12-01T00:00:00.000Z'),
      });
      expect(query.andWhere).toHaveBeenCalledWith(`${alias}.created_at < :endExclusive`, {
        endExclusive: new Date('2026-12-02T00:00:00.000Z'),
      });
    }
  );

  it('returns null when the profile is missing', async () => {
    profiles.find.mockResolvedValue([]);
    query.getMany.mockResolvedValue([
      { id: 1, user_id: 'missing' },
      { id: 2, user_id: null },
    ]);
    const items = await service.getAccessHistory();
    expect(items.map((item) => item.user_email)).toEqual([null, null]);
    expect(profiles.find).toHaveBeenCalledTimes(1);
  });

  it('applies both filters to each metric count', async () => {
    query.getCount.mockResolvedValue(3);
    const userId = '123e4567-e89b-42d3-a456-426614174000';
    const result = await service.getRbacMetrics({ ...dates, user_id: userId });
    expect(result).toEqual({
      cacheHit: 3,
      cacheMiss: 3,
      cacheRecovered: 3,
      permissionDenied: 3,
      invalidSession: 3,
      refreshTokenReused: 3,
    });
    expect(query.getCount).toHaveBeenCalledTimes(6);
    expect(
      query.andWhere.mock.calls.filter(([clause]) => clause === 'audit.user_id = :filterUserId')
    ).toHaveLength(6);
    expect(
      query.andWhere.mock.calls.filter(([clause]) => clause === 'audit.created_at < :endExclusive')
    ).toHaveLength(6);
  });

  it('rejects reversed ranges and combinations with legacy date filters', async () => {
    await expect(
      service.getHistory({ startDate: '2026-12-01', fromDate: '2026-11-01' })
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getRbacHistory({
        page: 1,
        limit: 50,
        endDate: '2026-12-01',
        to: '2026-12-01',
      })
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getAccessHistory({ ...dates, fromDate: '2026-11-01' })
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getRbacEntityHistory('roles', {
        startDate: '2026-12-02',
        endDate: '2026-12-01',
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
