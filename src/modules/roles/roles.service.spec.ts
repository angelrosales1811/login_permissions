import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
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

describe('RolesService relationship lifecycle', () => {
  let service: RolesService;
  const userRoleRepository = {};
  const roleRepository = { findOne: jest.fn() };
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
  const rolePermissionRepository = {};
  const permissionRepository = {};
  const resourceRepository = {};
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
    roleRepository.findOne.mockResolvedValue({ id: 'role-id', active: true });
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
    moduleRepository.find.mockResolvedValue([{ id: 'retained-module', active: true }]);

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
