import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { FindOperator, FindOptionsWhere, ILike, In, QueryFailedError, Repository } from 'typeorm';

import { PermissionCacheService } from '../permissions/permission-cache.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RoleFilterDto } from './dto/role-filter.dto';

import { Application } from '../applications/entities/application.entity';
import { ModuleResource } from '../modules/entities/module-resource.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';
import { RoleMenu } from './entities/role-menu.entity';
import { Menu } from '../navigation/entities/menu.entity';

import { PermissionMatrixResponseDto } from './dto/permission-matrix-response.dto';

import { Permission } from '../permissions/entities/permission.entity';
import { Resource } from '../resources/entities/resource.entity';

import { UpdateRoleModulesDto } from './dto/update-role-modules.dto';

import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { RolePermissionItemDto, UpdateRolePermissionsDto } from './dto/update-role-permissions.dto';

import { AuditLogService } from '../../common/services/audit-log.service';

import { AUDIT_ACTIONS } from '../../common/constants/audit-actions.constant';

import { AUDIT_ENTITIES } from '../../common/constants/audit-entities.constant';
import { AssignRoleModuleDto } from './dto/assign-role-module.dto';
import { AssignRolePermissionDto } from './dto/assign-role-permission.dto';
import { AssignRoleMenuDto } from './dto/assign-role-menu.dto';
import { UpdateRoleMenusDto } from './dto/update-role-menus.dto';
import {
  calculateRelationshipDiff,
  createRelationshipImpactResponse,
} from '../../common/utils/relationship-diff.util';
import { RelationshipImpactResponseDto } from '../../common/dto/relationship-impact.dto';
import { getRequiredById, indexById, uniqueValues } from '../../common/utils/entity-lookup.util';

type RoleModuleWithNames = RoleModule & {
  role_name: string;
  module_name: string;
  application_name: string;
};

type RolePermissionWithNames = RolePermission & {
  permission_code: string;
  resource_name: string;
  role_name: string;
  application_name: string;
};

type RoleMenuWithNames = RoleMenu & {
  role_name: string;
  menu_name: string;
  application_name: string;
};

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Application)
    private readonly applicationRepository: Repository<Application>,

    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,

    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(RoleMenu)
    private readonly roleMenuRepository: Repository<RoleMenu>,

    @InjectRepository(Menu)
    private readonly menuRepository: Repository<Menu>,

    @InjectDataSource()
    private readonly dataSource: DataSource,

    // @InjectRepository(PermissionCache)
    // private readonly permissionCacheRepository: Repository<PermissionCache>,

    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,

    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,

    @InjectRepository(Resource)
    private readonly resourceRepository: Repository<Resource>,

    @InjectRepository(ModuleEntity)
    private readonly moduleRepository: Repository<ModuleEntity>,

    @InjectRepository(RoleModule)
    private readonly roleModuleRepository: Repository<RoleModule>,

    private readonly permissionCacheService: PermissionCacheService,

    @InjectRepository(ModuleResource)
    private readonly moduleResourceRepository: Repository<ModuleResource>,

    private readonly auditContextService: AuditContextService,

    private readonly auditEntityService: AuditEntityService,

    private readonly auditLogService: AuditLogService
  ) {}

  async getUserRolesByUserId(userId: string): Promise<string[]> {
    const userProfile = await this.userRoleRepository.findOne({
      where: {
        user_id: userId,
        active: true,
      },
    });

    if (!userProfile) {
      return [];
    }

    return this.getUserRoles(userProfile.id);
  }

  async getUserRoles(userId: string): Promise<string[]> {
    const userRoles = await this.userRoleRepository.find({
      where: {
        user_id: userId,
        active: true,
      },
    });

    if (!userRoles.length) {
      return [];
    }

    const roleIds = userRoles.map((item) => item.role_id);

    const roles = await this.roleRepository.find({
      where: {
        active: true,
      },
    });

    return roles
      .filter((role) => roleIds.includes(role.id))
      .map((role) => role.internal_name.toUpperCase());
  }

  private async validateRoleNames(
    applicationId: string,
    internalName: string,
    externalName: string,
    roleId?: string
  ): Promise<void> {
    const query = this.roleRepository
      .createQueryBuilder('role')
      .where('role.application_id = :applicationId', { applicationId })
      .andWhere(
        '(UPPER(role.internal_name) = UPPER(:internalName) OR UPPER(role.external_name) = UPPER(:externalName))',
        { internalName, externalName }
      );

    if (roleId) {
      query.andWhere('role.id != :roleId', { roleId });
    }

    if (await query.getOne()) {
      throw new ConflictException('Ya existe un rol con ese nombre en la aplicación');
    }
  }

  private async saveRole(role: Role): Promise<Role> {
    try {
      return await this.roleRepository.save(role);
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const databaseError = error.driverError as
          { code?: string; constraint?: string } | undefined;
        if (
          databaseError &&
          databaseError.code === '23505' &&
          ['uq_roles_internal_application', 'uq_roles_external_application'].includes(
            databaseError.constraint ?? ''
          )
        ) {
          throw new ConflictException('Ya existe un rol con ese nombre en la aplicación');
        }
      }
      throw error;
    }
  }

  async create(dto: CreateRoleDto): Promise<Role> {
    if (!dto.applicationId) {
      throw new BadRequestException('applicationId es obligatorio');
    }
    const application = await this.applicationRepository.findOne({
      where: { id: dto.applicationId, active: true },
    });
    if (!application) {
      throw new NotFoundException(`Application ${dto.applicationId} not found or inactive`);
    }
    await this.validateRoleNames(dto.applicationId, dto.internal_name, dto.external_name);

    const role = this.roleRepository.create({
      applicationId: dto.applicationId,
      internal_name: dto.internal_name,
      external_name: dto.external_name,
      description: dto.description,
      active: true,
    });

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyCreationAudit(role, context);

    const saved = await this.saveRole(role);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.CREATE,

      moduleName: 'IAM',

      entityName: AUDIT_ENTITIES.ROLE,
      recordId: saved.id,
      applicationId: saved.applicationId,
      newValues: {
        id: saved.id,
        applicationId: saved.applicationId,
        internal_name: saved.internal_name,
        external_name: saved.external_name,
        description: saved.description,
        active: saved.active,
      },
    });

    return saved;
  }

  async findAll(query?: RoleFilterDto): Promise<Role[]> {
    const where: FindOptionsWhere<Role> = {
      ...(query?.applicationId ? { applicationId: query.applicationId } : {}),
      ...(!query?.includeInactive
        ? { active: query?.active !== undefined ? query.active : true }
        : {}),
    };
    const conditions: FindOptionsWhere<Role>[] = query?.search
      ? [
          { ...where, internal_name: this.toSearchPattern(query.search) },
          { ...where, external_name: this.toSearchPattern(query.search) },
        ]
      : [where];
    return this.roleRepository.find({
      where: conditions,
      order: {
        internal_name: 'ASC',
      },
    });
  }

  private toSearchPattern(search: string): FindOperator<string> {
    const escaped = search.replace(/[\\%_]/g, '\\$&');
    return ILike(`%${escaped}%`);
  }

  async findOne(id: string): Promise<Role> {
    const role = await this.roleRepository.findOne({
      where: { id },
    });

    if (!role) {
      throw new NotFoundException(`Role ${id} not found`);
    }

    return role;
  }

  private async findActiveRoleOrThrow(id: string): Promise<Role> {
    const role = await this.findOne(id);
    if (!role.active) {
      throw new NotFoundException(`Role ${id} not found or inactive`);
    }
    return role;
  }

  private assertApplicationMatch(role: Role, applicationId: string, relatedEntity: string): void {
    if (role.applicationId !== applicationId) {
      throw new BadRequestException(
        `El rol y ${relatedEntity} deben pertenecer a la misma aplicación`
      );
    }
  }

  async update(id: string, dto: UpdateRoleDto): Promise<Role> {
    const role = await this.findOne(id);
    if (dto.applicationId !== undefined && dto.applicationId !== role.applicationId) {
      throw new BadRequestException('No se puede cambiar la aplicación propietaria de un rol');
    }
    const internalName = dto.internal_name ?? role.internal_name;
    const externalName = dto.external_name ?? role.external_name;
    await this.validateRoleNames(role.applicationId, internalName, externalName, role.id);

    const oldValues = {
      applicationId: role.applicationId,
      internal_name: role.internal_name,
      external_name: role.external_name,
      description: role.description,
      active: role.active,
    };

    role.internal_name = dto.internal_name ?? role.internal_name;

    role.external_name = dto.external_name ?? role.external_name;

    role.description = dto.description ?? role.description;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(role, context);

    const updated = await this.saveRole(role);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.UPDATE,

      moduleName: 'IAM',

      entityName: AUDIT_ENTITIES.ROLE,
      recordId: updated.id,
      applicationId: updated.applicationId,
      oldValues,
      newValues: {
        applicationId: updated.applicationId,
        internal_name: updated.internal_name,
        external_name: updated.external_name,
        description: updated.description,
        active: updated.active,
      },
    });

    return updated;
  }

  async updateStatus(id: string, active: boolean): Promise<Role> {
    const role = await this.findOne(id);
    if (active && !role.active) {
      const application = await this.applicationRepository.findOne({
        where: { id: role.applicationId, active: true },
      });
      if (!application) {
        throw new BadRequestException('No se puede activar el rol: su aplicación está inactiva');
      }
    }
    const previousActive = role.active;

    const oldValues = {
      active: role.active,
    };

    role.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(role, context);

    const updated = await this.roleRepository.save(role);

    await this.permissionCacheService.rebuildUsersByRole(id);

    const action =
      !previousActive && active
        ? AUDIT_ACTIONS.REACTIVATE
        : previousActive && !active
          ? AUDIT_ACTIONS.DEACTIVATE
          : active
            ? AUDIT_ACTIONS.ACTIVATE
            : AUDIT_ACTIONS.DEACTIVATE;

    await this.auditLogService.record({
      action,

      moduleName: 'IAM',

      entityName: AUDIT_ENTITIES.ROLE,

      recordId: updated.id,

      oldValues,

      newValues: {
        active: updated.active,
      },
    });

    return updated;
  }

  async getRolePermissions(
    roleId: string,
    query?: CatalogFilterDto
  ): Promise<RolePermissionWithNames[]> {
    const role = await this.findOne(roleId);

    const where: {
      role_id: string;
      active?: boolean;
    } = {
      role_id: roleId,
    };

    if (!query?.includeInactive) {
      where.active = query?.active !== undefined ? query.active : true;
    }

    const rolePermissions = await this.rolePermissionRepository.find({
      where,
    });
    if (!rolePermissions.length) {
      return [];
    }

    const [permissions, resources, applications] = await Promise.all([
      this.permissionRepository.find({
        where: { id: In([...new Set(rolePermissions.map((item) => item.permission_id))]) },
      }),
      this.resourceRepository.find({
        where: { id: In([...new Set(rolePermissions.map((item) => item.resource_id))]) },
      }),
      this.applicationRepository.find({
        where: { id: In([...new Set(rolePermissions.map((item) => item.application_id))]) },
      }),
    ]);
    const permissionsById = new Map(permissions.map((permission) => [permission.id, permission]));
    const resourcesById = new Map(resources.map((resource) => [resource.id, resource]));
    const applicationsById = new Map(
      applications.map((application) => [application.id, application])
    );

    return rolePermissions.map((rolePermission) => {
      const permission = permissionsById.get(rolePermission.permission_id);
      if (!permission) {
        throw new NotFoundException(`Permission ${rolePermission.permission_id} not found`);
      }
      const resource = resourcesById.get(rolePermission.resource_id);
      if (!resource) {
        throw new NotFoundException(`Resource ${rolePermission.resource_id} not found`);
      }
      const application = applicationsById.get(rolePermission.application_id);
      if (!application) {
        throw new NotFoundException(`Application ${rolePermission.application_id} not found`);
      }

      return {
        ...rolePermission,
        permission_code: permission.permission_code,
        resource_name: resource.external_name,
        role_name: role.external_name,
        application_name: application.name,
      };
    });
  }

  async getRoleMenus(roleId: string, query?: CatalogFilterDto): Promise<RoleMenuWithNames[]> {
    const role = await this.findOne(roleId);

    const where: { role_id: string; active?: boolean } = { role_id: roleId };
    if (!query?.includeInactive) {
      where.active = query?.active !== undefined ? query.active : true;
    }

    const roleMenus = await this.roleMenuRepository.find({ where });
    if (!roleMenus.length) {
      return [];
    }

    const [menus, applications] = await Promise.all([
      this.menuRepository.find({
        where: { id: In(uniqueValues(roleMenus.map((item) => item.menu_id))) },
      }),
      this.applicationRepository.find({
        where: { id: In(uniqueValues(roleMenus.map((item) => item.application_id))) },
      }),
    ]);
    const menusById = indexById(menus);
    const applicationsById = indexById(applications);

    return roleMenus.map((roleMenu) => ({
      ...roleMenu,
      role_name: role.external_name,
      menu_name: getRequiredById(menusById, roleMenu.menu_id, 'Menu').externalName,
      application_name: getRequiredById(applicationsById, roleMenu.application_id, 'Application')
        .name,
    }));
  }

  async assignRoleMenu(roleId: string, dto: AssignRoleMenuDto): Promise<RoleMenu> {
    const role = await this.findActiveRoleOrThrow(roleId);
    const menu = await this.menuRepository.findOne({
      where: { id: dto.menuId, active: true },
    });
    if (!menu) {
      throw new NotFoundException(`Menu ${dto.menuId} not found or inactive`);
    }
    this.assertApplicationMatch(role, menu.applicationId, 'el menú');
    await this.assertMenuHasVisibleItem(menu.id, menu.applicationId);

    const existing = await this.roleMenuRepository.findOne({
      where: { role_id: roleId, menu_id: dto.menuId },
    });
    const context = this.auditContextService.getContext();

    if (existing?.active) {
      return existing;
    }

    if (existing) {
      const oldValues = { roleId, menuId: dto.menuId, active: false };
      existing.application_id = menu.applicationId;
      existing.active = true;
      this.auditEntityService.applyUpdateAudit(existing, context);
      const saved = await this.roleMenuRepository.save(existing);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.ROLE_MENU_REACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_MENU,
        recordId: saved.id,
        applicationId: saved.application_id,
        oldValues,
        newValues: { roleId, menuId: dto.menuId, active: true },
      });
      return saved;
    }

    const relation = this.roleMenuRepository.create({
      role_id: roleId,
      menu_id: dto.menuId,
      application_id: menu.applicationId,
      active: true,
    });
    this.auditEntityService.applyCreationAudit(relation, context);
    const saved = await this.roleMenuRepository.save(relation);
    await this.auditLogService.record({
      action: AUDIT_ACTIONS.ROLE_MENU_ASSIGNED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.ROLE_MENU,
      recordId: saved.id,
      applicationId: saved.application_id,
      newValues: { roleId, menuId: dto.menuId, active: true },
    });
    return saved;
  }

  async updateRoleMenuStatus(roleId: string, menuId: string, active: boolean): Promise<RoleMenu> {
    const relation = await this.roleMenuRepository.findOne({
      where: { role_id: roleId, menu_id: menuId },
    });
    if (!relation) {
      throw new NotFoundException('RoleMenu relation not found');
    }
    if (relation.active === active) {
      return relation;
    }

    if (active) {
      const role = await this.findActiveRoleOrThrow(roleId);
      const menu = await this.menuRepository.findOne({
        where: { id: menuId, active: true },
      });
      if (!menu) {
        throw new NotFoundException(`Menu ${menuId} not found or inactive`);
      }
      this.assertApplicationMatch(role, menu.applicationId, 'el menú');
      await this.assertMenuHasVisibleItem(menu.id, menu.applicationId);
      relation.application_id = menu.applicationId;
    }

    const previousStatus = relation.active;
    relation.active = active;
    this.auditEntityService.applyUpdateAudit(relation, this.auditContextService.getContext());
    const updated = await this.roleMenuRepository.save(relation);
    await this.auditLogService.record({
      action: active ? AUDIT_ACTIONS.ROLE_MENU_REACTIVATED : AUDIT_ACTIONS.ROLE_MENU_DEACTIVATED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.ROLE_MENU,
      recordId: updated.id,
      applicationId: updated.application_id,
      oldValues: { roleId, menuId, active: previousStatus },
      newValues: { roleId, menuId, active },
    });
    return updated;
  }

  async updateRoleMenus(roleId: string, dto: UpdateRoleMenusDto): Promise<void> {
    const role = await this.findActiveRoleOrThrow(roleId);
    if (new Set(dto.menuIds).size !== dto.menuIds.length) {
      throw new BadRequestException('menuIds must not contain duplicates');
    }

    const allRelations = await this.roleMenuRepository.find({
      where: { role_id: roleId },
    });
    const currentRelations = allRelations.filter((relation) => relation.active);
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.menu_id),
      dto.menuIds,
      'menu'
    );
    const menus = diff.incoming.length
      ? await this.menuRepository.find({
          where: { id: In(diff.incoming), active: true },
        })
      : [];
    if (menus.length !== diff.incoming.length) {
      const activeMenuIds = new Set(menus.map((menu) => menu.id));
      const missingMenuId = diff.incoming.find((menuId) => !activeMenuIds.has(menuId));
      throw new NotFoundException(`Menu ${missingMenuId} not found or inactive`);
    }
    for (const menu of menus) {
      this.assertApplicationMatch(role, menu.applicationId, 'el menú');
    }
    await Promise.all(
      menus.map((menu) => this.assertMenuHasVisibleItem(menu.id, menu.applicationId))
    );

    const relationByMenu = new Map(allRelations.map((relation) => [relation.menu_id, relation]));
    const menuById = new Map(menus.map((menu) => [menu.id, menu]));
    const context = this.auditContextService.getContext();

    for (const menuId of diff.toDeactivate) {
      const relation = relationByMenu.get(menuId);
      if (!relation) {
        throw new Error(`Missing role-menu relation for menu ${menuId}`);
      }

      const oldValues = { roleId, menuId, active: relation.active };
      relation.active = false;
      this.auditEntityService.applyUpdateAudit(relation, context);
      const saved = await this.roleMenuRepository.save(relation);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.ROLE_MENU_DEACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_MENU,
        recordId: saved.id,
        applicationId: saved.application_id,
        oldValues,
        newValues: { roleId, menuId, active: false },
      });
    }

    for (const menuId of diff.toAdd) {
      const menu = menuById.get(menuId);
      if (!menu) {
        throw new Error(`Missing validated menu ${menuId}`);
      }
      const existing = relationByMenu.get(menuId);
      if (existing) {
        const oldValues = {
          roleId,
          menuId,
          applicationId: existing.application_id,
          active: existing.active,
        };
        existing.application_id = menu.applicationId;
        existing.active = true;
        this.auditEntityService.applyUpdateAudit(existing, context);
        const saved = await this.roleMenuRepository.save(existing);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.ROLE_MENU_REACTIVATED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.ROLE_MENU,
          recordId: saved.id,
          applicationId: saved.application_id,
          oldValues,
          newValues: { roleId, menuId, applicationId: menu.applicationId, active: true },
        });
      } else {
        const relation = this.roleMenuRepository.create({
          role_id: roleId,
          menu_id: menuId,
          application_id: menu.applicationId,
          active: true,
        });
        this.auditEntityService.applyCreationAudit(relation, context);
        const saved = await this.roleMenuRepository.save(relation);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.ROLE_MENU_ASSIGNED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.ROLE_MENU,
          recordId: saved.id,
          applicationId: saved.application_id,
          newValues: { roleId, menuId, applicationId: menu.applicationId, active: true },
        });
      }
    }

    if (diff.toAdd.length > 0 || diff.toDeactivate.length > 0) {
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.BULK_RELATIONSHIP_REPLACED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_MENU,
        recordId: roleId,
        oldValues: { menuIds: currentRelations.map((relation) => relation.menu_id) },
        newValues: { menuIds: diff.incoming },
      });
    }
  }

  private async assertMenuHasVisibleItem(menuId: string, applicationId: string): Promise<void> {
    const [result] = await this.dataSource.query<Array<{ has_visible_item: boolean }>>(
      `SELECT EXISTS (
        SELECT 1
        FROM public.menu_menu_items menu_item_link
        INNER JOIN public.menu_items menu_item
          ON menu_item.id = menu_item_link.menu_item_id
          AND menu_item.application_id = menu_item_link.application_id
        WHERE menu_item_link.menu_id = $1
          AND menu_item_link.application_id = $2
          AND menu_item_link.active IS TRUE
          AND menu_item.active IS TRUE
      ) AS has_visible_item`,
      [menuId, applicationId]
    );
    if (!result?.has_visible_item) {
      throw new ConflictException(
        'No se puede asignar el menú: debe tener al menos una asociación activa con un Menu Item activo'
      );
    }
  }

  async assignRolePermission(
    roleId: string,
    dto: AssignRolePermissionDto
  ): Promise<RolePermission> {
    const role = await this.findActiveRoleOrThrow(roleId);

    const resource = await this.resourceRepository.findOne({
      where: {
        id: dto.resourceId,
        active: true,
      },
    });

    if (!resource) {
      throw new NotFoundException(`Resource ${dto.resourceId} not found`);
    }
    this.assertApplicationMatch(role, resource.application_id, 'el recurso');
    if (resource.application_id !== dto.applicationId) {
      throw new BadRequestException(
        `Application ${dto.applicationId} does not own resource ${dto.resourceId}`
      );
    }

    const permission = await this.permissionRepository.findOne({
      where: {
        id: dto.permissionId,
        active: true,
      },
    });

    if (!permission) {
      throw new NotFoundException(`Permission ${dto.permissionId} not found`);
    }

    const existing = await this.rolePermissionRepository.findOne({
      where: {
        role_id: roleId,
        resource_id: dto.resourceId,
      },
    });

    const context = this.auditContextService.getContext();

    if (existing) {
      if (existing.active) {
        if (
          existing.permission_id === dto.permissionId &&
          existing.application_id === dto.applicationId
        ) {
          return existing;
        }
        throw new ConflictException(
          'An active role-resource relationship already exists; use the bulk replacement endpoint to change its permission'
        );
      }

      const oldValues = {
        roleId,
        resourceId: existing.resource_id,
        permissionId: existing.permission_id,
        applicationId: existing.application_id,
        active: existing.active,
      };
      existing.permission_id = dto.permissionId;
      existing.application_id = dto.applicationId;
      existing.active = true;

      this.auditEntityService.applyUpdateAudit(existing, context);

      const saved = await this.rolePermissionRepository.save(existing);

      await this.permissionCacheService.rebuildUsersByRole(roleId);

      await this.auditLogService.record({
        action: AUDIT_ACTIONS.ROLE_PERMISSION_REACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
        recordId: saved.id,
        oldValues,
        newValues: {
          roleId,
          resourceId: dto.resourceId,
          permissionId: dto.permissionId,
          applicationId: dto.applicationId,
          active: true,
        },
      });

      return saved;
    }

    const relation = this.rolePermissionRepository.create({
      role_id: roleId,
      resource_id: dto.resourceId,
      permission_id: dto.permissionId,
      application_id: dto.applicationId,
      active: true,
    });

    this.auditEntityService.applyCreationAudit(relation, context);

    const saved = await this.rolePermissionRepository.save(relation);

    await this.permissionCacheService.rebuildUsersByRole(roleId);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.ROLE_PERMISSION_ASSIGNED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
      recordId: saved.id,
      oldValues: {},
      newValues: {
        roleId,
        resourceId: dto.resourceId,
        permissionId: dto.permissionId,
        applicationId: dto.applicationId,
        active: true,
      },
    });

    return saved;
  }

  async updateRolePermissionStatus(
    roleId: string,
    resourceId: string,
    active: boolean
  ): Promise<RolePermission> {
    const relation = await this.rolePermissionRepository.findOne({
      where: {
        role_id: roleId,
        resource_id: resourceId,
      },
    });

    if (!relation) {
      throw new NotFoundException('RolePermission relation not found');
    }

    const previousStatus = relation.active;
    if (previousStatus === active) {
      return relation;
    }

    if (active) {
      const [role, resource, permission] = await Promise.all([
        this.roleRepository.findOne({ where: { id: roleId, active: true } }),
        this.resourceRepository.findOne({ where: { id: resourceId, active: true } }),
        this.permissionRepository.findOne({
          where: { id: relation.permission_id, active: true },
        }),
      ]);
      if (!role || !resource || !permission) {
        throw new NotFoundException('Role, resource or permission not found or inactive');
      }
      this.assertApplicationMatch(role, resource.application_id, 'el recurso');
      relation.application_id = role.applicationId;
    }

    relation.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(relation, context);

    const updated = await this.rolePermissionRepository.save(relation);

    await this.permissionCacheService.rebuildUsersByRole(roleId);

    await this.auditLogService.record({
      action: active
        ? AUDIT_ACTIONS.ROLE_PERMISSION_REACTIVATED
        : AUDIT_ACTIONS.ROLE_PERMISSION_DEACTIVATED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
      recordId: updated.id,
      oldValues: {
        roleId,
        resourceId,
        active: previousStatus,
      },
      newValues: {
        roleId,
        resourceId,
        active,
      },
    });

    return updated;
  }

  private async validateRolePermissionItems(
    items: RolePermissionItemDto[],
    roleApplicationId: string
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }

    const resourceIds = [...new Set(items.map((item) => item.resourceId))];
    const permissionIds = [...new Set(items.map((item) => item.permissionId))];
    const [resources, permissions] = await Promise.all([
      this.resourceRepository.find({
        where: { id: In(resourceIds), active: true },
      }),
      this.permissionRepository.find({
        where: { id: In(permissionIds), active: true },
      }),
    ]);
    const resourceById = new Map(resources.map((resource) => [resource.id, resource]));
    const permissionIdsFound = new Set(permissions.map((permission) => permission.id));

    for (const item of items) {
      const resource = resourceById.get(item.resourceId);
      if (!resource) {
        throw new NotFoundException(`Resource ${item.resourceId} not found or inactive`);
      }
      if (!permissionIdsFound.has(item.permissionId)) {
        throw new NotFoundException(`Permission ${item.permissionId} not found or inactive`);
      }
      if (resource.application_id !== item.applicationId) {
        throw new BadRequestException(
          `Application ${item.applicationId} does not own resource ${item.resourceId}`
        );
      }
      if (item.applicationId !== roleApplicationId) {
        throw new BadRequestException(
          `El recurso ${item.resourceId} pertenece a una aplicación distinta a la del rol`
        );
      }
    }
  }

  /////////////////////////////////////////

  async updateRolePermissions(roleId: string, dto: UpdateRolePermissionsDto): Promise<void> {
    const role = await this.findActiveRoleOrThrow(roleId);
    const allRelations = await this.rolePermissionRepository.find({
      where: { role_id: roleId },
    });
    const currentRelations = allRelations.filter((relation) => relation.active);
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.resource_id),
      dto.permissions.map((item) => item.resourceId),
      'resource'
    );
    await this.validateRolePermissionItems(dto.permissions, role.applicationId);

    const relationByResource = new Map(
      allRelations.map((relation) => [relation.resource_id, relation])
    );
    const incomingByResource = new Map(dto.permissions.map((item) => [item.resourceId, item]));
    const context = this.auditContextService.getContext();
    let changed = false;

    for (const resourceId of diff.toDeactivate) {
      const relation = relationByResource.get(resourceId);
      if (!relation) {
        throw new Error(`Missing role-permission relation for resource ${resourceId}`);
      }
      const oldValues = {
        resourceId,
        permissionId: relation.permission_id,
        applicationId: relation.application_id,
        active: relation.active,
      };
      relation.active = false;
      this.auditEntityService.applyUpdateAudit(relation, context);
      await this.rolePermissionRepository.save(relation);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.ROLE_PERMISSION_DEACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
        recordId: relation.id,
        oldValues: { roleId, ...oldValues },
        newValues: { roleId, ...oldValues, active: false },
      });
      changed = true;
    }

    for (const resourceId of diff.toAdd) {
      const item = incomingByResource.get(resourceId);
      if (!item) {
        throw new Error(`Missing incoming permission for resource ${resourceId}`);
      }
      const existing = relationByResource.get(resourceId);
      if (existing) {
        const oldValues = {
          resourceId,
          permissionId: existing.permission_id,
          applicationId: existing.application_id,
          active: existing.active,
        };
        existing.permission_id = item.permissionId;
        existing.application_id = item.applicationId;
        existing.active = true;
        this.auditEntityService.applyUpdateAudit(existing, context);
        const saved = await this.rolePermissionRepository.save(existing);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.ROLE_PERMISSION_REACTIVATED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
          recordId: saved.id,
          oldValues: { roleId, ...oldValues },
          newValues: {
            roleId,
            resourceId,
            permissionId: item.permissionId,
            applicationId: item.applicationId,
            active: true,
          },
        });
      } else {
        const relation = this.rolePermissionRepository.create({
          role_id: roleId,
          resource_id: resourceId,
          permission_id: item.permissionId,
          application_id: item.applicationId,
          active: true,
        });
        this.auditEntityService.applyCreationAudit(relation, context);
        const saved = await this.rolePermissionRepository.save(relation);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.ROLE_PERMISSION_ASSIGNED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
          recordId: saved.id,
          oldValues: {},
          newValues: {
            roleId,
            resourceId,
            permissionId: item.permissionId,
            applicationId: item.applicationId,
            active: true,
          },
        });
      }
      changed = true;
    }

    const changedPermissions: Array<{ resourceId: string; permissionId: string }> = [];
    for (const resourceId of diff.toKeep) {
      const relation = relationByResource.get(resourceId);
      const item = incomingByResource.get(resourceId);
      if (!relation || !item) {
        throw new Error(`Missing retained role-permission relation for resource ${resourceId}`);
      }
      if (
        relation.permission_id === item.permissionId &&
        relation.application_id === item.applicationId
      ) {
        continue;
      }
      const oldValues = {
        roleId,
        resourceId,
        permissionId: relation.permission_id,
        applicationId: relation.application_id,
        active: true,
      };
      relation.permission_id = item.permissionId;
      relation.application_id = item.applicationId;
      this.auditEntityService.applyUpdateAudit(relation, context);
      await this.rolePermissionRepository.save(relation);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.ROLE_PERMISSION_ASSIGNED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
        recordId: relation.id,
        oldValues,
        newValues: {
          roleId,
          resourceId,
          permissionId: item.permissionId,
          applicationId: item.applicationId,
          active: true,
        },
      });
      changedPermissions.push({ resourceId, permissionId: item.permissionId });
      changed = true;
    }

    if (changed) {
      await this.permissionCacheService.rebuildUsersByRole(roleId);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.BULK_RELATIONSHIP_REPLACED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_PERMISSION,
        recordId: roleId,
        oldValues: {
          permissions: currentRelations.map((relation) => ({
            resourceId: relation.resource_id,
            permissionId: relation.permission_id,
            applicationId: relation.application_id,
          })),
        },
        newValues: { permissions: dto.permissions },
      });
    }
  }

  async getRolePermissionsImpact(
    roleId: string,
    dto: UpdateRolePermissionsDto
  ): Promise<RelationshipImpactResponseDto> {
    const role = await this.findActiveRoleOrThrow(roleId);
    const currentRelations = await this.rolePermissionRepository.find({
      where: { role_id: roleId, active: true },
    });
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.resource_id),
      dto.permissions.map((item) => item.resourceId),
      'resource'
    );
    await this.validateRolePermissionItems(dto.permissions, role.applicationId);

    const impact = createRelationshipImpactResponse(
      diff,
      'role_permission',
      'permisos del rol',
      (resourceId) => [roleId, resourceId],
      'El cambio altera los permisos efectivos del rol y actualizará únicamente su caché de usuarios.'
    );
    const currentByResource = new Map(
      currentRelations.map((relation) => [relation.resource_id, relation])
    );
    const incomingByResource = new Map(dto.permissions.map((item) => [item.resourceId, item]));
    const changedPermissions = diff.toKeep.filter((resourceId) => {
      const current = currentByResource.get(resourceId);
      const incoming = incomingByResource.get(resourceId);
      return (
        current &&
        incoming &&
        (current.permission_id !== incoming.permissionId ||
          current.application_id !== incoming.applicationId)
      );
    });
    if (changedPermissions.length) {
      impact.warnings.push(
        `${changedPermissions.length} relaciones existentes conservarán su recurso y actualizarán el permiso asociado.`
      );
      impact.affectedEntities.push(
        ...changedPermissions.map((resourceId) => ({
          relation_type: 'role_permission',
          entity_ids: [roleId, resourceId],
          action: 'update' as const,
        }))
      );
    }

    return impact;
  }

  async getRoleModules(roleId: string, query?: CatalogFilterDto): Promise<RoleModuleWithNames[]> {
    const role = await this.findOne(roleId);

    const where: {
      role_id: string;
      active?: boolean;
    } = {
      role_id: roleId,
    };

    if (!query?.includeInactive) {
      where.active = query?.active !== undefined ? query.active : true;
    }

    const assignments = await this.roleModuleRepository.find({
      where,
    });
    if (!assignments.length) {
      return [];
    }

    const [modules, applications] = await Promise.all([
      this.moduleRepository.find({
        where: { id: In([...new Set(assignments.map((assignment) => assignment.module_id))]) },
      }),
      this.applicationRepository.find({
        where: { id: In([...new Set(assignments.map((assignment) => assignment.application_id))]) },
      }),
    ]);
    const modulesById = new Map(modules.map((module) => [module.id, module]));
    const applicationsById = new Map(
      applications.map((application) => [application.id, application])
    );

    return assignments.map((assignment) => {
      const module = modulesById.get(assignment.module_id);
      if (!module) {
        throw new NotFoundException(`Module ${assignment.module_id} not found`);
      }
      const application = applicationsById.get(assignment.application_id);
      if (!application) {
        throw new NotFoundException(`Application ${assignment.application_id} not found`);
      }

      return {
        ...assignment,
        role_name: role.external_name,
        module_name: module.external_name,
        application_name: application.name,
      };
    });
  }

  async assignRoleModule(roleId: string, dto: AssignRoleModuleDto): Promise<RoleModule> {
    const role = await this.findActiveRoleOrThrow(roleId);

    const module = await this.moduleRepository.findOne({
      where: {
        id: dto.moduleId,
        active: true,
      },
    });

    if (!module) {
      throw new NotFoundException(`Module ${dto.moduleId} not found`);
    }
    this.assertApplicationMatch(role, module.application_id, 'el módulo');

    const existing = await this.roleModuleRepository.findOne({
      where: {
        role_id: roleId,
        module_id: dto.moduleId,
      },
    });

    const context = this.auditContextService.getContext();

    if (existing) {
      if (existing.active) {
        return existing;
      }

      const oldValues = {
        roleId,
        moduleId: dto.moduleId,
        applicationId: existing.application_id,
        active: false,
      };
      existing.application_id = module.application_id;
      existing.active = true;

      this.auditEntityService.applyUpdateAudit(existing, context);

      const saved = await this.roleModuleRepository.save(existing);

      await this.permissionCacheService.rebuildUsersByRole(roleId);

      await this.auditLogService.record({
        action: AUDIT_ACTIONS.ROLE_MODULE_REACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_MODULE,
        recordId: saved.id,
        oldValues,
        newValues: {
          roleId,
          moduleId: dto.moduleId,
          applicationId: module.application_id,
          active: true,
        },
      });

      return saved;
    }

    const relation = this.roleModuleRepository.create({
      role_id: roleId,
      module_id: dto.moduleId,
      application_id: module.application_id,
      active: true,
    });

    this.auditEntityService.applyCreationAudit(relation, context);

    const saved = await this.roleModuleRepository.save(relation);

    await this.permissionCacheService.rebuildUsersByRole(roleId);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.ROLE_MODULE_ASSIGNED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.ROLE_MODULE,
      recordId: saved.id,
      oldValues: {},
      newValues: {
        roleId,
        moduleId: dto.moduleId,
        applicationId: module.application_id,
        active: true,
      },
    });

    return saved;
  }

  async updateRoleModuleStatus(
    roleId: string,
    moduleId: string,
    active: boolean
  ): Promise<RoleModule> {
    const relation = await this.roleModuleRepository.findOne({
      where: {
        role_id: roleId,
        module_id: moduleId,
      },
    });

    if (!relation) {
      throw new NotFoundException('RoleModule relation not found');
    }

    const previousStatus = relation.active;
    if (previousStatus === active) {
      return relation;
    }

    let activeModule: ModuleEntity | null = null;
    if (active) {
      const [role, module] = await Promise.all([
        this.roleRepository.findOne({ where: { id: roleId, active: true } }),
        this.moduleRepository.findOne({ where: { id: moduleId, active: true } }),
      ]);
      if (!role || !module) {
        throw new NotFoundException('Role or module not found or inactive');
      }
      this.assertApplicationMatch(role, module.application_id, 'el módulo');
      activeModule = module;
    }

    if (activeModule) {
      relation.application_id = activeModule.application_id;
    }

    relation.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(relation, context);

    const updated = await this.roleModuleRepository.save(relation);

    await this.permissionCacheService.rebuildUsersByRole(roleId);

    await this.auditLogService.record({
      action: active
        ? AUDIT_ACTIONS.ROLE_MODULE_REACTIVATED
        : AUDIT_ACTIONS.ROLE_MODULE_DEACTIVATED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.ROLE_MODULE,
      recordId: updated.id,
      oldValues: {
        roleId,
        moduleId,
        active: previousStatus,
      },
      newValues: {
        roleId,
        moduleId,
        active,
      },
    });

    return updated;
  }

  async updateRoleModules(roleId: string, dto: UpdateRoleModulesDto): Promise<void> {
    const role = await this.findActiveRoleOrThrow(roleId);
    const allRelations = await this.roleModuleRepository.find({
      where: { role_id: roleId },
    });
    const currentRelations = allRelations.filter((relation) => relation.active);
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.module_id),
      dto.moduleIds,
      'module'
    );
    const modules = diff.incoming.length
      ? await this.moduleRepository.find({
          where: { id: In(diff.incoming), active: true },
        })
      : [];
    if (modules.length !== diff.incoming.length) {
      const activeModuleIds = new Set(modules.map((module) => module.id));
      const missingModuleId = diff.incoming.find((moduleId) => !activeModuleIds.has(moduleId));
      throw new NotFoundException(`Module ${missingModuleId} not found or inactive`);
    }
    for (const module of modules) {
      this.assertApplicationMatch(role, module.application_id, 'el módulo');
    }

    const moduleById = new Map(modules.map((module) => [module.id, module]));
    const relationByModuleId = new Map(
      allRelations.map((relation) => [relation.module_id, relation])
    );
    const context = this.auditContextService.getContext();

    for (const moduleId of diff.toDeactivate) {
      const relation = relationByModuleId.get(moduleId);
      if (!relation) {
        throw new Error(`Missing role-module relation for module ${moduleId}`);
      }
      const oldValues = { roleId, moduleId, active: relation.active };
      relation.active = false;
      this.auditEntityService.applyUpdateAudit(relation, context);
      const saved = await this.roleModuleRepository.save(relation);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.ROLE_MODULE_DEACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_MODULE,
        recordId: saved.id,
        oldValues,
        newValues: { roleId, moduleId, active: false },
      });
    }

    for (const moduleId of diff.toAdd) {
      const existing = relationByModuleId.get(moduleId);
      const module = moduleById.get(moduleId);
      if (!module) {
        throw new Error(`Missing validated module ${moduleId}`);
      }
      if (existing) {
        const oldValues = {
          roleId,
          moduleId,
          applicationId: existing.application_id,
          active: existing.active,
        };
        existing.application_id = module.application_id;
        existing.active = true;
        this.auditEntityService.applyUpdateAudit(existing, context);
        const saved = await this.roleModuleRepository.save(existing);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.ROLE_MODULE_REACTIVATED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.ROLE_MODULE,
          recordId: saved.id,
          oldValues,
          newValues: {
            roleId,
            moduleId,
            applicationId: module.application_id,
            active: true,
          },
        });
      } else {
        const relation = this.roleModuleRepository.create({
          role_id: roleId,
          module_id: moduleId,
          application_id: module.application_id,
          active: true,
        });
        this.auditEntityService.applyCreationAudit(relation, context);
        const saved = await this.roleModuleRepository.save(relation);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.ROLE_MODULE_ASSIGNED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.ROLE_MODULE,
          recordId: saved.id,
          oldValues: {},
          newValues: { roleId, moduleId, active: true },
        });
      }
    }

    if (diff.toAdd.length > 0 || diff.toDeactivate.length > 0) {
      await this.permissionCacheService.rebuildUsersByRole(roleId);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.BULK_RELATIONSHIP_REPLACED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.ROLE_MODULE,
        recordId: roleId,
        oldValues: {
          moduleIds: currentRelations.map((relation) => relation.module_id),
        },
        newValues: { moduleIds: diff.incoming },
      });
    }
  }

  async getRoleModulesImpact(
    roleId: string,
    dto: UpdateRoleModulesDto
  ): Promise<RelationshipImpactResponseDto> {
    const role = await this.findActiveRoleOrThrow(roleId);
    const currentRelations = await this.roleModuleRepository.find({
      where: { role_id: roleId, active: true },
    });
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.module_id),
      dto.moduleIds,
      'module'
    );
    const modules = diff.incoming.length
      ? await this.moduleRepository.find({
          where: { id: In(diff.incoming), active: true },
        })
      : [];
    if (modules.length !== diff.incoming.length) {
      const activeModuleIds = new Set(modules.map((module) => module.id));
      const missingModuleId = diff.incoming.find((moduleId) => !activeModuleIds.has(moduleId));
      throw new NotFoundException(`Module ${missingModuleId} not found or inactive`);
    }
    for (const module of modules) {
      this.assertApplicationMatch(role, module.application_id, 'el módulo');
    }

    return createRelationshipImpactResponse(
      diff,
      'role_module',
      'módulos del rol',
      (moduleId) => [roleId, moduleId],
      'El cambio altera los módulos efectivos del rol y actualizará únicamente su caché de usuarios.'
    );
  }

  async getPermissionMatrix(applicationId?: string): Promise<PermissionMatrixResponseDto[]> {
    const roles = await this.roleRepository.find({
      where: applicationId ? { active: true, applicationId } : { active: true },
    });

    const rolePermissions = await this.rolePermissionRepository.find({
      where: {
        active: true,
      },
    });

    const permissions = await this.permissionRepository.find({
      where: {
        active: true,
      },
    });

    const resources = await this.resourceRepository.find({
      where: {
        active: true,
      },
    });

    const moduleResources = await this.moduleResourceRepository.find({
      where: {
        active: true,
      },
    });

    const modules = await this.moduleRepository.find({
      where: {
        active: true,
      },
    });

    const matrix = new Map<string, PermissionMatrixResponseDto>();

    const roleMap = new Map(roles.map((item) => [item.id, item]));

    const resourceMap = new Map(resources.map((item) => [item.id, item]));

    const permissionMap = new Map(permissions.map((item) => [item.id, item]));

    const moduleMap = new Map(modules.map((item) => [item.id, item]));

    const moduleResourceMap = new Map(moduleResources.map((item) => [item.resource_id, item]));

    for (const relation of rolePermissions) {
      const role = roleMap.get(relation.role_id);

      if (!role) {
        continue;
      }

      const resource = resourceMap.get(relation.resource_id);

      if (!resource) {
        continue;
      }

      const permission = permissionMap.get(relation.permission_id);

      if (!permission) {
        continue;
      }

      const moduleRelation = moduleResourceMap.get(resource.id);

      if (!moduleRelation) {
        continue;
      }

      const module = moduleMap.get(moduleRelation.module_id);

      if (!module) {
        continue;
      }

      const key = `${module.id}-${resource.id}-${role.id}`;

      if (!matrix.has(key)) {
        matrix.set(key, {
          module: module.internal_name.toUpperCase(),

          resource: resource.internal_name.toUpperCase(),

          role: role.internal_name.toUpperCase(),

          permissions: [],
          role_id: '',
          module_id: '',
          resource_id: '',
        });
      }

      matrix.get(key)!.permissions.push(permission.permission_code);
    }

    return Array.from(matrix.values());
  }

  async getRolePermissionMatrix(roleId: string) {
    await this.findOne(roleId);

    const globalMatrix = await this.getPermissionMatrix();

    return globalMatrix.filter((item) => item.role_id === roleId);
  }
}
