import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { Application } from '../applications/entities/application.entity';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { Role } from '../roles/entities/role.entity';
import { RoleMenu } from '../roles/entities/role-menu.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { MenuMenuItem } from './entities/menu-menu-item.entity';
import { Menu } from './entities/menu.entity';
import { NavigationService } from './navigation.service';
import { MenuMenuItemsService } from './menu-menu-items.service';
import { UserSession } from '../auth/entities/user-session.entity';
import { FindOperator } from 'typeorm';

describe('NavigationService RoleMenus', () => {
  let service: NavigationService;
  const menuItemRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
    create: jest.fn<MenuItemEntity, [Partial<MenuItemEntity>]>(),
    save: jest.fn<Promise<MenuItemEntity>, [MenuItemEntity]>(),
  };
  const menuMenuItemRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const menuRepository = { find: jest.fn(), findOne: jest.fn(), createQueryBuilder: jest.fn() };
  const roleRepository = { find: jest.fn(), findOne: jest.fn() };
  const moduleRepository = { findOne: jest.fn() };
  const roleMenuRepository = {
    find: jest.fn<Promise<Partial<RoleMenu>[]>, [{ where: Record<string, unknown> }]>(),
    createQueryBuilder: jest.fn(),
  };
  const userRoleRepository = { find: jest.fn() };
  const applicationRepository = { findOne: jest.fn() };
  const sessionRepository = { findOne: jest.fn() };
  const auditLogService = { record: jest.fn() };
  const historyQueryBuilder = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn<Promise<[AuditLog[], number]>, []>(),
  };
  const profiles = { find: jest.fn() };
  const auditRepository = {
    createQueryBuilder: jest.fn(),
    manager: { getRepository: jest.fn().mockReturnValue(profiles) },
  };
  const auditContextService = { getContext: jest.fn() };
  const auditEntityService = {
    applyCreationAudit: jest.fn(),
    applyUpdateAudit: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    applicationRepository.findOne.mockResolvedValue({ id: 'app-id', name: 'AIM' });
    auditRepository.createQueryBuilder.mockReturnValue(historyQueryBuilder);
    const app: TestingModule = await Test.createTestingModule({
      providers: [
        NavigationService,
        { provide: getRepositoryToken(MenuItemEntity), useValue: menuItemRepository },
        { provide: getRepositoryToken(MenuMenuItem), useValue: menuMenuItemRepository },
        { provide: getRepositoryToken(Menu), useValue: menuRepository },
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        { provide: getRepositoryToken(RoleMenu), useValue: roleMenuRepository },
        { provide: getRepositoryToken(ModuleEntity), useValue: moduleRepository },
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        { provide: getRepositoryToken(RoleModule), useValue: {} },
        { provide: getRepositoryToken(AuditLog), useValue: auditRepository },
        { provide: getRepositoryToken(Application), useValue: applicationRepository },
        { provide: getRepositoryToken(UserSession), useValue: sessionRepository },
        {
          provide: MenuMenuItemsService,
          useValue: { assertMenuRemainsVisible: jest.fn() },
        },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: AuditLogService, useValue: auditLogService },
      ],
    }).compile();

    service = app.get(NavigationService);
  });

  it('limits the session menu to active roles and records in the session application', async () => {
    sessionRepository.findOne.mockResolvedValueOnce({ application_id: 'app-a' });
    applicationRepository.findOne.mockResolvedValueOnce({ id: 'app-a', active: true });
    userRoleRepository.find.mockResolvedValueOnce([{ role_id: 'role-a' }, { role_id: 'role-b' }]);
    roleRepository.find.mockImplementationOnce(({ where }: { where: { applicationId: string } }) =>
      Promise.resolve(
        [
          { id: 'role-a', applicationId: 'app-a' },
          { id: 'role-b', applicationId: 'app-b' },
        ].filter((role) => role.applicationId === where.applicationId)
      )
    );
    roleMenuRepository.find.mockImplementationOnce(({ where }) => {
      expect(where).toMatchObject({ application_id: 'app-a', active: true });
      expect(where.role_id).toMatchObject({ value: ['role-a'] });
      return Promise.resolve([
        { role_id: 'role-a', menu_id: 'menu-a', application_id: 'app-a', active: true },
      ]);
    });
    menuRepository.find.mockImplementationOnce((query: unknown) => {
      expect(query).toMatchObject({ where: { applicationId: 'app-a' } });
      return Promise.resolve([
        { id: 'menu-a', applicationId: 'app-a', externalName: 'Inicio', icon: 'home' },
      ]);
    });
    menuMenuItemRepository.find.mockImplementationOnce((query: unknown) => {
      expect(query).toMatchObject({ where: { applicationId: 'app-a' } });
      return Promise.resolve([{ menuId: 'menu-a', menuItemId: 'item-a', applicationId: 'app-a' }]);
    });
    menuItemRepository.find.mockImplementationOnce((query: unknown) => {
      expect(query).toMatchObject({ where: { applicationId: 'app-a' } });
      return Promise.resolve([
        { id: 'item-a', applicationId: 'app-a', externalName: 'Panel', route: '/panel' },
      ]);
    });

    await expect(service.getMenusBySession('user-id', 'session-id')).resolves.toEqual([
      {
        id: 'menu-a',
        name: 'Inicio',
        icon: 'home',
        items: [{ id: 'item-a', name: 'Panel', route: '/panel', icon: undefined }],
      },
    ]);
    expect(sessionRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'session-id', user_id: 'user-id', active: true },
    });
    expect(applicationRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'app-a', active: true },
    });
  });

  it('returns an empty menu when the session application has no active roles', async () => {
    sessionRepository.findOne.mockResolvedValueOnce({ application_id: 'app-a' });
    applicationRepository.findOne.mockResolvedValueOnce({ id: 'app-a', active: true });
    userRoleRepository.find.mockResolvedValueOnce([{ role_id: 'role-b' }]);
    roleRepository.find.mockResolvedValueOnce([]);

    await expect(service.getMenusBySession('user-id', 'session-id')).resolves.toEqual([]);
    expect(roleMenuRepository.find).not.toHaveBeenCalled();
  });

  it('returns different authorized menus for sessions in different applications', async () => {
    sessionRepository.findOne.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve({ application_id: where.id === 'session-a' ? 'app-a' : 'app-b' })
    );
    applicationRepository.findOne.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve({ id: where.id, active: true })
    );
    userRoleRepository.find.mockResolvedValue([{ role_id: 'role-a' }, { role_id: 'role-b' }]);
    roleRepository.find.mockImplementation(({ where }: { where: { applicationId: string } }) =>
      Promise.resolve(
        [
          { id: 'role-a', applicationId: 'app-a' },
          { id: 'role-b', applicationId: 'app-b' },
        ].filter((role) => role.applicationId === where.applicationId)
      )
    );
    roleMenuRepository.find.mockImplementation(({ where }) => {
      const roleIds: unknown = where.role_id instanceof FindOperator ? where.role_id.value : [];
      return Promise.resolve(
        [
          { role_id: 'role-a', menu_id: 'menu-a', application_id: 'app-a', active: true },
          { role_id: 'role-b', menu_id: 'menu-b', application_id: 'app-b', active: true },
          { role_id: 'role-b', menu_id: 'forged', application_id: 'app-a', active: true },
        ].filter(
          (relation) =>
            relation.application_id === where.application_id &&
            Array.isArray(roleIds) &&
            roleIds.includes(relation.role_id)
        )
      );
    });
    menuRepository.find.mockImplementation(({ where }: { where: { applicationId: string } }) => {
      const suffix = where.applicationId.slice(-1);
      return Promise.resolve([
        { id: `menu-${suffix}`, applicationId: where.applicationId, externalName: suffix },
      ]);
    });
    menuMenuItemRepository.find.mockImplementation(
      ({ where }: { where: { applicationId: string } }) => {
        const suffix = where.applicationId.slice(-1);
        return Promise.resolve([
          {
            menuId: `menu-${suffix}`,
            menuItemId: `item-${suffix}`,
            applicationId: where.applicationId,
          },
        ]);
      }
    );
    menuItemRepository.find.mockImplementation(
      ({ where }: { where: { applicationId: string } }) => {
        const suffix = where.applicationId.slice(-1);
        return Promise.resolve([
          { id: `item-${suffix}`, applicationId: where.applicationId, externalName: suffix },
        ]);
      }
    );

    for (const suffix of ['a', 'b']) {
      const menus = await service.getMenusBySession('user-id', `session-${suffix}`);
      expect(menus).toEqual([
        {
          id: `menu-${suffix}`,
          name: suffix,
          icon: undefined,
          items: [{ id: `item-${suffix}`, name: suffix, route: undefined, icon: undefined }],
        },
      ]);
    }

    sessionRepository.findOne.mockReset();
    applicationRepository.findOne.mockReset();
    userRoleRepository.find.mockReset();
    roleRepository.find.mockReset();
    roleMenuRepository.find.mockReset();
    menuRepository.find.mockReset();
    menuMenuItemRepository.find.mockReset();
    menuItemRepository.find.mockReset();
  });

  it.each([null, { application_id: null }])(
    'rejects a missing, inactive or unscoped session without falling back',
    async (session) => {
      sessionRepository.findOne.mockResolvedValueOnce(session);
      await expect(service.getMenusBySession('user-id', 'session-id')).rejects.toMatchObject({
        status: 401,
      });
      expect(userRoleRepository.find).not.toHaveBeenCalled();
    }
  );

  it('rejects a session whose application is unavailable or inactive', async () => {
    sessionRepository.findOne.mockResolvedValueOnce({ application_id: 'app-a' });
    applicationRepository.findOne.mockResolvedValueOnce(null);
    await expect(service.getMenusBySession('user-id', 'session-id')).rejects.toMatchObject({
      status: 401,
    });
    expect(userRoleRepository.find).not.toHaveBeenCalled();
  });

  it('filters navigation history by UTC days and includes profile email', async () => {
    historyQueryBuilder.getManyAndCount.mockResolvedValue([
      [Object.assign(new AuditLog(), { id: '1', userId: 'user-id' })],
      1,
    ]);
    profiles.find.mockResolvedValue([{ id: 'user-id', email: 'user@example.test' }]);

    const result = await service.getNavigationHistory({
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      user_id: '123e4567-e89b-42d3-a456-426614174000',
    });

    expect(result.items[0].user_email).toBe('user@example.test');
    expect(historyQueryBuilder.andWhere).toHaveBeenCalledWith('audit.user_id = :filterUserId', {
      filterUserId: '123e4567-e89b-42d3-a456-426614174000',
    });
    expect(historyQueryBuilder.andWhere).toHaveBeenCalledWith('audit.created_at >= :startDate', {
      startDate: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(historyQueryBuilder.andWhere).toHaveBeenCalledWith('audit.created_at < :endExclusive', {
      endExclusive: new Date('2026-12-02T00:00:00.000Z'),
    });
  });

  it('uses exact UTC timestamp bounds for navigation history', async () => {
    historyQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
    await service.getNavigationHistory({
      startDate: '2026-12-01T06:00:00.000Z',
      endDate: '2026-12-18T06:00:00.000Z',
    });
    expect(historyQueryBuilder.andWhere).toHaveBeenCalledWith('audit.created_at >= :startDate', {
      startDate: new Date('2026-12-01T06:00:00.000Z'),
    });
    expect(historyQueryBuilder.andWhere).toHaveBeenCalledWith('audit.created_at < :endExclusive', {
      endExclusive: new Date('2026-12-18T06:00:00.000Z'),
    });
  });

  it('lists complete Menu Item records using catalog filters', async () => {
    const menuItem = Object.assign(new MenuItemEntity(), {
      id: 'item-id',
      internalName: 'home',
      externalName: 'Inicio',
      active: false,
      applicationId: 'app-id',
      created_by: 'creator-id',
      ip_creation: '127.0.0.1',
    });
    let options: unknown;
    menuItemRepository.find.mockImplementation((findOptions: unknown) => {
      options = findOptions;
      return Promise.resolve([menuItem]);
    });

    await expect(
      service.findAllMenuItems({
        applicationId: 'app-id',
        active: false,
        search: 'home',
      })
    ).resolves.toEqual([
      {
        id: 'item-id',
        internal_name: 'home',
        external_name: 'Inicio',
        active: false,
        applicationId: 'app-id',
        created_by: 'creator-id',
        ip_creation: '127.0.0.1',
      },
    ]);

    expect(options).toMatchObject({
      where: [
        { applicationId: 'app-id', active: false },
        { applicationId: 'app-id', active: false },
      ],
      order: { internalName: 'ASC' },
    });
    expect(options).toHaveProperty('where.0.internalName');
    expect(options).toHaveProperty('where.1.externalName');
  });

  it('maps a menu external name in its response', async () => {
    menuRepository.findOne.mockResolvedValue(
      Object.assign(new Menu(), {
        id: 'menu-id',
        internalName: 'main',
        externalName: 'Menú principal',
        active: true,
        applicationId: 'app-id',
      })
    );

    await expect(service.findMenuById('menu-id')).resolves.toEqual({
      id: 'menu-id',
      internal_name: 'main',
      external_name: 'Menú principal',
      active: true,
      applicationId: 'app-id',
    });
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
    menuMenuItemRepository.find.mockResolvedValue([
      {
        menuId: 'menu-id',
        menuItemId: 'active-item',
        applicationId: 'app-id',
        active: true,
        displayOrder: 1,
      },
      {
        menuId: 'menu-id',
        menuItemId: 'inactive-item',
        applicationId: 'app-id',
        active: true,
        displayOrder: 2,
      },
    ]);
    const items = [
      {
        id: 'active-item',
        applicationId: 'app-id',
        externalName: 'Dashboard',
        active: true,
      },
      {
        id: 'inactive-item',
        applicationId: 'app-id',
        externalName: 'Hidden',
        active: false,
      },
    ];
    menuItemRepository.find.mockImplementation(({ where }: { where: { active: boolean } }) =>
      Promise.resolve(items.filter((item) => where.active !== true || item.active))
    );

    await expect(service.getMenuSnapshotByUser('user-id')).resolves.toMatchObject({
      menus: [
        {
          id: 'menu-id',
          applicationId: 'app-id',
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

  it('resolves a shared item once per menu regardless of how many roles assign that menu', async () => {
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
    menuMenuItemRepository.find.mockResolvedValue([
      {
        menuId: 'menu-id',
        menuItemId: 'shared-item',
        applicationId: 'app-id',
        active: true,
        displayOrder: 4,
      },
    ]);
    menuItemRepository.find.mockResolvedValue([
      {
        id: 'shared-item',
        applicationId: 'app-id',
        externalName: 'Shared',
        active: true,
      },
    ]);

    await expect(service.getMenuSnapshotByUser('user-id')).resolves.toMatchObject({
      menus: [{ id: 'menu-id', items: [{ id: 'shared-item', name: 'Shared' }] }],
    });
  });

  it('returns menu and item details in association order with the item primary key', async () => {
    menuRepository.findOne.mockResolvedValue({
      id: 'menu-id',
      applicationId: 'app-id',
      externalName: 'Main menu',
    });
    menuMenuItemRepository.find.mockResolvedValue([
      {
        id: 'first-assignment',
        menuId: 'menu-id',
        menuItemId: 'shared-item',
        applicationId: 'app-id',
        displayOrder: 2,
        description: 'First link',
        active: true,
      },
      {
        id: 'second-assignment',
        menuId: 'menu-id',
        menuItemId: 'second-item',
        applicationId: 'app-id',
        displayOrder: 6,
        description: null,
        active: true,
        created_by: 'relation-creator',
        ip_update: '10.0.0.2',
      },
    ]);
    menuItemRepository.find.mockResolvedValue([
      {
        id: 'second-item',
        applicationId: 'app-id',
        internalName: 'second',
        externalName: 'Second',
        route: '/second',
        active: true,
        created_by: 'item-creator',
      },
      {
        id: 'shared-item',
        menu_id: 'menu-id',
        menu_name: 'Main menu',
        menu_item_id: 'shared-item',
        menu_item_name: 'Shared',
        description: 'First link',
        display_order: 2,
        applicationId: 'app-id',
        internalName: 'shared',
        externalName: 'Shared',
        active: true,
      },
    ]);

    const response = await service.findMenuItems('menu-id');
    expect(response).toEqual([
      expect.objectContaining({
        id: 'first-assignment',
      }),
      expect.objectContaining({
        id: 'second-assignment',
        created_by: 'relation-creator',
        ip_update: '10.0.0.2',
        menu_id: 'menu-id',
        menu_name: 'Main menu',
        application_name: 'AIM',
        menu_item_id: 'second-item',
        menu_item_name: 'Second',
        description: null,
        display_order: 6,
      }),
    ]);
    for (const item of response) {
      expect(item).not.toHaveProperty('route');
      expect(item).not.toHaveProperty('icon');
      expect(item).not.toHaveProperty('moduleId');
      expect(item).not.toHaveProperty('internalName');
      expect(item).not.toHaveProperty('externalName');
      expect(item).not.toHaveProperty('internal_name');
      expect(item).not.toHaveProperty('external_name');
      expect(item).not.toHaveProperty('nombre');
    }
    expect(menuMenuItemRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({ order: { displayOrder: 'ASC' } })
    );
  });

  it.each([
    ['default', undefined, true, [{ id: 'active-assignment', active: true }]],
    ['active', { active: true }, true, [{ id: 'active-assignment', active: true }]],
    ['inactive', { active: false }, false, [{ id: 'inactive-assignment', active: false }]],
    [
      'includeInactive takes precedence',
      { active: false, includeInactive: true },
      undefined,
      [
        { id: 'active-assignment', active: true },
        { id: 'inactive-assignment', active: false },
      ],
    ],
  ])('filters and returns association status: %s', async (_label, query, active, expected) => {
    menuRepository.findOne.mockResolvedValue({ id: 'menu-id', applicationId: 'app-id' });
    const relations = [
      {
        id: 'active-assignment',
        menuItemId: 'active-relation',
        applicationId: 'app-id',
        active: true,
      },
      {
        id: 'inactive-assignment',
        menuItemId: 'inactive-relation',
        applicationId: 'app-id',
        active: false,
      },
    ];
    menuMenuItemRepository.find.mockImplementation(({ where }: { where: { active?: boolean } }) =>
      Promise.resolve(
        relations.filter(
          (relation) => where.active === undefined || relation.active === where.active
        )
      )
    );
    menuItemRepository.find.mockResolvedValue([
      { id: 'active-relation', applicationId: 'app-id', active: false },
      { id: 'inactive-relation', applicationId: 'app-id', active: true },
    ]);

    await expect(service.findMenuItems('menu-id', query)).resolves.toMatchObject(expected);
    expect(menuMenuItemRepository.find).toHaveBeenCalledWith({
      where: active === undefined ? { menuId: 'menu-id' } : { menuId: 'menu-id', active },
      order: { displayOrder: 'ASC' },
    });
    const itemWhere = menuItemRepository.find.mock.calls[0][0].where;
    expect(itemWhere).toEqual([expect.not.objectContaining({ active: expect.anything() })]);
  });

  it('keeps name search and application isolation when listing menu associations', async () => {
    menuRepository.findOne.mockResolvedValue({ id: 'menu-id', applicationId: 'app-id' });
    menuMenuItemRepository.find.mockResolvedValue([
      { id: 'item-assignment', menuItemId: 'item-id', applicationId: 'app-id', active: false },
      { menuItemId: 'other-item', applicationId: 'other-app', active: false },
    ]);
    menuItemRepository.find.mockResolvedValue([
      { id: 'item-id', applicationId: 'app-id', active: true },
      { id: 'other-item', applicationId: 'other-app', active: true },
    ]);

    await expect(
      service.findMenuItems('menu-id', { applicationId: 'app-id', active: false, search: 'home' })
    ).resolves.toMatchObject([{ id: 'item-assignment', active: false }]);
    const itemWhere = menuItemRepository.find.mock.calls[0][0].where;
    expect(itemWhere).toEqual([
      expect.objectContaining({ internalName: expect.anything() }),
      expect.objectContaining({ externalName: expect.anything() }),
    ]);
    expect(itemWhere[0]).not.toHaveProperty('active');
    expect(itemWhere[1]).not.toHaveProperty('active');

    await expect(service.findMenuItems('menu-id', { applicationId: 'other-app' })).resolves.toEqual(
      []
    );
    expect(menuMenuItemRepository.find).toHaveBeenCalledTimes(1);
  });

  it('creates a menu item independently from menus and order', async () => {
    const dto = {
      module_id: 'module-id',
      internal_name: 'menu_item_portfolio_e_home',
      external_name: 'Inicio',
      route: '/',
      icon: 'home',
      application_id: 'app-id',
    };
    const auditContext = {
      userId: 'actor-id',
      applicationId: 'app-id',
      ip: '127.0.0.1',
      now: new Date(),
    };
    menuItemRepository.findOne.mockResolvedValue(null);
    const itemToCreate = Object.assign(new MenuItemEntity(), {
      moduleId: dto.module_id,
      internalName: dto.internal_name,
      externalName: dto.external_name,
      route: dto.route,
      icon: dto.icon,
      applicationId: dto.application_id,
      active: true,
    });
    menuItemRepository.create.mockReturnValue(itemToCreate);
    menuItemRepository.save.mockResolvedValue(
      Object.assign(new MenuItemEntity(), itemToCreate, { id: 'item-id' })
    );
    moduleRepository.findOne.mockResolvedValue({ id: 'module-id', application_id: 'app-id' });
    auditContextService.getContext.mockReturnValue(auditContext);

    await expect(service.createMenuItem(dto)).resolves.toMatchObject({
      id: 'item-id',
      moduleId: 'module-id',
      applicationId: 'app-id',
    });

    const savedItem = menuItemRepository.create.mock.calls[0][0];
    expect(savedItem).not.toHaveProperty('menuId');
    expect(menuMenuItemRepository.save).not.toHaveBeenCalled();
    expect(auditLogService.record).toHaveBeenCalledTimes(1);
  });

  it('rejects a duplicate internal name', async () => {
    menuItemRepository.findOne.mockResolvedValue({
      id: 'existing-item',
      internalName: 'menu_item_portfolio_e_home',
    });

    await expect(
      service.createMenuItem({
        module_id: 'module-id',
        internal_name: 'menu_item_portfolio_e_home',
        external_name: 'Inicio',
        application_id: 'app-id',
      })
    ).rejects.toThrow('Ya existe un Menu Item con internal_name');
    expect(menuItemRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a module from a different application', async () => {
    menuItemRepository.findOne.mockResolvedValue(null);
    moduleRepository.findOne.mockResolvedValue({
      id: 'module-id',
      application_id: 'another-app',
    });

    await expect(
      service.createMenuItem({
        module_id: 'module-id',
        internal_name: 'menu_item_portfolio_e_home',
        external_name: 'Inicio',
        application_id: 'app-id',
      })
    ).rejects.toThrow('El módulo y el Menu Item deben pertenecer a la misma aplicación');
    expect(menuItemRepository.save).not.toHaveBeenCalled();
  });

  it('exports the new associations while retaining the legacy menuItems collection', async () => {
    const builders = setupExportQueries();

    await expect(service.exportNavigation({})).resolves.toMatchObject({
      menus: [{ id: 'menu-id', internal_name: 'main', external_name: 'Menú principal' }],
      menuItems: [{ id: 'legacy-item', internal_name: 'home', external_name: 'Inicio' }],
      menuItemAssociations: [{ id: 'association' }],
      roleMenus: [],
    });
    for (const builder of builders) {
      expect(builder.andWhere).not.toHaveBeenCalled();
    }
    expect(builders[0].orderBy).toHaveBeenCalledWith('menu.displayOrder', 'ASC');
    expect(builders[2].orderBy).toHaveBeenCalledWith('association.menuId', 'ASC');
    expect(builders[2].addOrderBy).toHaveBeenCalledWith('association.displayOrder', 'ASC');
  });

  it('applies all creation filters independently to each exported collection', async () => {
    const builders = setupExportQueries();
    const userId = '123e4567-e89b-42d3-a456-426614174000';
    const result = await service.exportNavigation({
      format: 'csv',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      user_id: userId,
    });

    expect(result).toMatchObject({
      format: 'csv',
      rows: 0,
      data: [],
      menuItemAssociations: [{ id: 'association' }],
    });
    ['menu', 'item', 'association', 'roleMenu'].forEach((alias, index) => {
      expect(builders[index].andWhere).toHaveBeenCalledWith(`${alias}.created_at >= :startDate`, {
        startDate: new Date('2026-12-01T00:00:00.000Z'),
      });
      expect(builders[index].andWhere).toHaveBeenCalledWith(`${alias}.created_at < :endExclusive`, {
        endExclusive: new Date('2026-12-02T00:00:00.000Z'),
      });
      expect(builders[index].andWhere).toHaveBeenCalledWith(`${alias}.created_by = :filterUserId`, {
        filterUserId: userId,
      });
    });
  });

  it('accepts individual filters and rejects reversed ranges before querying', async () => {
    const builders = setupExportQueries();
    await service.exportNavigation({ endDate: '2026-12-18T06:00:00.000Z' });
    for (const builder of builders) {
      expect(builder.andWhere).toHaveBeenCalledTimes(1);
      expect(builder.andWhere).toHaveBeenCalledWith(expect.stringContaining('< :endExclusive'), {
        endExclusive: new Date('2026-12-18T06:00:00.000Z'),
      });
    }
    jest.clearAllMocks();
    await expect(
      service.exportNavigation({ startDate: '2026-12-02', endDate: '2026-12-01' })
    ).rejects.toThrow('startDate');
    for (const builder of builders) {
      expect(builder.getMany).not.toHaveBeenCalled();
    }
  });

  function setupExportQueries() {
    const builder = (rows: object[]) => ({
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(rows),
    });
    const builders = [
      builder([{ id: 'menu-id', internalName: 'main', externalName: 'Menú principal' }]),
      builder([{ id: 'legacy-item', internalName: 'home', externalName: 'Inicio' }]),
      builder([{ id: 'association' }]),
      builder([]),
    ];
    menuRepository.createQueryBuilder.mockReturnValue(builders[0]);
    menuItemRepository.createQueryBuilder.mockReturnValue(builders[1]);
    menuMenuItemRepository.createQueryBuilder.mockReturnValue(builders[2]);
    roleMenuRepository.createQueryBuilder.mockReturnValue(builders[3]);
    return builders;
  }
});
