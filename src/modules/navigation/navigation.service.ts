import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Menu } from './entities/menu.entity';

import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';

import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';

import { AUDIT_ACTIONS } from '../../common/constants/audit-actions.constant';
import { AUDIT_ENTITIES } from '../../common/constants/audit-entities.constant';
import { AUDIT_MODULES } from '../../common/constants/audit-modules.constant';

import { In, Repository } from 'typeorm';

import { Module } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { RoleMenu } from '../roles/entities/role-menu.entity';
import { Role } from '../roles/entities/role.entity';

import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CreateMenuItemDto } from './dto/create-menu-item.dto';
import { MenuResponseDto } from './dto/menu-response.dto';
import { ReorderMenuItemDto } from './dto/reorder-menu-item.dto';
import { UpdateMenuItemDto } from './dto/update-menu-item.dto';

import { AuditLog } from '../audit/entities/audit-log.entity';
import { UserRole } from '../roles/entities/user-role.entity';

import { NavigationHistoryQueryDto } from './dto/navigation-history-query.dto';

export interface MenuAccessAuditContext {
  moduleIds: string[];
  permissionIds: string[];
  shouldRecord: boolean;
}

export interface UserMenuSnapshot {
  menus: MenuResponseDto[];
  auditContext: MenuAccessAuditContext;
}

@Injectable()
export class NavigationService {
  constructor(
    @InjectRepository(MenuItemEntity)
    private readonly menuItemRepository: Repository<MenuItemEntity>,

    @InjectRepository(Menu)
    private readonly menuRepository: Repository<Menu>,

    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(RoleMenu)
    private readonly roleMenuRepository: Repository<RoleMenu>,

    @InjectRepository(Module)
    private readonly moduleRepository: Repository<Module>,

    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,

    @InjectRepository(RoleModule)
    private readonly roleModuleRepository: Repository<RoleModule>,

    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,

    private readonly auditContextService: AuditContextService,
    private readonly auditEntityService: AuditEntityService,
    private readonly auditLogService: AuditLogService
  ) {}

  private async buildMenusFromRoleIds(roleIds: string[]): Promise<MenuResponseDto[]> {
    if (!roleIds.length) {
      return [];
    }

    const activeRoles = await this.roleRepository.find({
      where: { id: In(roleIds), active: true },
    });
    const activeRoleIds = activeRoles.map((role) => role.id);
    if (!activeRoleIds.length) {
      return [];
    }

    const roleMenus = await this.roleMenuRepository.find({
      where: { role_id: In(activeRoleIds), active: true },
    });
    if (!roleMenus.length) {
      return [];
    }

    const menus = await this.menuRepository.find({
      where: {
        id: In([...new Set(roleMenus.map((relation) => relation.menu_id))]),
        active: true,
      },
      order: { displayOrder: 'ASC' },
    });
    const activeMenuIds = new Set(
      menus
        .filter((menu) =>
          roleMenus.some(
            (relation) =>
              relation.menu_id === menu.id && relation.application_id === menu.applicationId
          )
        )
        .map((menu) => menu.id)
    );
    if (!activeMenuIds.size) {
      return [];
    }

    const menuItems = await this.menuItemRepository.find({
      where: { menuId: In([...activeMenuIds]), active: true },
      order: { displayOrder: 'ASC' },
    });

    return menus
      .filter((menu) => activeMenuIds.has(menu.id))
      .map((menu) => ({
        id: menu.id,
        name: menu.externalName,
        icon: menu.icon,
        items: menuItems
          .filter((item) => item.menuId === menu.id && item.applicationId === menu.applicationId)
          .map((item) => ({
            id: item.id,
            name: item.externalName,
            route: item.route ?? undefined,
            icon: item.icon ?? undefined,
          })),
      }))
      .filter((menu) => menu.items.length > 0);
  }

  async getMenusByUser(userId: string): Promise<MenuResponseDto[]> {
    const snapshot = await this.getMenuSnapshotByUser(userId);
    return snapshot.menus;
  }

  async getMenuSnapshotByUser(userId: string): Promise<UserMenuSnapshot> {
    const userRoles = await this.userRoleRepository.find({
      where: { user_id: userId, active: true },
    });
    const roleIds = userRoles.map((relation) => relation.role_id);
    const auditContext = { moduleIds: [], permissionIds: [], shouldRecord: false };

    return {
      menus: await this.buildMenusFromRoleIds(roleIds),
      auditContext,
    };
  }

  async recordMenuAccess(userId: string, auditContext: MenuAccessAuditContext): Promise<void> {
    if (!auditContext.shouldRecord) {
      return;
    }

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.NAVIGATION_MODULE_FILTER,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: userId,
      newValues: {
        moduleCount: auditContext.moduleIds.length,
        modules: auditContext.moduleIds,
        permissionCount: auditContext.permissionIds.length,
      },
    });
  }

  async getMenuSimulationByUser(userId: string): Promise<MenuResponseDto[]> {
    const menus = await this.getMenusByUser(userId);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.SIMULATE_USER_MENU,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: userId,
      newValues: {
        simulatedUserId: userId,
      },
    });

    return menus;
  }

  async getMenuSimulationByRole(roleId: string): Promise<MenuResponseDto[]> {
    const role = await this.roleRepository.findOne({ where: { id: roleId, active: true } });
    if (!role) {
      throw new NotFoundException(`Role ${roleId} not found or inactive`);
    }
    const menus = await this.buildMenusFromRoleIds([roleId]);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.SIMULATE_ROLE_MENU,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: roleId,
      newValues: {
        simulatedRoleId: roleId,
      },
    });

    return menus;
  }

  async getRoleModules(roleId: string) {
    const roleModules = await this.roleModuleRepository.find({
      where: {
        role_id: roleId,
        active: true,
      },
    });

    if (!roleModules.length) {
      return {
        roleId,
        totalModules: 0,
        modules: [],
      };
    }

    const moduleIds = roleModules.map((module) => module.module_id);

    const modules = await this.moduleRepository
      .createQueryBuilder('m')
      .where('m.active = true')
      .andWhere('m.id IN (:...moduleIds)', {
        moduleIds,
      })
      .orderBy('m.display_order', 'ASC')
      .getMany();

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.NAVIGATION_MODULE_FILTER,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: roleId,
      newValues: {
        roleId,
        moduleCount: modules.length,
        moduleIds,
      },
    });

    return {
      roleId,
      totalModules: modules.length,
      modules: modules.map((module) => ({
        id: module.id,
        internalName: module.internal_name,
        externalName: module.external_name,
        applicationId: module.application_id,
      })),
    };
  }

  async getNavigationHistory(query: NavigationHistoryQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.auditRepository
      .createQueryBuilder('audit')
      .where('audit.moduleName = :module', {
        module: AUDIT_MODULES.NAVIGATION,
      });

    if (query.action) {
      qb.andWhere('audit.action = :action', {
        action: query.action,
      });
    }

    qb.orderBy('audit.created_at', 'DESC');

    qb.skip((page - 1) * limit);
    qb.take(limit);

    const [items, total] = await qb.getManyAndCount();
    await this.auditLogService.record({
      action: AUDIT_ACTIONS.VIEW_NAVIGATION_HISTORY,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: undefined,
      newValues: {
        filters: query,
      },
    });
    return {
      page,
      limit,
      total,
      items,
    };
  }

  async exportNavigation(format: 'json' | 'csv') {
    const menus = await this.menuRepository.find({
      order: {
        displayOrder: 'ASC',
      },
    });

    const items = await this.menuItemRepository.find();

    const roleMenus = await this.roleMenuRepository.find();

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.EXPORT_NAVIGATION,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: undefined,
      newValues: {
        format,
        menus: menus.length,
        menuItems: items.length,
        roleMenus: roleMenus.length,
      },
    });
    if (format === 'json') {
      return {
        menus,
        menuItems: items,
        roleMenus,
      };
    }

    return {
      format: 'csv',
      rows: roleMenus.length,
      data: roleMenus.map((relation) => ({
        roleId: relation.role_id,
        menuId: relation.menu_id,
        applicationId: relation.application_id,
        active: relation.active,
      })),
    };
  }

  async hasAvailableMenus(userId: string): Promise<boolean> {
    const menus = await this.getMenusByUser(userId);

    return menus.length > 0;
  }

  async createMenu(dto: CreateMenuDto): Promise<Menu> {
    const exists = await this.menuRepository.findOne({
      where: {
        internalName: dto.internal_name,
        applicationId: dto.application_id,
      },
    });

    if (exists) {
      throw new ConflictException('El menú ya existe');
    }

    const displayOrderExists = await this.menuRepository.findOne({
      where: {
        applicationId: dto.application_id,
        displayOrder: dto.display_order,
        active: true,
      },
    });

    if (displayOrderExists) {
      throw new ConflictException(`Ya existe un menú activo con displayOrder ${dto.display_order}`);
    }

    const menu = this.menuRepository.create({
      internalName: dto.internal_name,
      externalName: dto.external_name,
      icon: dto.icon,
      displayOrder: dto.display_order,
      applicationId: dto.application_id,
      active: true,
    });

    const context = this.auditContextService.getContext();
    if (!context.userId) {
      throw new UnauthorizedException('Audit context not initialized');
    }

    this.auditEntityService.applyCreationAudit(menu, context);

    const saved = await this.menuRepository.save(menu);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.CREATE_MENU,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: saved.id,
      applicationId: saved.applicationId,
      newValues: { ...saved },
    });

    return saved;
  }

  async findMenus(query?: CatalogFilterDto): Promise<Menu[]> {
    let where = {};

    if (!query?.includeInactive) {
      where =
        query?.active !== undefined
          ? {
              active: query.active,
            }
          : {
              active: true,
            };
    }

    return this.menuRepository.find({
      where,
      order: {
        displayOrder: 'ASC',
      },
    });
  }

  async findMenuById(id: string): Promise<Menu> {
    const menu = await this.menuRepository.findOne({
      where: { id },
    });

    if (!menu) {
      throw new NotFoundException('Menú no encontrado');
    }

    return menu;
  }

  async findMenuItemById(id: string): Promise<MenuItemEntity> {
    const item = await this.menuItemRepository.findOne({
      where: { id },
    });

    if (!item) {
      throw new NotFoundException('Menu Item no encontrado');
    }

    return item;
  }

  async updateMenu(id: string, dto: UpdateMenuDto): Promise<Menu> {
    const menu = await this.findMenuById(id);

    const oldValues = {
      ...menu,
    };

    if (dto.display_order !== undefined && dto.display_order !== menu.displayOrder) {
      const duplicateOrder = await this.menuRepository.findOne({
        where: {
          applicationId: menu.applicationId,
          displayOrder: dto.display_order,
          active: true,
        },
      });

      if (duplicateOrder && duplicateOrder.id !== menu.id) {
        throw new ConflictException(
          `Ya existe un menú activo con displayOrder ${dto.display_order}`
        );
      }
    }

    if (dto.internal_name !== undefined) {
      menu.internalName = dto.internal_name;
    }

    if (dto.external_name !== undefined) {
      menu.externalName = dto.external_name;
    }

    if (dto.icon !== undefined) {
      menu.icon = dto.icon;
    }

    if (dto.display_order !== undefined) {
      menu.displayOrder = dto.display_order;
    }

    if (dto.application_id !== undefined) {
      menu.applicationId = dto.application_id;
    }

    const context = this.auditContextService.getContext();
    if (!context.userId) {
      throw new UnauthorizedException('Audit context not initialized');
    }

    this.auditEntityService.applyUpdateAudit(menu, context);

    const updated = await this.menuRepository.save(menu);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.UPDATE_MENU,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: updated.id,
      applicationId: updated.applicationId,
      oldValues,
      newValues: {
        ...updated,
      },
    });

    return updated;
  }

  async updateMenuStatus(id: string, active: boolean): Promise<Menu> {
    const menu = await this.findMenuById(id);

    const previousActive = menu.active;

    const oldValues = {
      ...menu,
    };

    menu.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(menu, context);

    const updated = await this.menuRepository.save(menu);

    const action =
      !previousActive && active
        ? AUDIT_ACTIONS.REACTIVATE_MENU
        : previousActive && !active
          ? AUDIT_ACTIONS.DEACTIVATE_MENU
          : active
            ? AUDIT_ACTIONS.REACTIVATE_MENU
            : AUDIT_ACTIONS.DEACTIVATE_MENU;

    await this.auditLogService.record({
      action,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: updated.id,
      applicationId: updated.applicationId,
      oldValues,
      newValues: {
        id: updated.id,
        active: updated.active,
      },
    });

    return updated;
  }

  async createMenuItem(dto: CreateMenuItemDto): Promise<MenuItemEntity> {
    await this.findMenuById(dto.menu_id);

    const module = await this.moduleRepository.findOne({
      where: {
        id: dto.module_id,
        active: true,
      },
    });

    if (!module) {
      throw new NotFoundException('Módulo no encontrado');
    }

    const exists = await this.menuItemRepository.findOne({
      where: {
        menuId: dto.menu_id,
        displayOrder: dto.display_order,
        active: true,
      },
    });

    if (exists) {
      throw new ConflictException(`Ya existe un Menu Item con displayOrder ${dto.display_order}`);
    }

    const item = this.menuItemRepository.create({
      menuId: dto.menu_id,
      moduleId: dto.module_id,
      internalName: dto.internal_name,
      externalName: dto.external_name,
      route: dto.route,
      icon: dto.icon,
      displayOrder: dto.display_order,
      applicationId: dto.application_id,
      active: true,
    });

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyCreationAudit(item, context);

    const saved = await this.menuItemRepository.save(item);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.CREATE_MENU_ITEM,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU_ITEM,
      recordId: saved.id,
      applicationId: saved.applicationId,
      newValues: { ...saved },
    });

    return saved;
  }

  async findMenuItems(menuId: string): Promise<MenuItemEntity[]> {
    return this.menuItemRepository.find({
      where: {
        menuId,
        active: true,
      },
      order: {
        displayOrder: 'ASC',
      },
    });
  }

  async updateMenuItem(id: string, dto: UpdateMenuItemDto): Promise<MenuItemEntity> {
    const menuItem = await this.findMenuItemById(id);

    const oldValues = { ...menuItem };

    if (dto.display_order !== undefined && dto.display_order !== menuItem.displayOrder) {
      const duplicateOrder = await this.menuItemRepository.findOne({
        where: {
          menuId: menuItem.menuId,
          displayOrder: dto.display_order,
          active: true,
        },
      });

      if (duplicateOrder && duplicateOrder.id !== menuItem.id) {
        throw new ConflictException(
          `Ya existe un Menu Item activo con displayOrder ${dto.display_order}`
        );
      }
    }

    if (dto.module_id !== undefined) {
      const module = await this.moduleRepository.findOne({
        where: {
          id: dto.module_id,
          active: true,
        },
      });

      if (!module) {
        throw new NotFoundException('Módulo no encontrado');
      }

      menuItem.moduleId = dto.module_id;
    }

    menuItem.internalName = dto.internal_name ?? menuItem.internalName;

    menuItem.externalName = dto.external_name ?? menuItem.externalName;

    menuItem.route = dto.route ?? menuItem.route;

    menuItem.icon = dto.icon ?? menuItem.icon;

    menuItem.displayOrder = dto.display_order ?? menuItem.displayOrder;

    menuItem.applicationId = dto.application_id ?? menuItem.applicationId;

    const context = this.auditContextService.getContext();

    if (!context.userId) {
      throw new UnauthorizedException('Audit context not initialized');
    }

    this.auditEntityService.applyUpdateAudit(menuItem, context);

    const updated = await this.menuItemRepository.save(menuItem);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.UPDATE_MENU_ITEM,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU_ITEM,
      recordId: updated.id,
      applicationId: updated.applicationId,
      oldValues,
      newValues: { ...updated },
    });

    return updated;
  }

  async reorderMenuItem(id: string, dto: ReorderMenuItemDto): Promise<MenuItemEntity> {
    const menuItem = await this.findMenuItemById(id);

    const oldValues = {
      displayOrder: menuItem.displayOrder,
    };

    const duplicateOrder = await this.menuItemRepository.findOne({
      where: {
        menuId: menuItem.menuId,
        displayOrder: dto.display_order,
        active: true,
      },
    });

    if (duplicateOrder && duplicateOrder.id !== menuItem.id) {
      throw new ConflictException(
        `Ya existe un Menu Item activo con displayOrder ${dto.display_order}`
      );
    }

    menuItem.displayOrder = dto.display_order;

    const context = this.auditContextService.getContext();

    if (!context.userId) {
      throw new UnauthorizedException('Audit context not initialized');
    }

    this.auditEntityService.applyUpdateAudit(menuItem, context);

    const updated = await this.menuItemRepository.save(menuItem);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.REORDER_MENU_ITEM,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU_ITEM,
      recordId: updated.id,
      applicationId: updated.applicationId,
      oldValues,
      newValues: {
        displayOrder: updated.displayOrder,
      },
    });

    return updated;
  }

  async updateMenuItemStatus(id: string, active: boolean): Promise<MenuItemEntity> {
    const menuItem = await this.findMenuItemById(id);

    const previousActive = menuItem.active;

    const oldValues = {
      ...menuItem,
    };

    if (active) {
      const duplicateOrder = await this.menuItemRepository.findOne({
        where: {
          menuId: menuItem.menuId,
          displayOrder: menuItem.displayOrder,
          active: true,
        },
      });

      if (duplicateOrder && duplicateOrder.id !== menuItem.id) {
        throw new ConflictException(
          `Ya existe un Menu Item activo con displayOrder ${menuItem.displayOrder}`
        );
      }
    }

    menuItem.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(menuItem, context);

    const updated = await this.menuItemRepository.save(menuItem);

    const action =
      !previousActive && active
        ? AUDIT_ACTIONS.REACTIVATE_MENU_ITEM
        : previousActive && !active
          ? AUDIT_ACTIONS.DEACTIVATE_MENU_ITEM
          : active
            ? AUDIT_ACTIONS.REACTIVATE_MENU_ITEM
            : AUDIT_ACTIONS.DEACTIVATE_MENU_ITEM;

    await this.auditLogService.record({
      action,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU_ITEM,
      recordId: updated.id,
      applicationId: updated.applicationId,
      oldValues,
      newValues: {
        id: updated.id,
        active: updated.active,
      },
    });

    return updated;
  }
}
