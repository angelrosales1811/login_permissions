import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AUDIT_ACTIONS } from '../../common/constants/audit-actions.constant';
import { AUDIT_ENTITIES } from '../../common/constants/audit-entities.constant';
import { AUDIT_MODULES } from '../../common/constants/audit-modules.constant';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { AuditLogEvent } from '../../common/interfaces/audit-log-event.interface';
import { RoleMenu } from '../roles/entities/role-menu.entity';
import { MenuMenuItemResponseDto } from './dto/menu-menu-item-response.dto';
import { CreateMenuMenuItemDto } from './dto/create-menu-menu-item.dto';
import { ReplaceMenuMenuItemsDto } from './dto/replace-menu-menu-items.dto';
import { UpdateMenuMenuItemDto } from './dto/update-menu-menu-item.dto';
import { MenuMenuItem } from './entities/menu-menu-item.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { Menu } from './entities/menu.entity';

@Injectable()
export class MenuMenuItemsService {
  constructor(
    @InjectRepository(MenuMenuItem)
    private readonly menuMenuItemRepository: Repository<MenuMenuItem>,
    @InjectRepository(Menu)
    private readonly menuRepository: Repository<Menu>,
    @InjectRepository(MenuItemEntity)
    private readonly menuItemRepository: Repository<MenuItemEntity>,
    @InjectRepository(RoleMenu)
    private readonly roleMenuRepository: Repository<RoleMenu>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditContextService: AuditContextService,
    private readonly auditEntityService: AuditEntityService,
    private readonly auditLogService: AuditLogService
  ) {}

  async create(menuId: string, dto: CreateMenuMenuItemDto): Promise<MenuMenuItemResponseDto> {
    const { menu, item } = await this.validateMenuAndItem(menuId, dto.menu_item_id);
    const existing = await this.menuMenuItemRepository.findOne({
      where: { menuId, menuItemId: item.id },
    });

    if (existing?.active) {
      throw new ConflictException('El elemento ya está asociado activamente al menú');
    }

    const displayOrder = dto.display_order ?? (await this.getNextDisplayOrder(menuId));
    await this.assertDisplayOrderAvailable(menuId, displayOrder, existing?.id);
    const context = this.requireAuditContext();
    const oldValues = existing ? { ...existing } : undefined;
    const relation =
      existing ??
      this.menuMenuItemRepository.create({
        menuId,
        menuItemId: item.id,
        applicationId: menu.applicationId,
        description: `${menu.internalName}/${item.internalName}`,
        displayOrder,
        active: true,
      });

    if (existing) {
      relation.applicationId = menu.applicationId;
      relation.displayOrder = displayOrder;
      relation.description ??= `${menu.internalName}/${item.internalName}`;
      relation.active = true;
      this.auditEntityService.applyUpdateAudit(relation, context);
    } else {
      this.auditEntityService.applyCreationAudit(relation, context);
    }

    const saved = await this.menuMenuItemRepository.save(relation);
    await this.recordChange(
      existing ? AUDIT_ACTIONS.REACTIVATE_MENU_MENU_ITEM : AUDIT_ACTIONS.CREATE_MENU_MENU_ITEM,
      saved,
      oldValues,
      this.toResponse(saved)
    );
    return this.toResponse(saved);
  }

  async findOne(menuId: string, menuItemId: string): Promise<MenuMenuItemResponseDto> {
    const relation = await this.menuMenuItemRepository.findOne({
      where: { menuId, menuItemId },
    });
    if (!relation) {
      throw new NotFoundException('La asociación menú-elemento no existe');
    }
    return this.toResponse(relation);
  }

  async update(
    menuId: string,
    menuItemId: string,
    dto: UpdateMenuMenuItemDto
  ): Promise<MenuMenuItemResponseDto> {
    const relation = await this.getRelationOrThrow(menuId, menuItemId);
    const oldValues = { ...relation };

    if (dto.display_order !== undefined && relation.active) {
      await this.assertDisplayOrderAvailable(menuId, dto.display_order, relation.id);
    }
    if (dto.display_order !== undefined) {
      relation.displayOrder = dto.display_order;
    }
    if (dto.description !== undefined) {
      relation.description = dto.description;
    }

    this.auditEntityService.applyUpdateAudit(relation, this.requireAuditContext());
    const saved = await this.menuMenuItemRepository.save(relation);
    await this.recordChange(
      AUDIT_ACTIONS.UPDATE_MENU_MENU_ITEM,
      saved,
      oldValues,
      this.toResponse(saved)
    );
    return this.toResponse(saved);
  }

  async updateStatus(
    menuId: string,
    menuItemId: string,
    active: boolean
  ): Promise<MenuMenuItemResponseDto> {
    const relation = await this.getRelationOrThrow(menuId, menuItemId);
    if (relation.active === active) {
      return this.toResponse(relation);
    }

    if (active) {
      await this.assertDisplayOrderAvailable(menuId, relation.displayOrder, relation.id);
    } else {
      await this.assertMenuRemainsVisible(menuId, menuItemId);
    }

    const oldValues = { ...relation };
    relation.active = active;
    this.auditEntityService.applyUpdateAudit(relation, this.requireAuditContext());
    const saved = await this.menuMenuItemRepository.save(relation);
    await this.recordChange(
      active ? AUDIT_ACTIONS.REACTIVATE_MENU_MENU_ITEM : AUDIT_ACTIONS.DEACTIVATE_MENU_MENU_ITEM,
      saved,
      oldValues,
      this.toResponse(saved)
    );
    return this.toResponse(saved);
  }

  async findMenusByMenuItem(menuItemId: string): Promise<MenuMenuItemResponseDto[]> {
    const item = await this.menuItemRepository.findOne({ where: { id: menuItemId } });
    if (!item) {
      throw new NotFoundException(`Menu Item ${menuItemId} no encontrado`);
    }
    const relations = await this.menuMenuItemRepository.find({
      where: { menuItemId, active: true },
      order: { menuId: 'ASC', displayOrder: 'ASC' },
    });
    return relations.map((relation) => this.toResponse(relation));
  }

  async replace(menuId: string, dto: ReplaceMenuMenuItemsDto): Promise<MenuMenuItemResponseDto[]> {
    const menu = await this.menuRepository.findOne({ where: { id: menuId } });
    if (!menu) {
      throw new NotFoundException(`Menú ${menuId} no encontrado`);
    }

    const itemIds = dto.items.map((entry) => entry.menu_item_id);
    if (new Set(itemIds).size !== itemIds.length) {
      throw new ConflictException('La lista contiene menu_item_id duplicados');
    }
    if (new Set(dto.items.map((entry) => entry.display_order)).size !== dto.items.length) {
      throw new ConflictException('La lista contiene display_order duplicados dentro del menú');
    }
    const items = itemIds.length
      ? await this.menuItemRepository.find({ where: { id: In(itemIds) } })
      : [];
    const itemById = new Map(items.map((item) => [item.id, item]));
    for (const itemId of itemIds) {
      const item = itemById.get(itemId);
      if (!item) {
        throw new NotFoundException(`Menu Item ${itemId} no encontrado`);
      }
      this.assertApplicationMatch(menu, item);
    }

    if (await this.hasActiveRoleMenu(menuId)) {
      const visibleItemIds = items.filter((item) => item.active).map((item) => item.id);
      if (!visibleItemIds.length) {
        throw new ConflictException(
          'No se puede dejar un menú asignado a roles sin al menos un elemento activo y visible'
        );
      }
    }

    const context = this.requireAuditContext();
    let previousRelations: MenuMenuItem[] = [];
    let unchanged = false;
    const savedRelations = await this.dataSource.transaction(async (manager) => {
      const txMenu = await manager.getRepository(Menu).findOne({
        where: { id: menuId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!txMenu) {
        throw new NotFoundException(`Menú ${menuId} no encontrado`);
      }
      const repository = manager.getRepository(MenuMenuItem);
      const relations = await repository.find({ where: { menuId } });
      previousRelations = relations.map((relation) => ({ ...relation }));
      const activeRelations = relations.filter((relation) => relation.active);
      const currentByItemId = new Map(
        activeRelations.map((relation) => [relation.menuItemId, relation])
      );
      const sameSet =
        activeRelations.length === dto.items.length &&
        dto.items.every(
          (entry) => currentByItemId.get(entry.menu_item_id)?.displayOrder === entry.display_order
        );
      if (sameSet) {
        unchanged = true;
        return dto.items
          .map((entry) => currentByItemId.get(entry.menu_item_id))
          .filter((relation): relation is MenuMenuItem => relation !== undefined);
      }

      for (const relation of activeRelations) {
        relation.active = false;
        this.auditEntityService.applyUpdateAudit(relation, context);
        await repository.save(relation);
      }

      const relationByItemId = new Map(
        relations.map((relation) => [relation.menuItemId, relation])
      );
      const result: MenuMenuItem[] = [];
      for (const entry of dto.items) {
        const item = itemById.get(entry.menu_item_id);
        if (!item) {
          throw new NotFoundException(`Menu Item ${entry.menu_item_id} no encontrado`);
        }
        let relation = relationByItemId.get(item.id);
        if (relation) {
          relation.applicationId = txMenu.applicationId;
          relation.displayOrder = entry.display_order;
          relation.description ??= `${txMenu.internalName}/${item.internalName}`;
          relation.active = true;
          this.auditEntityService.applyUpdateAudit(relation, context);
        } else {
          relation = repository.create({
            menuId,
            menuItemId: item.id,
            applicationId: txMenu.applicationId,
            description: `${txMenu.internalName}/${item.internalName}`,
            displayOrder: entry.display_order,
            active: true,
          });
          this.auditEntityService.applyCreationAudit(relation, context);
        }
        result.push(await repository.save(relation));
      }
      return result;
    });

    const changed = savedRelations.some((relation) => {
      const previous = previousRelations.find((candidate) => candidate.id === relation.id);
      return !previous || !previous.active || previous.displayOrder !== relation.displayOrder;
    });
    if (!unchanged && (changed || previousRelations.some((relation) => relation.active))) {
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.BULK_REPLACE_MENU_MENU_ITEMS,
        moduleName: AUDIT_MODULES.NAVIGATION,
        entityName: AUDIT_ENTITIES.MENU_MENU_ITEM,
        recordId: menuId,
        applicationId: menu.applicationId,
        oldValues: previousRelations
          .filter((relation) => relation.active)
          .map((relation) => ({
            menuItemId: relation.menuItemId,
            displayOrder: relation.displayOrder,
          })),
        newValues: savedRelations.map((relation) => ({
          menuItemId: relation.menuItemId,
          displayOrder: relation.displayOrder,
        })),
      });
    }
    return savedRelations
      .sort((left, right) => left.displayOrder - right.displayOrder)
      .map((relation) => this.toResponse(relation));
  }

  async assertMenuRemainsVisible(menuId: string, excludedMenuItemId: string): Promise<void> {
    if (!(await this.hasActiveRoleMenu(menuId))) {
      return;
    }
    const relations = await this.menuMenuItemRepository.find({
      where: { menuId, active: true },
    });
    const remainingIds = relations
      .filter((relation) => relation.menuItemId !== excludedMenuItemId)
      .map((relation) => relation.menuItemId);
    if (!remainingIds.length) {
      throw new ConflictException(
        'No se puede quitar el último elemento visible de un menú asignado a roles'
      );
    }
    const activeItems = await this.menuItemRepository.find({
      where: { id: In(remainingIds), active: true },
    });
    if (!activeItems.length) {
      throw new ConflictException(
        'No se puede quitar el último elemento visible de un menú asignado a roles'
      );
    }
  }

  private async validateMenuAndItem(
    menuId: string,
    menuItemId: string
  ): Promise<{ menu: Menu; item: MenuItemEntity }> {
    const [menu, item] = await Promise.all([
      this.menuRepository.findOne({ where: { id: menuId } }),
      this.menuItemRepository.findOne({ where: { id: menuItemId } }),
    ]);
    if (!menu) {
      throw new NotFoundException(`Menú ${menuId} no encontrado`);
    }
    if (!item) {
      throw new NotFoundException(`Menu Item ${menuItemId} no encontrado`);
    }
    this.assertApplicationMatch(menu, item);
    return { menu, item };
  }

  private assertApplicationMatch(menu: Menu, item: MenuItemEntity): void {
    if (menu.applicationId !== item.applicationId) {
      throw new ConflictException('El menú y el Menu Item deben pertenecer a la misma aplicación');
    }
  }

  private async getRelationOrThrow(menuId: string, menuItemId: string): Promise<MenuMenuItem> {
    const relation = await this.menuMenuItemRepository.findOne({
      where: { menuId, menuItemId },
    });
    if (!relation) {
      throw new NotFoundException('La asociación menú-elemento no existe');
    }
    return relation;
  }

  private async assertDisplayOrderAvailable(
    menuId: string,
    displayOrder: number,
    excludedId?: string
  ): Promise<void> {
    const existing = await this.menuMenuItemRepository.findOne({
      where: { menuId, displayOrder, active: true },
    });
    if (existing && existing.id !== excludedId) {
      throw new ConflictException(
        `Ya existe una asociación activa con display_order ${displayOrder} en el menú`
      );
    }
  }

  private async getNextDisplayOrder(menuId: string): Promise<number> {
    const lastActiveRelation = await this.menuMenuItemRepository.findOne({
      where: { menuId, active: true },
      order: { displayOrder: 'DESC' },
    });
    return (lastActiveRelation?.displayOrder ?? -1) + 1;
  }

  private async hasActiveRoleMenu(menuId: string): Promise<boolean> {
    return Boolean(
      await this.roleMenuRepository.findOne({
        where: { menu_id: menuId, active: true },
      })
    );
  }

  private requireAuditContext() {
    const context = this.auditContextService.getContext();
    if (!context.userId) {
      throw new UnauthorizedException('Audit context not initialized');
    }
    return context;
  }

  private async recordChange(
    action: AuditLogEvent['action'],
    relation: MenuMenuItem,
    oldValues: Record<string, unknown> | Record<string, unknown>[] | undefined,
    newValues: MenuMenuItemResponseDto
  ): Promise<void> {
    await this.auditLogService.record({
      action,
      moduleName: AUDIT_MODULES.NAVIGATION,
      entityName: AUDIT_ENTITIES.MENU_MENU_ITEM,
      recordId: relation.id,
      applicationId: relation.applicationId,
      oldValues,
      newValues: { ...newValues },
    });
  }

  private toResponse(relation: MenuMenuItem): MenuMenuItemResponseDto {
    return {
      id: relation.id,
      menuId: relation.menuId,
      menuItemId: relation.menuItemId,
      applicationId: relation.applicationId,
      description: relation.description ?? null,
      displayOrder: relation.displayOrder,
      active: relation.active,
      created_by: relation.created_by ?? null,
      created_at: relation.created_at,
      updated_by: relation.updated_by ?? null,
      updated_at: relation.updated_at,
      ip_creation: relation.ip_creation ?? null,
      ip_update: relation.ip_update ?? null,
    };
  }
}
