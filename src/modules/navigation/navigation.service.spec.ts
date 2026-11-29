import { NotFoundException } from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { MenuPermissionEntity } from './entities/menu-permission.entity';
import { Menu } from './entities/menu.entity';
import { NavigationService } from './navigation.service';

describe('NavigationService menu permission relations', () => {
  let service: NavigationService;
  const menuItemRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const menuPermissionRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const menuRepository = { findOne: jest.fn() };
  const permissionRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const auditContextService = { getContext: jest.fn() };
  const auditEntityService = {
    applyCreationAudit: jest.fn(),
    applyUpdateAudit: jest.fn(),
  };
  const auditLogService = { record: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    menuRepository.findOne.mockResolvedValue({ id: 'menu-id', active: true });
    menuItemRepository.find.mockResolvedValue([
      { id: 'item-one', menuId: 'menu-id', applicationId: 'app-id', active: true },
      { id: 'item-two', menuId: 'menu-id', applicationId: 'app-id', active: true },
    ]);
    menuItemRepository.findOne.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve({
        id: where.id,
        menuId: 'menu-id',
        applicationId: 'app-id',
        active: true,
      })
    );
    permissionRepository.findOne.mockResolvedValue({ id: 'permission-id', active: true });
    menuPermissionRepository.findOne.mockImplementation(
      ({ where }: { where: { menuItemId: string } }) =>
        Promise.resolve(
          where.menuItemId === 'item-one'
            ? Object.assign(new MenuPermissionEntity(), {
                id: 'existing-association',
                menuItemId: 'item-one',
                permissionId: 'permission-id',
                active: true,
              })
            : null
        )
    );
    menuPermissionRepository.create.mockImplementation((data: Partial<MenuPermissionEntity>) =>
      Object.assign(new MenuPermissionEntity(), data)
    );
    menuPermissionRepository.save.mockImplementation((relation: MenuPermissionEntity) =>
      Promise.resolve(relation)
    );

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        NavigationService,
        { provide: getRepositoryToken(MenuItemEntity), useValue: menuItemRepository },
        { provide: getRepositoryToken(MenuPermissionEntity), useValue: menuPermissionRepository },
        { provide: getDataSourceToken(), useValue: {} },
        { provide: getRepositoryToken(Menu), useValue: menuRepository },
        { provide: getRepositoryToken(ModuleEntity), useValue: {} },
        { provide: getRepositoryToken(Permission), useValue: permissionRepository },
        { provide: getRepositoryToken(UserRole), useValue: {} },
        { provide: getRepositoryToken(RoleModule), useValue: {} },
        { provide: getRepositoryToken(RolePermission), useValue: {} },
        { provide: getRepositoryToken(AuditLog), useValue: {} },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: AuditLogService, useValue: auditLogService },
      ],
    }).compile();

    service = app.get(NavigationService);
  });

  it('keeps existing active associations and assigns only missing menu items', async () => {
    const result = await service.assignMenuPermissionsToMenu('menu-id', {
      permissionId: 'permission-id',
    });

    expect(result).toHaveLength(2);
    expect(menuPermissionRepository.create).toHaveBeenCalledTimes(1);
    expect(menuPermissionRepository.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        menuItemId: 'item-two',
        permissionId: 'permission-id',
        applicationId: 'app-id',
        active: true,
      })
    );
    expect(menuPermissionRepository.save).toHaveBeenCalledTimes(1);
  });

  it('counts menu permission impact per active MenuItem association', async () => {
    menuPermissionRepository.find.mockResolvedValue([
      { menuItemId: 'item-one', permissionId: 'old-permission', active: true },
      { menuItemId: 'item-two', permissionId: 'old-permission', active: true },
    ]);
    permissionRepository.find.mockResolvedValue([{ id: 'new-permission', active: true }]);

    const impact = await service.getMenuPermissionsImpact('menu-id', {
      permissionIds: ['new-permission'],
    });

    expect(impact).toMatchObject({
      current: 2,
      incoming: 2,
      toAdd: 2,
      toKeep: 0,
      toDeactivate: 2,
    });
    expect(impact.affectedEntities).toEqual([
      {
        relation_type: 'menu_permission',
        entity_ids: ['item-one', 'new-permission'],
        action: 'add',
      },
      {
        relation_type: 'menu_permission',
        entity_ids: ['item-two', 'new-permission'],
        action: 'add',
      },
      {
        relation_type: 'menu_permission',
        entity_ids: ['item-one', 'old-permission'],
        action: 'deactivate',
      },
      {
        relation_type: 'menu_permission',
        entity_ids: ['item-two', 'old-permission'],
        action: 'deactivate',
      },
    ]);
  });

  it('rejects menu impact when an incoming permission is inactive or missing', async () => {
    menuPermissionRepository.find.mockResolvedValue([]);
    permissionRepository.find.mockResolvedValue([]);

    await expect(
      service.getMenuPermissionsImpact('menu-id', {
        permissionIds: ['missing-permission'],
      })
    ).rejects.toThrow(NotFoundException);
    expect(menuPermissionRepository.save).not.toHaveBeenCalled();
  });
});
