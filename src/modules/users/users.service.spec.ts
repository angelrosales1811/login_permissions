import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { Application } from '../applications/entities/application.entity';
import { AuthService } from '../auth/auth.service';
import { NavigationService } from '../navigation/navigation.service';
import { ModuleResource } from '../modules/entities/module-resource.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionCacheService } from '../permissions/permission-cache.service';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { UserProfile } from './entities/user-profile.entity';
import { UsersService } from './users.service';
import { TreeSnapshotService } from './tree-snapshot.service';
import { In } from 'typeorm';

describe('UsersService individual lifecycle', () => {
  let service: UsersService;
  const userProfileRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const userRoleRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const roleRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const auditContextService = {
    getContext: jest.fn(),
  };
  const auditEntityService = {
    applyUpdateAudit: jest.fn(),
  };
  const auditLogService = {
    record: jest.fn(),
  };
  const authService = {
    logoutAll: jest.fn(),
  };
  const permissionCacheService = {
    rebuildUserPermissionCache: jest.fn(),
  };
  const navigationService = {
    getMenuSnapshotByUser: jest.fn(),
    recordMenuAccess: jest.fn(),
  };
  const treeSnapshotService = {
    getOrBuild: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    userProfileRepository.save.mockImplementation((user: UserProfile) => Promise.resolve(user));
    userRoleRepository.create.mockImplementation((data: Partial<UserRole>) =>
      Object.assign(new UserRole(), data)
    );
    userRoleRepository.save.mockImplementation((relation: UserRole) => Promise.resolve(relation));

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(UserProfile), useValue: userProfileRepository },
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        { provide: getRepositoryToken(RoleModule), useValue: { find: jest.fn() } },
        { provide: getRepositoryToken(ModuleResource), useValue: { find: jest.fn() } },
        { provide: getRepositoryToken(RolePermission), useValue: { find: jest.fn() } },
        { provide: getRepositoryToken(Application), useValue: { find: jest.fn() } },
        { provide: getRepositoryToken(ModuleEntity), useValue: { find: jest.fn() } },
        { provide: getRepositoryToken(Resource), useValue: { find: jest.fn() } },
        { provide: getRepositoryToken(Permission), useValue: { find: jest.fn() } },
        { provide: PermissionCacheService, useValue: permissionCacheService },
        { provide: TreeSnapshotService, useValue: treeSnapshotService },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: NavigationService, useValue: navigationService },
        { provide: AuditLogService, useValue: auditLogService },
        { provide: AuthService, useValue: authService },
      ],
    }).compile();

    service = app.get(UsersService);
  });

  it('returns the profile with its active role assignments', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      auth_user_id: 'identity-id',
      email: 'user@example.com',
      active: true,
    });
    const roles = [
      Object.assign(new UserRole(), {
        id: 'assignment-id',
        user_id: user.id,
        role_id: 'role-id',
        active: true,
      }),
    ];
    userProfileRepository.findOne.mockResolvedValue(user);
    userRoleRepository.find.mockResolvedValue(roles);
    roleRepository.find.mockResolvedValue([{ id: 'role-id', external_name: 'Administrador' }]);

    await expect(service.findOne(user.id)).resolves.toEqual({
      ...user,
      roles: [{ ...roles[0], user_name: user.email, role_name: 'Administrador' }],
    });

    expect(userRoleRepository.find).toHaveBeenCalledWith({
      where: {
        user_id: user.id,
        active: true,
      },
    });
  });

  it('lists all profile columns and defaults to active users', async () => {
    const profile = Object.assign(new UserProfile(), {
      id: 'user-id',
      auth_user_id: 'identity-id',
      email: 'user@example.com',
      full_name: 'Example User',
      active: true,
      ip_creation: '127.0.0.1',
    });
    userProfileRepository.find.mockResolvedValue([profile]);

    await expect(service.findAll()).resolves.toEqual([profile]);

    expect(userProfileRepository.find).toHaveBeenCalledWith({
      where: [{ active: true }],
      order: { email: 'ASC' },
    });
  });

  it('filters a user role listing by the owning application', async () => {
    roleRepository.find.mockResolvedValue([{ id: 'role-id', applicationId: 'app-id' }]);
    userRoleRepository.find.mockResolvedValue([]);

    await expect(service.getUserRoles('user-id', { applicationId: 'app-id' })).resolves.toEqual([]);

    expect(roleRepository.find).toHaveBeenCalledWith({
      where: { applicationId: 'app-id' },
    });
    expect(userRoleRepository.find).toHaveBeenCalledWith({
      where: {
        user_id: 'user-id',
        role_id: In(['role-id']),
        active: true,
      },
    });
  });

  it('returns assignment ids and names from the profile and each role', async () => {
    const assignment = Object.assign(new UserRole(), {
      id: 'assignment-id',
      user_id: 'user-id',
      role_id: 'role-id',
      active: true,
    });
    const secondAssignment = Object.assign(new UserRole(), {
      id: 'second-assignment-id',
      user_id: 'user-id',
      role_id: 'second-role-id',
      active: true,
    });
    userRoleRepository.find.mockResolvedValue([assignment, secondAssignment]);
    userProfileRepository.findOne.mockResolvedValue({ id: 'user-id', email: 'user@example.com' });
    roleRepository.find.mockResolvedValue([
      { id: 'second-role-id', internal_name: 'AUDITOR', external_name: 'Auditor' },
      { id: 'role-id', internal_name: 'ADMIN', external_name: 'Administrador' },
    ]);

    await expect(service.getUserRoles('user-id')).resolves.toEqual([
      {
        id: 'assignment-id',
        user_id: 'user-id',
        role_id: 'role-id',
        active: true,
        user_name: 'user@example.com',
        role_name: 'Administrador',
      },
      {
        id: 'second-assignment-id',
        user_id: 'user-id',
        role_id: 'second-role-id',
        active: true,
        user_name: 'user@example.com',
        role_name: 'Auditor',
      },
    ]);
    expect(roleRepository.find).toHaveBeenCalledTimes(1);
    expect(roleRepository.find).toHaveBeenCalledWith({
      where: { id: In(['role-id', 'second-role-id']) },
    });
  });

  it.each([
    [{ active: false }, { user_id: 'user-id', active: false }],
    [{ includeInactive: true }, { user_id: 'user-id' }],
  ])('preserves assignment status filters for %o', async (query, where) => {
    userRoleRepository.find.mockResolvedValue([]);

    await expect(service.getUserRoles('user-id', query)).resolves.toEqual([]);
    expect(userRoleRepository.find).toHaveBeenCalledWith({ where });
  });

  it('returns assignments filtered by application', async () => {
    const assignment = Object.assign(new UserRole(), {
      id: 'assignment-id',
      user_id: 'user-id',
      role_id: 'role-id',
      active: true,
    });
    roleRepository.find.mockResolvedValue([
      { id: 'role-id', applicationId: 'app-id', external_name: 'Administrador' },
    ]);
    userProfileRepository.findOne.mockResolvedValue({ id: 'user-id', email: 'user@example.com' });
    userRoleRepository.find.mockResolvedValue([assignment]);

    await expect(service.getUserRoles('user-id', { applicationId: 'app-id' })).resolves.toEqual([
      { ...assignment, user_name: 'user@example.com', role_name: 'Administrador' },
    ]);
    expect(userRoleRepository.find).toHaveBeenCalledWith({
      where: { user_id: 'user-id', role_id: In(['role-id']), active: true },
    });
    expect(roleRepository.find).toHaveBeenCalledTimes(1);
  });

  it('rejects assignments whose referenced role is missing', async () => {
    userRoleRepository.find.mockResolvedValue([
      Object.assign(new UserRole(), { role_id: 'missing-role' }),
    ]);
    userProfileRepository.findOne.mockResolvedValue({ id: 'user-id', email: 'user@example.com' });
    roleRepository.find.mockResolvedValue([]);

    await expect(service.getUserRoles('user-id')).rejects.toThrow('Role missing-role not found');
  });

  it('rejects assignments whose referenced user is missing', async () => {
    userRoleRepository.find.mockResolvedValue([
      Object.assign(new UserRole(), { role_id: 'role-id' }),
    ]);
    userProfileRepository.findOne.mockResolvedValue(null);
    roleRepository.find.mockResolvedValue([{ id: 'role-id', external_name: 'Administrador' }]);

    await expect(service.getUserRoles('user-id')).rejects.toThrow('User user-id not found');
  });

  it('updates the stored full name without changing identity-provider fields', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      auth_user_id: 'identity-id',
      email: 'user@example.com',
      full_name: 'Old Name',
      active: true,
    });
    userProfileRepository.findOne.mockResolvedValue(user);

    await service.update(user.id, {
      firstName: 'Miguel Angel',
      lastName: 'Rosales Jimenez',
    });

    expect(userProfileRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: user.id,
        auth_user_id: user.auth_user_id,
        email: user.email,
        full_name: 'Miguel Angel Rosales Jimenez',
      })
    );
    expect(auditLogService.record).toHaveBeenCalled();
  });

  it('revokes active sessions through AuthService when deactivating a user', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      auth_user_id: 'identity-id',
      email: 'user@example.com',
      active: true,
    });
    userProfileRepository.findOne.mockResolvedValue(user);

    await service.updateStatus(user.id, { status: false });

    expect(authService.logoutAll).toHaveBeenCalledWith(user.id);
    expect(userProfileRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: user.id,
        active: false,
      })
    );
  });

  it('hydrates user metadata and records navigation access when serving a cached tree', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      email: 'user@example.com',
      full_name: 'User Name',
      active: true,
    });
    const menuAccessAudit = {
      moduleIds: ['module-id'],
      permissionIds: ['permission-id'],
      shouldRecord: true,
    };
    userProfileRepository.findOne.mockResolvedValue(user);
    treeSnapshotService.getOrBuild.mockResolvedValue({
      payload: {
        accessTree: {
          applications: [],
        },
        menus: [],
        menuAccessAudit,
      },
      cacheHit: true,
    });

    await expect(service.getAccessTree(user.id)).resolves.toEqual({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
      },
      applications: [],
    });

    expect(navigationService.recordMenuAccess).toHaveBeenCalledWith(user.id, menuAccessAudit);
  });

  it('keeps menus under their owning application and rebuilds legacy snapshots', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      email: 'user@example.com',
      full_name: 'User Name',
      active: true,
    });
    const menuAccessAudit = {
      moduleIds: [],
      permissionIds: [],
      shouldRecord: false,
    };
    const legacySnapshot = {
      accessTree: { applications: [] },
      menus: [{ id: 'legacy-menu', name: 'Legacy', items: [] }],
      menuAccessAudit,
    };
    const roleModuleRepository = { find: jest.fn().mockResolvedValue([]) };
    const moduleResourceRepository = { find: jest.fn().mockResolvedValue([]) };
    const rolePermissionRepository = { find: jest.fn().mockResolvedValue([]) };
    const applicationRepository = {
      find: jest.fn().mockResolvedValue([
        { id: 'app-one', code: 'one', name: 'Application One', active: true },
        { id: 'app-two', code: 'two', name: 'Application Two', active: true },
      ]),
    };
    const moduleRepository = { find: jest.fn().mockResolvedValue([]) };
    const resourceRepository = { find: jest.fn().mockResolvedValue([]) };
    const permissionRepository = { find: jest.fn().mockResolvedValue([]) };

    userProfileRepository.findOne.mockResolvedValue(user);
    userRoleRepository.find.mockResolvedValue([
      { role_id: 'role-one', active: true },
      { role_id: 'role-two', active: true },
    ]);
    roleRepository.find.mockResolvedValue([
      { id: 'role-one', applicationId: 'app-one', active: true },
      { id: 'role-two', applicationId: 'app-two', active: true },
    ]);
    navigationService.getMenuSnapshotByUser.mockResolvedValue({
      menus: [
        {
          id: 'menu-one',
          applicationId: 'app-one',
          name: 'Menu One',
          items: [{ id: 'item-one', name: 'Item One' }],
        },
        {
          id: 'menu-two',
          applicationId: 'app-two',
          name: 'Menu Two',
          items: [{ id: 'item-two', name: 'Item Two' }],
        },
      ],
      auditContext: menuAccessAudit,
    });
    treeSnapshotService.getOrBuild.mockImplementationOnce(
      async (
        _userId: string,
        isValidPayload: (payload: unknown) => boolean,
        buildLive: () => Promise<unknown>
      ) => {
        expect(isValidPayload(legacySnapshot)).toBe(false);
        return { payload: await buildLive(), cacheHit: false };
      }
    );

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(UserProfile), useValue: userProfileRepository },
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        { provide: getRepositoryToken(RoleModule), useValue: roleModuleRepository },
        { provide: getRepositoryToken(ModuleResource), useValue: moduleResourceRepository },
        { provide: getRepositoryToken(RolePermission), useValue: rolePermissionRepository },
        { provide: getRepositoryToken(Application), useValue: applicationRepository },
        { provide: getRepositoryToken(ModuleEntity), useValue: moduleRepository },
        { provide: getRepositoryToken(Resource), useValue: resourceRepository },
        { provide: getRepositoryToken(Permission), useValue: permissionRepository },
        { provide: PermissionCacheService, useValue: permissionCacheService },
        { provide: TreeSnapshotService, useValue: treeSnapshotService },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: NavigationService, useValue: navigationService },
        { provide: AuditLogService, useValue: auditLogService },
        { provide: AuthService, useValue: authService },
      ],
    }).compile();

    service = app.get(UsersService);
    const result = await service.getSystemTree(user.id);

    expect(result.applications).toEqual([
      expect.objectContaining({
        id: 'app-one',
        menus: [
          expect.objectContaining({
            id: 'menu-one',
            items: [{ id: 'item-one', name: 'Item One' }],
          }),
        ],
      }),
      expect.objectContaining({
        id: 'app-two',
        menus: [
          expect.objectContaining({
            id: 'menu-two',
            items: [{ id: 'item-two', name: 'Item Two' }],
          }),
        ],
      }),
    ]);
    expect(roleModuleRepository.find).toHaveBeenCalledTimes(1);
    expect(applicationRepository.find).toHaveBeenCalledTimes(1);
  });

  it('previews role replacement without saving relations or rebuilding the cache', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      active: true,
    });
    userProfileRepository.findOne.mockResolvedValue(user);
    userRoleRepository.find.mockResolvedValue([
      Object.assign(new UserRole(), {
        id: 'assignment-id',
        user_id: user.id,
        role_id: 'current-role',
        active: true,
      }),
    ]);
    roleRepository.find.mockResolvedValue([{ id: 'incoming-role' }]);

    await expect(
      service.getUserRolesImpact(user.id, { roleIds: ['incoming-role'] })
    ).resolves.toMatchObject({
      current: 1,
      incoming: 1,
      toAdd: 1,
      toKeep: 0,
      toDeactivate: 1,
    });
    expect(userRoleRepository.save).not.toHaveBeenCalled();
    expect(permissionCacheService.rebuildUserPermissionCache).not.toHaveBeenCalled();
  });

  it('soft-deactivates only removed roles and keeps unchanged assignments active', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      active: true,
    });
    const removed = Object.assign(new UserRole(), {
      id: 'removed-assignment',
      user_id: user.id,
      role_id: 'removed-role',
      active: true,
    });
    const retained = Object.assign(new UserRole(), {
      id: 'retained-assignment',
      user_id: user.id,
      role_id: 'retained-role',
      active: true,
    });
    userProfileRepository.findOne.mockResolvedValue(user);
    userRoleRepository.find.mockResolvedValue([removed, retained]);
    roleRepository.find.mockResolvedValue([{ id: 'retained-role' }]);

    await service.updateUserRoles(user.id, { roleIds: ['retained-role'] });

    expect(userRoleRepository.save).toHaveBeenCalledTimes(1);
    expect(userRoleRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: removed.id, active: false })
    );
    expect(retained.active).toBe(true);
    expect(permissionCacheService.rebuildUserPermissionCache).toHaveBeenCalledWith(user.id);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'BULK_RELATIONSHIP_REPLACED',
        oldValues: { roleIds: ['removed-role', 'retained-role'] },
        newValues: { roleIds: ['retained-role'] },
      })
    );
  });

  it('reactivates an existing user-role row instead of creating a duplicate', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      active: true,
    });
    const relation = Object.assign(new UserRole(), {
      id: 'existing-assignment',
      user_id: user.id,
      role_id: 'role-id',
      active: false,
    });
    userProfileRepository.findOne.mockResolvedValue(user);
    roleRepository.findOne.mockResolvedValue({ id: 'role-id', active: true });
    userRoleRepository.findOne.mockResolvedValue(relation);

    await expect(service.assignRole(user.id, { roleId: 'role-id' })).resolves.toMatchObject({
      id: relation.id,
      active: true,
    });
    expect(userRoleRepository.create).not.toHaveBeenCalled();
    expect(userRoleRepository.save).toHaveBeenCalledTimes(1);
    expect(permissionCacheService.rebuildUserPermissionCache).toHaveBeenCalledWith(user.id);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_ROLE_REACTIVATED' })
    );
  });
});
