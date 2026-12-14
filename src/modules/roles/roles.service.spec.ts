import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { Application } from '../applications/entities/application.entity';
import { ModuleResource } from '../modules/entities/module-resource.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionCacheService } from '../permissions/permission-cache.service';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';
import { RoleMenu } from './entities/role-menu.entity';
import { Menu } from '../navigation/entities/menu.entity';
import { RolesService } from './roles.service';
import { In, QueryFailedError } from 'typeorm';

describe('RolesService relationship lifecycle', () => {
  let service: RolesService;
  const applicationRepository = { find: jest.fn(), findOne: jest.fn() };
  const userRoleRepository = {};
  const roleQueryBuilder = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };
  const roleRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(() => roleQueryBuilder),
  };
  const roleMenuRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const menuRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const rolePermissionRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const permissionRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const resourceRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const moduleRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const roleModuleRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const moduleResourceRepository = {};
  const permissionCacheService = { rebuildUsersByRole: jest.fn() };
  const auditContextService = { getContext: jest.fn() };
  const auditEntityService = {
    applyCreationAudit: jest.fn(),
    applyUpdateAudit: jest.fn(),
  };
  const auditLogService = { record: jest.fn() };
  const dataSource = {
    query: jest.fn().mockResolvedValue([{ has_visible_item: true }]),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    roleRepository.findOne.mockResolvedValue({
      id: 'role-id',
      active: true,
      applicationId: 'application-id',
    });
    roleQueryBuilder.getOne.mockResolvedValue(null);
    applicationRepository.findOne.mockResolvedValue({ id: 'application-id', active: true });
    roleRepository.create.mockImplementation((data: Partial<Role>) =>
      Object.assign(new Role(), data)
    );
    roleRepository.save.mockImplementation((role: Role) => Promise.resolve(role));
    roleModuleRepository.save.mockImplementation((relation: RoleModule) =>
      Promise.resolve(relation)
    );
    roleModuleRepository.create.mockImplementation((data: Partial<RoleModule>) =>
      Object.assign(new RoleModule(), data)
    );
    roleMenuRepository.create.mockImplementation((data: Partial<RoleMenu>) =>
      Object.assign(new RoleMenu(), data)
    );
    roleMenuRepository.save.mockImplementation((relation: RoleMenu) => Promise.resolve(relation));
    dataSource.query.mockResolvedValue([{ has_visible_item: true }]);
    const app: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(Application), useValue: applicationRepository },
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        { provide: getRepositoryToken(RoleMenu), useValue: roleMenuRepository },
        { provide: getRepositoryToken(Menu), useValue: menuRepository },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: getRepositoryToken(RolePermission), useValue: rolePermissionRepository },
        { provide: getRepositoryToken(Permission), useValue: permissionRepository },
        { provide: getRepositoryToken(Resource), useValue: resourceRepository },
        { provide: getRepositoryToken(ModuleEntity), useValue: moduleRepository },
        { provide: getRepositoryToken(RoleModule), useValue: roleModuleRepository },
        { provide: getRepositoryToken(ModuleResource), useValue: moduleResourceRepository },
        { provide: PermissionCacheService, useValue: permissionCacheService },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: AuditLogService, useValue: auditLogService },
      ],
    }).compile();
    service = app.get(RolesService);
  });

  it('returns assignment ids and names for their linked role, modules and applications', async () => {
    const relation = Object.assign(new RoleModule(), {
      id: 'relation-id',
      role_id: 'role-id',
      module_id: 'module-id',
      application_id: 'application-id',
      active: true,
    });
    const secondRelation = Object.assign(new RoleModule(), {
      id: 'second-relation-id',
      role_id: 'role-id',
      module_id: 'second-module-id',
      application_id: 'second-application-id',
      active: false,
    });
    roleRepository.findOne.mockResolvedValue({
      id: 'role-id',
      external_name: 'Administrador',
    });
    roleModuleRepository.find.mockResolvedValue([relation, secondRelation]);
    moduleRepository.find.mockResolvedValue([
      { id: 'second-module-id', internal_name: 'SECOND', external_name: 'Auditoría' },
      { id: 'module-id', internal_name: 'USERS', external_name: 'Usuarios' },
    ]);
    applicationRepository.find.mockResolvedValue([
      { id: 'second-application-id', name: 'Segunda aplicación' },
      { id: 'application-id', name: 'Gestión de accesos' },
    ]);

    await expect(service.getRoleModules('role-id', { includeInactive: true })).resolves.toEqual([
      {
        id: 'relation-id',
        role_id: 'role-id',
        module_id: 'module-id',
        application_id: 'application-id',
        active: true,
        role_name: 'Administrador',
        module_name: 'Usuarios',
        application_name: 'Gestión de accesos',
      },
      {
        id: 'second-relation-id',
        role_id: 'role-id',
        module_id: 'second-module-id',
        application_id: 'second-application-id',
        active: false,
        role_name: 'Administrador',
        module_name: 'Auditoría',
        application_name: 'Segunda aplicación',
      },
    ]);
    expect(roleModuleRepository.find).toHaveBeenCalledWith({
      where: { role_id: 'role-id' },
    });
    expect(moduleRepository.find).toHaveBeenCalledWith({
      where: { id: In(['module-id', 'second-module-id']) },
    });
    expect(applicationRepository.find).toHaveBeenCalledWith({
      where: { id: In(['application-id', 'second-application-id']) },
    });
    expect(moduleRepository.find).toHaveBeenCalledTimes(1);
    expect(applicationRepository.find).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ active: false }, { role_id: 'role-id', active: false }],
    [{ includeInactive: true }, { role_id: 'role-id' }],
  ])('preserves role-module status filters for %o', async (query, where) => {
    roleModuleRepository.find.mockResolvedValue([]);

    await expect(service.getRoleModules('role-id', query)).resolves.toEqual([]);
    expect(roleModuleRepository.find).toHaveBeenCalledWith({ where });
  });

  it('rejects a missing role before listing its modules', async () => {
    roleRepository.findOne.mockResolvedValue(null);

    await expect(service.getRoleModules('missing-role')).rejects.toThrow(NotFoundException);
    expect(roleModuleRepository.find).not.toHaveBeenCalled();
  });

  it.each([
    ['module', [], [{ id: 'application-id', name: 'App' }], 'Module module-id not found'],
    [
      'application',
      [{ id: 'module-id', external_name: 'Usuarios' }],
      [],
      'Application application-id not found',
    ],
  ])('rejects assignments with a missing %s', async (_label, modules, applications, message) => {
    roleModuleRepository.find.mockResolvedValue([
      Object.assign(new RoleModule(), { module_id: 'module-id', application_id: 'application-id' }),
    ]);
    moduleRepository.find.mockResolvedValue(modules);
    applicationRepository.find.mockResolvedValue(applications);

    await expect(service.getRoleModules('role-id')).rejects.toThrow(message);
  });

  it('returns assignment ids, permission codes and names from the linked records', async () => {
    const relation = Object.assign(new RolePermission(), {
      id: 'relation-id',
      role_id: 'role-id',
      resource_id: 'resource-id',
      permission_id: 'permission-id',
      application_id: 'application-id',
      active: true,
    });
    const secondRelation = Object.assign(new RolePermission(), {
      id: 'second-relation-id',
      role_id: 'role-id',
      resource_id: 'second-resource-id',
      permission_id: 'permission-id',
      application_id: 'second-application-id',
      active: false,
    });
    roleRepository.findOne.mockResolvedValue({ id: 'role-id', external_name: 'Administrador' });
    rolePermissionRepository.find.mockResolvedValue([relation, secondRelation]);
    permissionRepository.find.mockResolvedValue([
      {
        id: 'permission-id',
        internal_name: 'READ',
        permission_code: '444',
      },
    ]);
    resourceRepository.find.mockResolvedValue([
      { id: 'second-resource-id', internal_name: 'ROLES', external_name: 'Roles' },
      { id: 'resource-id', internal_name: 'USERS', external_name: 'Usuarios' },
    ]);
    applicationRepository.find.mockResolvedValue([
      { id: 'second-application-id', name: 'Segunda aplicación' },
      { id: 'application-id', name: 'Gestión de accesos' },
    ]);

    await expect(service.getRolePermissions('role-id', { includeInactive: true })).resolves.toEqual([
      {
        id: 'relation-id',
        role_id: 'role-id',
        resource_id: 'resource-id',
        permission_id: 'permission-id',
        application_id: 'application-id',
        active: true,
        permission_code: '444',
        resource_name: 'Usuarios',
        role_name: 'Administrador',
        application_name: 'Gestión de accesos',
      },
      {
        id: 'second-relation-id',
        role_id: 'role-id',
        resource_id: 'second-resource-id',
        permission_id: 'permission-id',
        application_id: 'second-application-id',
        active: false,
        permission_code: '444',
        resource_name: 'Roles',
        role_name: 'Administrador',
        application_name: 'Segunda aplicación',
      },
    ]);
    expect(rolePermissionRepository.find).toHaveBeenCalledWith({
      where: { role_id: 'role-id' },
    });
    expect(permissionRepository.find).toHaveBeenCalledWith({
      where: { id: In(['permission-id']) },
    });
    expect(resourceRepository.find).toHaveBeenCalledWith({
      where: { id: In(['resource-id', 'second-resource-id']) },
    });
    expect(applicationRepository.find).toHaveBeenCalledWith({
      where: { id: In(['application-id', 'second-application-id']) },
    });
    expect(permissionRepository.find).toHaveBeenCalledTimes(1);
    expect(resourceRepository.find).toHaveBeenCalledTimes(1);
    expect(applicationRepository.find).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ active: false }, { role_id: 'role-id', active: false }],
    [{ includeInactive: true }, { role_id: 'role-id' }],
  ])('preserves role-permission status filters for %o', async (query, where) => {
    rolePermissionRepository.find.mockResolvedValue([]);

    await expect(service.getRolePermissions('role-id', query)).resolves.toEqual([]);
    expect(rolePermissionRepository.find).toHaveBeenCalledWith({ where });
    expect(permissionRepository.find).not.toHaveBeenCalled();
    expect(resourceRepository.find).not.toHaveBeenCalled();
    expect(applicationRepository.find).not.toHaveBeenCalled();
  });

  it('rejects a missing permission instead of returning an incomplete assignment', async () => {
    rolePermissionRepository.find.mockResolvedValue([
      Object.assign(new RolePermission(), { permission_id: 'missing-permission' }),
    ]);
    permissionRepository.find.mockResolvedValue([]);
    resourceRepository.find.mockResolvedValue([]);
    applicationRepository.find.mockResolvedValue([]);

    await expect(service.getRolePermissions('role-id')).rejects.toThrow(
      'Permission missing-permission not found'
    );
  });

  it.each([
    ['resource', [], [{ id: 'application-id', name: 'App' }], 'Resource resource-id not found'],
    [
      'application',
      [{ id: 'resource-id', external_name: 'Usuarios' }],
      [],
      'Application application-id not found',
    ],
  ])(
    'rejects role-permission assignments with a missing %s',
    async (_label, resources, applications, message) => {
      rolePermissionRepository.find.mockResolvedValue([
        Object.assign(new RolePermission(), {
          resource_id: 'resource-id',
          permission_id: 'permission-id',
          application_id: 'application-id',
        }),
      ]);
      permissionRepository.find.mockResolvedValue([
        { id: 'permission-id', permission_code: '444' },
      ]);
      resourceRepository.find.mockResolvedValue(resources);
      applicationRepository.find.mockResolvedValue(applications);

      await expect(service.getRolePermissions('role-id')).rejects.toThrow(message);
    }
  );

  it('returns role-menu assignments with role, menu and application names', async () => {
    const relation = Object.assign(new RoleMenu(), {
      id: 'relation-id',
      role_id: 'role-id',
      menu_id: 'menu-id',
      application_id: 'application-id',
      active: true,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
    });
    roleRepository.findOne.mockResolvedValue({
      id: 'role-id',
      external_name: 'Admin',
      active: true,
    });
    roleMenuRepository.find.mockResolvedValue([relation]);
    menuRepository.find.mockResolvedValue([{ id: 'menu-id', externalName: 'Menu Admin' }]);
    applicationRepository.find.mockResolvedValue([{ id: 'application-id', name: 'AIM' }]);

    await expect(service.getRoleMenus('role-id')).resolves.toEqual([
      {
        id: 'relation-id',
        role_id: 'role-id',
        menu_id: 'menu-id',
        application_id: 'application-id',
        active: true,
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        role_name: 'Admin',
        menu_name: 'Menu Admin',
        application_name: 'AIM',
      },
    ]);
    expect(roleMenuRepository.find).toHaveBeenCalledWith({
      where: { role_id: 'role-id', active: true },
    });
  });

  it.each([
    [{ active: false }, { role_id: 'role-id', active: false }],
    [{ includeInactive: true }, { role_id: 'role-id' }],
  ])('preserves role-menu status filters for %o', async (query, where) => {
    roleMenuRepository.find.mockResolvedValue([]);

    await expect(service.getRoleMenus('role-id', query)).resolves.toEqual([]);
    expect(roleMenuRepository.find).toHaveBeenCalledWith({ where });
  });

  it('rejects a missing role before listing its menus', async () => {
    roleRepository.findOne.mockResolvedValue(null);

    await expect(service.getRoleMenus('missing-role')).rejects.toThrow(NotFoundException);
    expect(roleMenuRepository.find).not.toHaveBeenCalled();
  });

  it('creates a role for an existing active application', async () => {
    await expect(
      service.create({
        applicationId: 'application-id',
        internal_name: 'IAM_ADMIN',
        external_name: 'Administrador',
      })
    ).resolves.toMatchObject({
      applicationId: 'application-id',
      internal_name: 'IAM_ADMIN',
    });

    expect(applicationRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'application-id', active: true },
    });
    expect(roleRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-id' })
    );
  });

  it('rejects role creation without an application', async () => {
    await expect(
      service.create({
        applicationId: '',
        internal_name: 'IAM_ADMIN',
        external_name: 'Administrador',
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(applicationRepository.findOne).not.toHaveBeenCalled();
  });

  it('rejects role creation when the application does not exist or is inactive', async () => {
    applicationRepository.findOne.mockResolvedValueOnce(null);

    await expect(
      service.create({
        applicationId: 'missing-app',
        internal_name: 'IAM_ADMIN',
        external_name: 'Administrador',
      })
    ).rejects.toMatchObject({ status: 404 });
    expect(roleRepository.save).not.toHaveBeenCalled();
  });

  it('filters the role listing by application, status, and names', async () => {
    roleRepository.find.mockResolvedValue([]);

    await service.findAll({
      applicationId: 'application-id',
      active: false,
      search: 'admin',
    });

    expect(roleRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: [
          expect.objectContaining({
            applicationId: 'application-id',
            active: false,
            internal_name: expect.anything(),
          }),
          expect.objectContaining({
            applicationId: 'application-id',
            active: false,
            external_name: expect.anything(),
          }),
        ],
      })
    );
  });

  it('rejects duplicate names in the same application but scopes uniqueness to that application', async () => {
    await service.create({
      applicationId: 'another-app',
      internal_name: 'IAM_ADMIN',
      external_name: 'Administrador',
    });

    expect(roleQueryBuilder.where).toHaveBeenCalledWith(
      'role.application_id = :applicationId',
      { applicationId: 'another-app' }
    );

    roleQueryBuilder.getOne.mockResolvedValueOnce({ id: 'duplicate-role' });
    await expect(
      service.create({
        applicationId: 'application-id',
        internal_name: 'IAM_ADMIN',
        external_name: 'Administrador',
      })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('maps a concurrent database uniqueness conflict to HTTP 409', async () => {
    roleRepository.save.mockRejectedValueOnce(
      new QueryFailedError(
        'INSERT INTO roles',
        [],
        Object.assign(new Error('duplicate key'), {
          code: '23505',
          constraint: 'uq_roles_internal_application',
        })
      )
    );

    await expect(
      service.create({
        applicationId: 'application-id',
        internal_name: 'IAM_ADMIN',
        external_name: 'Administrador',
      })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('rejects linking a role to a module owned by another application', async () => {
    moduleRepository.findOne.mockResolvedValue({
      id: 'module-id',
      application_id: 'another-app',
      active: true,
    });

    await expect(service.assignRoleModule('role-id', { moduleId: 'module-id' })).rejects.toMatchObject({
      status: 400,
    });
    expect(roleModuleRepository.save).not.toHaveBeenCalled();
  });

  it('rejects linking a role to a resource owned by another application', async () => {
    resourceRepository.findOne.mockResolvedValue({
      id: 'resource-id',
      application_id: 'another-app',
      active: true,
    });

    await expect(
      service.assignRolePermission('role-id', {
        resourceId: 'resource-id',
        permissionId: 'permission-id',
        applicationId: 'another-app',
      })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects linking a role to a menu owned by another application', async () => {
    menuRepository.findOne.mockResolvedValue({
      id: 'menu-id',
      applicationId: 'another-app',
      active: true,
    });

    await expect(service.assignRoleMenu('role-id', { menuId: 'menu-id' })).rejects.toMatchObject({
      status: 400,
    });
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('updates only removed role-module links in a replacement', async () => {
    const removed = Object.assign(new RoleModule(), {
      id: 'removed-link',
      role_id: 'role-id',
      module_id: 'removed-module',
      active: true,
    });
    const retained = Object.assign(new RoleModule(), {
      id: 'retained-link',
      role_id: 'role-id',
      module_id: 'retained-module',
      active: true,
    });
    roleModuleRepository.find.mockResolvedValue([removed, retained]);
    moduleRepository.find.mockResolvedValue([
      { id: 'retained-module', application_id: 'application-id', active: true },
    ]);

    await service.updateRoleModules('role-id', { moduleIds: ['retained-module'] });

    expect(roleModuleRepository.save).toHaveBeenCalledTimes(1);
    expect(roleModuleRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: removed.id, active: false })
    );
    expect(retained.active).toBe(true);
    expect(permissionCacheService.rebuildUsersByRole).toHaveBeenCalledWith('role-id');
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BULK_RELATIONSHIP_REPLACED' })
    );
  });

  it('reactivates an existing assignment rather than inserting another row', async () => {
    const relation = Object.assign(new RoleModule(), {
      id: 'existing-link',
      role_id: 'role-id',
      module_id: 'module-id',
      application_id: 'old-app',
      active: false,
    });
    roleRepository.findOne.mockResolvedValueOnce({
      id: 'role-id',
      active: true,
      applicationId: 'current-app',
    });
    moduleRepository.findOne.mockResolvedValue({
      id: 'module-id',
      application_id: 'current-app',
      active: true,
    });
    roleModuleRepository.findOne.mockResolvedValue(relation);

    await expect(
      service.assignRoleModule('role-id', { moduleId: 'module-id' })
    ).resolves.toMatchObject({
      id: relation.id,
      application_id: 'current-app',
      active: true,
    });
    expect(roleModuleRepository.create).not.toHaveBeenCalled();
    expect(roleModuleRepository.save).toHaveBeenCalledTimes(1);
    expect(permissionCacheService.rebuildUsersByRole).toHaveBeenCalledWith('role-id');
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROLE_MODULE_REACTIVATED' })
    );
  });

  it('assigns a menu to a role without rebuilding permission cache', async () => {
    menuRepository.findOne.mockResolvedValue({
      id: 'menu-id',
      applicationId: 'application-id',
      active: true,
    });
    roleMenuRepository.findOne.mockResolvedValue(null);

    await expect(service.assignRoleMenu('role-id', { menuId: 'menu-id' })).resolves.toMatchObject({
      role_id: 'role-id',
      menu_id: 'menu-id',
      application_id: 'application-id',
      active: true,
    });

    expect(permissionCacheService.rebuildUsersByRole).not.toHaveBeenCalled();
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROLE_MENU_ASSIGNED' })
    );
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('menu_menu_items'), [
      'menu-id',
      'application-id',
    ]);
  });

  it('rejects a role-menu assignment when the menu has no visible items', async () => {
    menuRepository.findOne.mockResolvedValue({
      id: 'menu-id',
      applicationId: 'application-id',
      active: true,
    });
    roleMenuRepository.findOne.mockResolvedValue(null);
    dataSource.query.mockResolvedValue([{ has_visible_item: false }]);

    await expect(service.assignRoleMenu('role-id', { menuId: 'menu-id' })).rejects.toMatchObject({
      status: 409,
    });
    expect(roleMenuRepository.save).not.toHaveBeenCalled();
  });

  it('replaces role menus and leaves permission cache untouched', async () => {
    const removed = Object.assign(new RoleMenu(), {
      id: 'removed-link',
      role_id: 'role-id',
      menu_id: 'removed-menu',
      application_id: 'application-id',
      active: true,
    });
    roleMenuRepository.find.mockResolvedValue([removed]);
    menuRepository.find.mockResolvedValue([
      { id: 'new-menu', applicationId: 'application-id', active: true },
    ]);

    await service.updateRoleMenus('role-id', { menuIds: ['new-menu'] });

    expect(roleMenuRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'removed-link', active: false })
    );
    expect(roleMenuRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ menu_id: 'new-menu', active: true })
    );
    expect(permissionCacheService.rebuildUsersByRole).not.toHaveBeenCalled();
  });

  it('deactivates a role-menu link without rebuilding permission cache', async () => {
    const relation = Object.assign(new RoleMenu(), {
      id: 'role-menu-id',
      role_id: 'role-id',
      menu_id: 'menu-id',
      application_id: 'application-id',
      active: true,
    });
    roleMenuRepository.findOne.mockResolvedValue(relation);

    await expect(service.updateRoleMenuStatus('role-id', 'menu-id', false)).resolves.toMatchObject({
      active: false,
    });

    expect(permissionCacheService.rebuildUsersByRole).not.toHaveBeenCalled();
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROLE_MENU_DEACTIVATED' })
    );
  });
});
