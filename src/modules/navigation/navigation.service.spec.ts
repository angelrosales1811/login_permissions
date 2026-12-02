import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { Role } from '../roles/entities/role.entity';
import { RoleMenu } from '../roles/entities/role-menu.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { Menu } from './entities/menu.entity';
import { NavigationService } from './navigation.service';

describe('NavigationService RoleMenus', () => {
  let service: NavigationService;
  const menuItemRepository = { find: jest.fn() };
  const menuRepository = { find: jest.fn() };
  const roleRepository = { find: jest.fn(), findOne: jest.fn() };
  const roleMenuRepository = {
    find: jest.fn<Promise<Partial<RoleMenu>[]>, [{ where: Record<string, unknown> }]>(),
  };
  const userRoleRepository = { find: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const app: TestingModule = await Test.createTestingModule({
      providers: [
        NavigationService,
        { provide: getRepositoryToken(MenuItemEntity), useValue: menuItemRepository },
        { provide: getRepositoryToken(Menu), useValue: menuRepository },
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        { provide: getRepositoryToken(RoleMenu), useValue: roleMenuRepository },
        { provide: getRepositoryToken(ModuleEntity), useValue: {} },
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        { provide: getRepositoryToken(RoleModule), useValue: {} },
        { provide: getRepositoryToken(AuditLog), useValue: {} },
        { provide: AuditContextService, useValue: { getContext: jest.fn() } },
        {
          provide: AuditEntityService,
          useValue: { applyCreationAudit: jest.fn(), applyUpdateAudit: jest.fn() },
        },
        { provide: AuditLogService, useValue: { record: jest.fn() } },
      ],
    }).compile();

    service = app.get(NavigationService);
  });

  it('builds a permission-independent menu from all active roles', async () => {
    userRoleRepository.find.mockResolvedValue([
      { role_id: 'role-one', active: true },
      { role_id: 'role-two', active: true },
    ]);
    roleRepository.find.mockResolvedValue([
      { id: 'role-one', active: true },
      { id: 'role-two', active: true },
    ]);
    roleMenuRepository.find.mockResolvedValue([
      { role_id: 'role-one', menu_id: 'menu-id', application_id: 'app-id', active: true },
      { role_id: 'role-two', menu_id: 'menu-id', application_id: 'app-id', active: true },
    ]);
    menuRepository.find.mockResolvedValue([
      {
        id: 'menu-id',
        applicationId: 'app-id',
        externalName: 'Home',
        active: true,
        displayOrder: 1,
      },
    ]);
    const items = [
      {
        id: 'active-item',
        menuId: 'menu-id',
        applicationId: 'app-id',
        externalName: 'Dashboard',
        active: true,
        displayOrder: 1,
      },
      {
        id: 'inactive-item',
        menuId: 'menu-id',
        applicationId: 'app-id',
        externalName: 'Hidden',
        active: false,
        displayOrder: 2,
      },
    ];
    menuItemRepository.find.mockImplementation(({ where }: { where: { active: boolean } }) =>
      Promise.resolve(items.filter((item) => where.active !== true || item.active))
    );

    await expect(service.getMenuSnapshotByUser('user-id')).resolves.toMatchObject({
      menus: [
        {
          id: 'menu-id',
          name: 'Home',
          items: [{ id: 'active-item', name: 'Dashboard' }],
        },
      ],
      auditContext: { permissionIds: [], moduleIds: [], shouldRecord: false },
    });
  });

  it('returns no menus when a user has roles without RoleMenus', async () => {
    userRoleRepository.find.mockResolvedValue([{ role_id: 'role-one', active: true }]);
    roleRepository.find.mockResolvedValue([{ id: 'role-one', active: true }]);
    roleMenuRepository.find.mockResolvedValue([]);

    await expect(service.getMenuSnapshotByUser('user-id')).resolves.toMatchObject({ menus: [] });
    expect(menuRepository.find).not.toHaveBeenCalled();
  });

  it('does not expose inactive RoleMenu assignments', async () => {
    userRoleRepository.find.mockResolvedValue([{ role_id: 'role-one', active: true }]);
    roleRepository.find.mockResolvedValue([{ id: 'role-one', active: true }]);
    roleMenuRepository.find.mockImplementation((options: { where: { active?: boolean } }) => {
      expect(options.where.active).toBe(true);
      return Promise.resolve([]);
    });

    await expect(service.getMenuSnapshotByUser('user-id')).resolves.toMatchObject({ menus: [] });
    expect(menuRepository.find).not.toHaveBeenCalled();
  });

  it('does not expose inactive menus or cross-application assignments', async () => {
    userRoleRepository.find.mockResolvedValue([{ role_id: 'role-one', active: true }]);
    roleRepository.find.mockResolvedValue([{ id: 'role-one', active: true }]);
    roleMenuRepository.find.mockResolvedValue([
      { role_id: 'role-one', menu_id: 'menu-id', application_id: 'wrong-app', active: true },
    ]);
    menuRepository.find.mockResolvedValue([
      {
        id: 'menu-id',
        applicationId: 'app-id',
        externalName: 'Home',
        active: true,
        displayOrder: 1,
      },
    ]);

    await expect(service.getMenuSnapshotByUser('user-id')).resolves.toMatchObject({ menus: [] });
    expect(menuItemRepository.find).not.toHaveBeenCalled();
  });

  it('returns no menu when the assigned menu is inactive', async () => {
    userRoleRepository.find.mockResolvedValue([{ role_id: 'role-one', active: true }]);
    roleRepository.find.mockResolvedValue([{ id: 'role-one', active: true }]);
    roleMenuRepository.find.mockResolvedValue([
      { role_id: 'role-one', menu_id: 'menu-id', application_id: 'app-id', active: true },
    ]);
    menuRepository.find.mockResolvedValue([]);

    await expect(service.getMenuSnapshotByUser('user-id')).resolves.toMatchObject({ menus: [] });
    expect(menuItemRepository.find).not.toHaveBeenCalled();
  });
});
