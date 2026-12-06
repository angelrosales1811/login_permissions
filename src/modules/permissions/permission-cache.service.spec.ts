import { DataSource, EntityManager, Repository } from 'typeorm';

import { PermissionCache } from './entities/permission-cache.entity';
import { Permission } from './entities/permission.entity';
import { PermissionCacheService } from './permission-cache.service';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { UserProfile } from '../users/entities/user-profile.entity';

describe('PermissionCacheService', () => {
  const createService = (
    grants: object[] = [],
    roleUsers: Array<{ user_id: string }> = [],
    users: Array<{ id: string }> = []
  ) => {
    const queryBuilder = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(grants),
    };

    const roleQueryBuilder = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(roleUsers),
    };

    const managerMocks = {
      query: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      delete: jest.fn().mockResolvedValue({ affected: 0 }),
      save: jest.fn().mockResolvedValue([]),
    };
    const manager = managerMocks as unknown as EntityManager;

    const transaction = jest.fn((callback: (entityManager: EntityManager) => unknown) =>
      Promise.resolve(callback(manager))
    );
    const dataSource = {
      transaction,
    } as unknown as DataSource;
    const userRoleRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(roleQueryBuilder),
    };
    const userProfileRepository = {
      find: jest.fn().mockResolvedValue(users),
    };

    const cacheRepository = {
      delete: jest.fn(),
      count: jest.fn(),
      createQueryBuilder: jest.fn(),
    } as unknown as Repository<PermissionCache>;

    const service = new PermissionCacheService(
      dataSource,
      cacheRepository,
      userRoleRepository as unknown as Repository<UserRole>,
      {} as Repository<RolePermission>,
      {} as Repository<Permission>,
      userProfileRepository as unknown as Repository<UserProfile>
    );

    return {
      service,
      managerMocks,
      transaction,
      queryBuilder,
      roleQueryBuilder,
      userProfileRepository,
    };
  };

  it('deduplica permisos por usuario, aplicacion, recurso y codigo', async () => {
    const grants = [
      {
        user_id: 'user-1',
        role_id: 'role-1',
        resource_id: 'resource-1',
        application_id: 'app-1',
        permission_id: 'permission-1',
        permission_code: 'RW',
      },
      {
        user_id: 'user-1',
        role_id: 'role-2',
        resource_id: 'resource-1',
        application_id: 'app-1',
        permission_id: 'permission-1',
        permission_code: 'RW',
      },
    ];
    const { service, managerMocks, queryBuilder } = createService(grants);

    await expect(service.rebuildUserPermissionCache('user-1')).resolves.toBe(1);
    expect(managerMocks.delete).toHaveBeenCalledWith(PermissionCache, { user_id: 'user-1' });
    expect(managerMocks.save).toHaveBeenCalledTimes(1);
    expect(managerMocks.query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', [
      'user-1',
    ]);
    expect(queryBuilder.innerJoin).toHaveBeenCalledTimes(3);
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      Role,
      'role',
      'role.id = ur.role_id'
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith('role.application_id = rp.application_id');
    expect(queryBuilder.getRawMany).toHaveBeenCalledTimes(1);
  });

  it('elimina una cache previa y devuelve cero cuando el usuario no tiene permisos activos', async () => {
    const { service, managerMocks } = createService([]);

    await expect(service.rebuildUserPermissionCache('user-empty')).resolves.toBe(0);
    expect(managerMocks.delete).toHaveBeenCalledWith(PermissionCache, { user_id: 'user-empty' });
    expect(managerMocks.save).not.toHaveBeenCalled();
  });

  it('propaga errores de escritura para que la transaccion revierta la sustitucion', async () => {
    const { service, managerMocks, transaction } = createService([
      {
        user_id: 'user-1',
        role_id: 'role-1',
        resource_id: 'resource-1',
        application_id: 'app-1',
        permission_id: 'permission-1',
        permission_code: 'R',
      },
    ]);
    const saveError = new Error('cache insert failed');
    managerMocks.save.mockRejectedValue(saveError);

    await expect(service.generateUserPermissionCache('user-1')).rejects.toBe(saveError);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(managerMocks.delete).toHaveBeenCalledWith(PermissionCache, { user_id: 'user-1' });
  });

  it('reconstruye una sola vez cada usuario relacionado con el rol', async () => {
    const { service, roleQueryBuilder } = createService(
      [],
      [{ user_id: 'user-1' }, { user_id: 'user-1' }, { user_id: 'user-2' }]
    );
    const rebuildUserCache = jest.spyOn(service, 'rebuildUserPermissionCache').mockResolvedValue(0);

    await service.rebuildUsersByRole('role-1');

    expect(roleQueryBuilder.where).toHaveBeenCalledWith('ur.role_id = :roleId', {
      roleId: 'role-1',
    });
    expect(roleQueryBuilder.andWhere).toHaveBeenCalledWith('ur.active = true');
    expect(rebuildUserCache).toHaveBeenCalledTimes(2);
    expect(rebuildUserCache).toHaveBeenNthCalledWith(1, 'user-1');
    expect(rebuildUserCache).toHaveBeenNthCalledWith(2, 'user-2');
  });

  it('devuelve los errores individuales del rebuild global sin omitir usuarios', async () => {
    const { service } = createService([], [], [{ id: 'user-1' }, { id: 'user-2' }]);
    const rebuildUserCache = jest
      .spyOn(service, 'rebuildUserPermissionCache')
      .mockResolvedValueOnce(1)
      .mockRejectedValueOnce(new Error('database unavailable'));

    await expect(service.rebuildAllCaches()).resolves.toEqual({
      processed: 1,
      failed: 1,
      errors: [{ userId: 'user-2', message: 'database unavailable' }],
    });
    expect(rebuildUserCache).toHaveBeenCalledTimes(2);
  });

  it('omite concesiones sin application_id', async () => {
    const { service, managerMocks } = createService([
      {
        user_id: 'user-1',
        role_id: 'role-1',
        resource_id: 'resource-1',
        application_id: null,
        permission_id: 'permission-1',
        permission_code: 'R',
      },
    ]);

    await expect(service.rebuildUserPermissionCache('user-1')).resolves.toBe(0);
    expect(managerMocks.save).not.toHaveBeenCalled();
  });
});
