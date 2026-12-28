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

import { FindOperator, FindOptionsWhere, ILike, In, Repository } from 'typeorm';

import { Module } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { MenuMenuItem } from './entities/menu-menu-item.entity';
import { RoleMenu } from '../roles/entities/role-menu.entity';
import { Role } from '../roles/entities/role.entity';

import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CreateMenuItemDto } from './dto/create-menu-item.dto';
import { MenuResponseDto } from './dto/menu-response.dto';
import { ReorderMenuItemDto } from './dto/reorder-menu-item.dto';
import { UpdateMenuItemDto } from './dto/update-menu-item.dto';
import { MenuMenuItemResponseDto } from './dto/menu-menu-item-response.dto';
import { MenuItemFilterDto } from './dto/menu-item-filter.dto';
import { MenuItemByMenuResponseDto } from './dto/menu-item-by-menu-response.dto';

import { AuditLog } from '../audit/entities/audit-log.entity';
import { UserRole } from '../roles/entities/user-role.entity';

import { NavigationHistoryQueryDto } from './dto/navigation-history-query.dto';
import { NavigationExportQueryDto } from './dto/navigation-export-query.dto';
import { MenuMenuItemsService } from './menu-menu-items.service';
import { toHomologatedNamedEntity } from '../../common/mappers/homologated-name.mapper';
import { pickProperties } from '../../common/utils/pick-properties.util';
import { requireFound } from '../../common/utils/entity-lookup.util';
import { applyUserDateFilters } from '../../common/utils/user-date-filter.util';
import { addUserEmails } from '../../common/utils/user-email.util';
import { Application } from '../applications/entities/application.entity';
import { UserSession } from '../auth/entities/user-session.entity';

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

    @InjectRepository(MenuMenuItem)
    private readonly menuMenuItemRepository: Repository<MenuMenuItem>,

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

    @InjectRepository(Application)
    private readonly applicationRepository: Repository<Application>,

    @InjectRepository(UserSession)
    private readonly sessionRepository: Repository<UserSession>,

    private readonly auditContextService: AuditContextService,
    private readonly auditEntityService: AuditEntityService,
    private readonly auditLogService: AuditLogService,
    private readonly menuMenuItemsService: MenuMenuItemsService
  ) {}

  private async buildMenusFromRoleIds(
    roleIds: string[],
    applicationId?: string
  ): Promise<MenuResponseDto[]> {
    if (!roleIds.length) {
      return [];
    }

    const activeRoles = await this.roleRepository.find({
      where: { id: In(roleIds), active: true, ...(applicationId ? { applicationId } : {}) },
    });
    const activeRoleIds = activeRoles.map((role) => role.id);
    if (!activeRoleIds.length) {
      return [];
    }

    const roleMenus = await this.roleMenuRepository.find({
      where: {
        role_id: In(activeRoleIds),
        active: true,
        ...(applicationId ? { application_id: applicationId } : {}),
      },
    });
    if (!roleMenus.length) {
      return [];
    }

    const menus = await this.menuRepository.find({
      where: {
        id: In([...new Set(roleMenus.map((relation) => relation.menu_id))]),
        active: true,
        ...(applicationId ? { applicationId } : {}),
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

    const menuItemLinks = await this.menuMenuItemRepository.find({
      where: {
        menuId: In([...activeMenuIds]),
        active: true,
        ...(applicationId ? { applicationId } : {}),
      },
      order: { menuId: 'ASC', displayOrder: 'ASC' },
    });
    const menuItemIds = [...new Set(menuItemLinks.map((relation) => relation.menuItemId))];
    if (!menuItemIds.length) {
      return [];
    }
    const menuItems = await this.menuItemRepository.find({
      where: { id: In(menuItemIds), active: true, ...(applicationId ? { applicationId } : {}) },
    });
    const menuItemById = new Map(menuItems.map((item) => [item.id, item]));
    const seenMenuItems = new Set<string>();

    return menus
      .filter((menu) => activeMenuIds.has(menu.id))
      .map((menu) => ({
        id: menu.id,
        applicationId: menu.applicationId,
        name: menu.externalName,
        icon: menu.icon,
        items: menuItemLinks
          .filter(
            (relation) =>
              relation.menuId === menu.id && relation.applicationId === menu.applicationId
          )
          .filter((relation) => {
            const key = `${relation.menuId}:${relation.menuItemId}`;
            if (seenMenuItems.has(key)) {
              return false;
            }
            seenMenuItems.add(key);
            return true;
          })
          .map((relation) => {
            const item = menuItemById.get(relation.menuItemId);
            if (!item || item.applicationId !== relation.applicationId) {
              return undefined;
            }
            return {
              id: item.id,
              name: item.externalName,
              route: item.route ?? undefined,
              icon: item.icon ?? undefined,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== undefined),
      }))
      .filter((menu) => menu.items.length > 0);
  }

  async getMenusByUser(userId: string): Promise<MenuResponseDto[]> {
    const snapshot = await this.getMenuSnapshotByUser(userId);
    return snapshot.menus;
  }

  async getMenusBySession(
    userId: string,
    sessionId: string
  ): Promise<Omit<MenuResponseDto, 'applicationId'>[]> {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId, user_id: userId, active: true },
    });
    if (!session?.application_id) {
      throw new UnauthorizedException('Sesión sin aplicación válida');
    }

    const application = await this.applicationRepository.findOne({
      where: { id: session.application_id, active: true },
    });
    if (!application) {
      throw new UnauthorizedException('Aplicación de sesión no disponible');
    }

    const userRoles = await this.userRoleRepository.find({
      where: { user_id: userId, active: true },
    });
    const menus = await this.buildMenusFromRoleIds(
      userRoles.map((relation) => relation.role_id),
      session.application_id
    );
    return menus.map(({ id, name, icon, items }) => ({ id, name, icon, items }));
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
        internal_name: module.internal_name,
        nombre: module.external_name,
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

    applyUserDateFilters(qb, 'audit.created_at', 'audit.user_id', query);
    const [items, total] = await qb.getManyAndCount();
    const itemsWithEmail = await addUserEmails(
      items,
      this.auditRepository.manager,
      (item) => item.userId
    );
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
      items: itemsWithEmail,
    };
  }

  async exportNavigation(query: NavigationExportQueryDto) {
    const format = query.format ?? 'json';
    const menusQuery = this.menuRepository
      .createQueryBuilder('menu')
      .orderBy('menu.displayOrder', 'ASC');
    const itemsQuery = this.menuItemRepository.createQueryBuilder('item');
    const associationsQuery = this.menuMenuItemRepository
      .createQueryBuilder('association')
      .orderBy('association.menuId', 'ASC')
      .addOrderBy('association.displayOrder', 'ASC');
    const roleMenusQuery = this.roleMenuRepository.createQueryBuilder('roleMenu');

    applyUserDateFilters(menusQuery, 'menu.created_at', 'menu.created_by', query);
    applyUserDateFilters(itemsQuery, 'item.created_at', 'item.created_by', query);
    applyUserDateFilters(
      associationsQuery,
      'association.created_at',
      'association.created_by',
      query
    );
    applyUserDateFilters(roleMenusQuery, 'roleMenu.created_at', 'roleMenu.created_by', query);

    const menus = await menusQuery.getMany();
    const items = await itemsQuery.getMany();
    const menuItemAssociations = await associationsQuery.getMany();
    const roleMenus = await roleMenusQuery.getMany();

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.EXPORT_NAVIGATION,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU,
      recordId: undefined,
      newValues: {
        format,
        menus: menus.length,
        menuItems: items.length,
        menuItemAssociations: menuItemAssociations.length,
        roleMenus: roleMenus.length,
      },
    });
    if (format === 'json') {
      return {
        menus: menus.map((menu) => toHomologatedNamedEntity(menu)),
        menuItems: items.map((item) => toHomologatedNamedEntity(item)),
        menuItemAssociations,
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
      menuItemAssociations,
    };
  }

  async hasAvailableMenus(userId: string): Promise<boolean> {
    const menus = await this.getMenusByUser(userId);

    return menus.length > 0;
  }

  async createMenu(dto: CreateMenuDto) {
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

    return toHomologatedNamedEntity(saved);
  }

  async findMenus(query?: CatalogFilterDto) {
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

    const menus = await this.menuRepository.find({
      where,
      order: {
        displayOrder: 'ASC',
      },
    });
    return menus.map((menu) => toHomologatedNamedEntity(menu));
  }

  private async getMenuEntityById(id: string): Promise<Menu> {
    const menu = await this.menuRepository.findOne({
      where: { id },
    });

    if (!menu) {
      throw new NotFoundException('Menú no encontrado');
    }

    return menu;
  }

  async findMenuById(id: string) {
    return toHomologatedNamedEntity(await this.getMenuEntityById(id));
  }

  private async getMenuItemEntityById(id: string): Promise<MenuItemEntity> {
    const item = await this.menuItemRepository.findOne({
      where: { id },
    });

    if (!item) {
      throw new NotFoundException('Menu Item no encontrado');
    }

    return item;
  }

  async findMenuItemById(id: string) {
    return toHomologatedNamedEntity(await this.getMenuItemEntityById(id));
  }

  async findAllMenuItems(query?: MenuItemFilterDto) {
    const where: FindOptionsWhere<MenuItemEntity> = {
      ...(query?.applicationId ? { applicationId: query.applicationId } : {}),
      ...(!query?.includeInactive ? { active: query?.active ?? true } : {}),
    };
    const conditions: FindOptionsWhere<MenuItemEntity>[] = query?.search
      ? [
          { ...where, internalName: this.toMenuItemSearchPattern(query.search) },
          { ...where, externalName: this.toMenuItemSearchPattern(query.search) },
        ]
      : [where];

    const items = await this.menuItemRepository.find({
      where: conditions,
      order: {
        internalName: 'ASC',
      },
    });
    return items.map((item) => toHomologatedNamedEntity(item));
  }

  private toMenuItemSearchPattern(search: string): FindOperator<string> {
    const escaped = search.replace(/[\\%_]/g, '\\$&');
    return ILike(`%${escaped}%`);
  }

  async updateMenu(id: string, dto: UpdateMenuDto) {
    const menu = await this.getMenuEntityById(id);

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

    return toHomologatedNamedEntity(updated);
  }

  async updateMenuStatus(id: string, active: boolean) {
    const menu = await this.getMenuEntityById(id);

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

    return toHomologatedNamedEntity(updated);
  }

  async createMenuItem(dto: CreateMenuItemDto) {
    const module = await this.moduleRepository.findOne({
      where: {
        id: dto.module_id,
        active: true,
      },
    });

    if (!module) {
      throw new NotFoundException('Módulo no encontrado');
    }

    if (module.application_id !== dto.application_id) {
      throw new ConflictException(
        'El módulo y el Menu Item deben pertenecer a la misma aplicación'
      );
    }

    const duplicate = await this.menuItemRepository.findOne({
      where: { internalName: dto.internal_name },
    });
    if (duplicate) {
      throw new ConflictException(`Ya existe un Menu Item con internal_name ${dto.internal_name}`);
    }

    const context = this.auditContextService.getContext();
    if (!context.userId) {
      throw new UnauthorizedException('Audit context not initialized');
    }

    const menuItem = this.menuItemRepository.create({
      moduleId: dto.module_id,
      internalName: dto.internal_name,
      externalName: dto.external_name,
      route: dto.route,
      icon: dto.icon,
      applicationId: dto.application_id,
      active: true,
    });
    this.auditEntityService.applyCreationAudit(menuItem, context);
    const saved = await this.menuItemRepository.save(menuItem);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.CREATE_MENU_ITEM,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU_ITEM,
      recordId: saved.id,
      applicationId: saved.applicationId,
      newValues: { ...saved },
    });

    return toHomologatedNamedEntity(saved);
  }

  async findMenuItems(
    menuId: string,
    query?: MenuItemFilterDto
  ): Promise<MenuItemByMenuResponseDto[]> {
    const menu = await this.getMenuEntityById(menuId);
    if (query?.applicationId && query.applicationId !== menu.applicationId) {
      return [];
    }

    const relations = await this.menuMenuItemRepository.find({
      where: {
        menuId,
        ...(!query?.includeInactive ? { active: query?.active ?? true } : {}),
      },
      order: { displayOrder: 'ASC' },
    });

    if (!relations.length) {
      return [];
    }

    const where: FindOptionsWhere<MenuItemEntity> = {
      id: In([...new Set(relations.map((relation) => relation.menuItemId))]),
    };
    const conditions: FindOptionsWhere<MenuItemEntity>[] = query?.search
      ? [
          { ...where, internalName: this.toMenuItemSearchPattern(query.search) },
          { ...where, externalName: this.toMenuItemSearchPattern(query.search) },
        ]
      : [where];
    const items = await this.menuItemRepository.find({ where: conditions });
    const itemById = new Map(items.map((item) => [item.id, item]));
    const application = requireFound(
      await this.applicationRepository.findOne({ where: { id: menu.applicationId } }),
      menu.applicationId,
      'Application'
    );
    const menuItems: MenuItemByMenuResponseDto[] = [];
    for (const relation of relations) {
      if (relation.applicationId !== menu.applicationId) {
        continue;
      }

      const item = itemById.get(relation.menuItemId);
      if (item && item.applicationId === relation.applicationId) {
        menuItems.push({
          id: relation.id,
          menu_id: relation.menuId,
          menu_item_id: relation.menuItemId,
          applicationId: relation.applicationId,
          menu_name: menu.externalName,
          menu_item_name: item.externalName,
          application_name: application.name,
          display_order: relation.displayOrder,
          description: relation.description ?? null,
          active: relation.active,
          ...pickProperties(relation, [
            'created_by',
            'created_at',
            'ip_creation',
            'updated_by',
            'updated_at',
            'ip_update',
          ]),
        });
      }
    }

    return menuItems;
  }

  async updateMenuItem(id: string, dto: UpdateMenuItemDto) {
    const menuItem = await this.getMenuItemEntityById(id);
    const oldValues = { ...menuItem };
    const targetApplicationId = dto.application_id ?? menuItem.applicationId;
    const targetModuleId = dto.module_id ?? menuItem.moduleId;

    if (dto.module_id !== undefined || dto.application_id !== undefined) {
      if (!targetModuleId) {
        throw new ConflictException('El Menu Item debe pertenecer a un módulo válido');
      }

      const module = await this.moduleRepository.findOne({
        where: { id: targetModuleId, active: true },
      });
      if (!module) {
        throw new NotFoundException('Módulo no encontrado');
      }
      if (module.application_id !== targetApplicationId) {
        throw new ConflictException(
          'El módulo y el Menu Item deben pertenecer a la misma aplicación'
        );
      }
    }

    if (dto.internal_name !== undefined && dto.internal_name !== menuItem.internalName) {
      const duplicate = await this.menuItemRepository.findOne({
        where: { internalName: dto.internal_name },
      });
      if (duplicate && duplicate.id !== menuItem.id) {
        throw new ConflictException(
          `Ya existe un Menu Item con internal_name ${dto.internal_name}`
        );
      }
    }

    if (targetApplicationId !== menuItem.applicationId) {
      const associations = await this.menuMenuItemRepository.find({
        where: { menuItemId: menuItem.id },
      });
      if (associations.some((association) => association.applicationId !== targetApplicationId)) {
        throw new ConflictException(
          'No se puede cambiar la aplicación de un Menu Item asociado a menús de otra aplicación'
        );
      }
    }

    menuItem.internalName = dto.internal_name ?? menuItem.internalName;
    menuItem.externalName = dto.external_name ?? menuItem.externalName;
    menuItem.route = dto.route ?? menuItem.route;
    menuItem.icon = dto.icon ?? menuItem.icon;
    menuItem.moduleId = targetModuleId;
    menuItem.applicationId = targetApplicationId;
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

    return toHomologatedNamedEntity(updated);
  }

  async reorderMenuItem(
    menuId: string,
    menuItemId: string,
    dto: ReorderMenuItemDto
  ): Promise<MenuMenuItemResponseDto> {
    return this.menuMenuItemsService.update(menuId, menuItemId, {
      display_order: dto.display_order,
    });
  }

  async updateMenuItemStatus(id: string, active: boolean) {
    const menuItem = await this.getMenuItemEntityById(id);

    const previousActive = menuItem.active;

    const oldValues = {
      ...menuItem,
    };

    if (!active && previousActive) {
      const associations = await this.menuMenuItemRepository.find({
        where: { menuItemId: id, active: true },
      });
      for (const association of associations) {
        await this.menuMenuItemsService.assertMenuRemainsVisible(association.menuId, id);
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

    return toHomologatedNamedEntity(updated);
  }
}
