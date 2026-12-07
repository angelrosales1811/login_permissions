import { ConflictException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { RoleMenu } from '../roles/entities/role-menu.entity';
import { MenuMenuItem } from './entities/menu-menu-item.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { Menu } from './entities/menu.entity';
import { MenuMenuItemsService } from './menu-menu-items.service';

describe('MenuMenuItemsService', () => {
  const menuA = {
    id: 'menu-a',
    applicationId: 'app-a',
    internalName: 'menu_a',
  } as Menu;
  const menuB = {
    id: 'menu-b',
    applicationId: 'app-a',
    internalName: 'menu_b',
  } as Menu;
  const sharedItem = {
    id: 'shared-item',
    applicationId: 'app-a',
    internalName: 'item_shared',
    active: true,
  } as MenuItemEntity;
  let service: MenuMenuItemsService;
  let menuMenuItemRepository: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let menuRepository: { findOne: jest.Mock };
  let menuItemRepository: { findOne: jest.Mock; find: jest.Mock };
  let roleMenuRepository: { findOne: jest.Mock };
  let auditLogService: { record: jest.Mock };
  let dataSource: { transaction: jest.Mock };

  beforeEach(() => {
    menuMenuItemRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((data: Partial<MenuMenuItem>) => Object.assign(new MenuMenuItem(), data)),
      save: jest.fn((relation: MenuMenuItem) => Promise.resolve(relation)),
    };
    menuRepository = {
      findOne: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === menuA.id ? menuA : where.id === menuB.id ? menuB : null)
      ),
    };
    menuItemRepository = {
      findOne: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === sharedItem.id ? sharedItem : null)
      ),
      find: jest.fn().mockResolvedValue([]),
    };
    roleMenuRepository = { findOne: jest.fn().mockResolvedValue(null) };
    auditLogService = { record: jest.fn() };
    dataSource = { transaction: jest.fn() };
    const auditContextService = {
      getContext: jest.fn().mockReturnValue({
        userId: 'actor-id',
        now: new Date('2026-12-03T12:00:00.000Z'),
        ip: '127.0.0.1',
      }),
    };
    service = new MenuMenuItemsService(
      menuMenuItemRepository as unknown as Repository<MenuMenuItem>,
      menuRepository as unknown as Repository<Menu>,
      menuItemRepository as unknown as Repository<MenuItemEntity>,
      roleMenuRepository as unknown as Repository<RoleMenu>,
      dataSource as unknown as DataSource,
      auditContextService as unknown as AuditContextService,
      new AuditEntityService(),
      auditLogService as unknown as AuditLogService
    );
  });

  it('allows one Menu Item to have independent order in multiple menus', async () => {
    const first = await service.create('menu-a', {
      menu_id: 'menu-a',
      menu_item_id: 'shared-item',
      display_order: 2,
    });
    const second = await service.create('menu-b', {
      menu_id: 'menu-b',
      menu_item_id: 'shared-item',
      display_order: 8,
    });

    expect(first).toMatchObject({
      menuId: 'menu-a',
      menuItemId: 'shared-item',
      applicationId: 'app-a',
      description: 'menu_a/item_shared',
      displayOrder: 2,
      active: true,
    });
    expect(second).toMatchObject({
      menuId: 'menu-b',
      menuItemId: 'shared-item',
      displayOrder: 8,
    });
    expect(menuMenuItemRepository.save).toHaveBeenCalledTimes(2);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CREATE_MENU_MENU_ITEM' })
    );
  });

  it('assigns the next association order when display_order is omitted', async () => {
    menuMenuItemRepository.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'last-link', displayOrder: 4, active: true });

    await service.create('menu-a', { menu_id: 'menu-a', menu_item_id: 'shared-item' });

    expect(menuMenuItemRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ displayOrder: 5 })
    );
  });

  it('rejects associations across applications', async () => {
    menuItemRepository.findOne.mockResolvedValueOnce({
      ...sharedItem,
      applicationId: 'other-app',
    });

    await expect(
      service.create('menu-a', {
        menu_id: 'menu-a',
        menu_item_id: 'shared-item',
        display_order: 1,
      })
    ).rejects.toBeInstanceOf(ConflictException);
    expect(menuMenuItemRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a second active association for the same menu and item', async () => {
    menuMenuItemRepository.findOne.mockResolvedValueOnce({
      id: 'existing-link',
      menuId: 'menu-a',
      menuItemId: 'shared-item',
      active: true,
    });

    await expect(
      service.create('menu-a', {
        menu_id: 'menu-a',
        menu_item_id: 'shared-item',
        display_order: 1,
      })
    ).rejects.toBeInstanceOf(ConflictException);
    expect(menuMenuItemRepository.save).not.toHaveBeenCalled();
  });

  it('prevents deactivating the last visible item for an actively assigned menu', async () => {
    menuMenuItemRepository.findOne.mockResolvedValue({
      id: 'link-id',
      menuId: 'menu-a',
      menuItemId: 'shared-item',
      displayOrder: 1,
      active: true,
    });
    roleMenuRepository.findOne.mockResolvedValue({ active: true });
    menuMenuItemRepository.find.mockResolvedValue([
      { menuId: 'menu-a', menuItemId: 'shared-item', active: true },
    ]);

    await expect(service.updateStatus('menu-a', 'shared-item', false)).rejects.toMatchObject({
      status: 409,
    });
    expect(menuMenuItemRepository.save).not.toHaveBeenCalled();
  });

  it('replaces associations transactionally and persists independent display orders', async () => {
    menuItemRepository.find.mockResolvedValue([
      { ...sharedItem, id: 'item-one' },
      { ...sharedItem, id: 'item-two', internalName: 'item_two' },
    ]);
    const txMenuRepository = { findOne: jest.fn().mockResolvedValue(menuA) };
    const txMenuMenuItemRepository = {
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((data: Partial<MenuMenuItem>) => Object.assign(new MenuMenuItem(), data)),
      save: jest.fn((relation: MenuMenuItem) => Promise.resolve(relation)),
    };
    const manager = {
      getRepository: jest.fn((entity: unknown) =>
        entity === Menu ? txMenuRepository : txMenuMenuItemRepository
      ),
    };
    dataSource.transaction.mockImplementation((callback: (manager: unknown) => unknown) =>
      callback(manager)
    );

    const result = await service.replace('menu-a', {
      items: [
        { menu_item_id: 'item-one', display_order: 2 },
        { menu_item_id: 'item-two', display_order: 7 },
      ],
    });

    expect(result.map((relation) => relation.displayOrder)).toEqual([2, 7]);
    expect(txMenuMenuItemRepository.save).toHaveBeenCalledTimes(2);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BULK_REPLACE_MENU_MENU_ITEMS' })
    );
  });

  it('rejects a replacement that would leave an assigned menu without visible items', async () => {
    roleMenuRepository.findOne.mockResolvedValue({ active: true });

    await expect(service.replace('menu-a', { items: [] })).rejects.toMatchObject({
      status: 409,
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});
