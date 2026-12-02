import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UserProfile } from './entities/user-profile.entity';

import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AUDIT_ACTIONS } from '../../common/constants/audit-actions.constant';
import { AUDIT_ENTITIES } from '../../common/constants/audit-entities.constant';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { Application } from '../applications/entities/application.entity';
import { ModuleResource } from '../modules/entities/module-resource.entity';
import { Module } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { MenuItemEntity } from '../navigation/entities/menu-item.entity';
import { MenuPermissionEntity } from '../navigation/entities/menu-permission.entity';
import { MenuAccessAuditContext, NavigationService } from '../navigation/navigation.service';
import { MenuResponseDto } from '../navigation/dto/menu-response.dto';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionCacheService } from '../permissions/permission-cache.service';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { AssignUserRoleDto } from './dto/assign-user-role.dto';
import { UpdateUserRolesDto } from './dto/update-user-roles.dto';
import {
  calculateRelationshipDiff,
  createRelationshipImpactResponse,
} from '../../common/utils/relationship-diff.util';
import { RelationshipImpactResponseDto } from '../../common/dto/relationship-impact.dto';
import { TreeSnapshotService } from './tree-snapshot.service';

interface TreeSnapshotPayload {
  accessTree: {
    applications: unknown[];
  };
  menus: MenuResponseDto[];
  menuAccessAudit: MenuAccessAuditContext;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMenuResponse(value: unknown): value is MenuResponseDto {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') {
    return false;
  }

  if (value.icon !== undefined && value.icon !== null && typeof value.icon !== 'string') {
    return false;
  }

  return (
    Array.isArray(value.items) &&
    value.items.every(
      (item) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        (item.route === undefined || typeof item.route === 'string') &&
        (item.icon === undefined || typeof item.icon === 'string')
    )
  );
}

function isTreeSnapshotPayload(value: unknown): value is TreeSnapshotPayload {
  if (!isRecord(value) || !isRecord(value.accessTree) || !isRecord(value.menuAccessAudit)) {
    return false;
  }

  const audit = value.menuAccessAudit;
  return (
    Array.isArray(value.accessTree.applications) &&
    Array.isArray(value.menus) &&
    value.menus.every(isMenuResponse) &&
    Array.isArray(audit.moduleIds) &&
    audit.moduleIds.every((id) => typeof id === 'string') &&
    Array.isArray(audit.permissionIds) &&
    audit.permissionIds.every((id) => typeof id === 'string') &&
    typeof audit.shouldRecord === 'boolean'
  );
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserProfile)
    private readonly userProfileRepository: Repository<UserProfile>,

    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,

    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(RoleModule)
    private readonly roleModuleRepository: Repository<RoleModule>,

    @InjectRepository(ModuleResource)
    private readonly moduleResourceRepository: Repository<ModuleResource>,

    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,

    @InjectRepository(MenuItemEntity)
    private readonly menuItemRepository: Repository<MenuItemEntity>,

    @InjectRepository(MenuPermissionEntity)
    private readonly menuPermissionRepository: Repository<MenuPermissionEntity>,

    @InjectRepository(Application)
    private readonly applicationRepository: Repository<Application>,

    @InjectRepository(Module)
    private readonly moduleRepository: Repository<Module>,

    @InjectRepository(Resource)
    private readonly resourceRepository: Repository<Resource>,

    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,

    private readonly permissionCacheService: PermissionCacheService,

    private readonly auditContextService: AuditContextService,

    private readonly auditEntityService: AuditEntityService,

    private readonly navigationService: NavigationService,

    private readonly auditLogService: AuditLogService,

    private readonly authService: AuthService,

    private readonly treeSnapshotService: TreeSnapshotService
  ) {}

  create(createUserDto: CreateUserDto) {
    console.log('createUserDto', createUserDto);
    return 'This action adds a new user';
  }

  findAll() {
    return `This action returns all users`;
  }

  private async findProfileOrThrow(id: string): Promise<UserProfile> {
    const user = await this.userProfileRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }

    return user;
  }

  async findOne(id: string): Promise<UserProfile & { roles: UserRole[] }> {
    const user = await this.findProfileOrThrow(id);
    const roles = await this.getUserRoles(user.id);

    return {
      ...user,
      roles,
    };
  }

  async getUserRoles(userId: string, query?: CatalogFilterDto): Promise<UserRole[]> {
    const where: {
      user_id: string;
      active?: boolean;
    } = {
      user_id: userId,
    };

    if (!query?.includeInactive) {
      where.active = query?.active !== undefined ? query.active : true;
    }

    return this.userRoleRepository.find({
      where,
    });
  }

  async assignRole(userId: string, dto: AssignUserRoleDto): Promise<UserRole> {
    const user = await this.findProfileOrThrow(userId);
    if (!user.active) {
      throw new NotFoundException(`User ${userId} not found or inactive`);
    }

    const role = await this.roleRepository.findOne({
      where: {
        id: dto.roleId,
        active: true,
      },
    });

    if (!role) {
      throw new NotFoundException(`Role ${dto.roleId} not found`);
    }

    const existing = await this.userRoleRepository.findOne({
      where: {
        user_id: userId,
        role_id: dto.roleId,
      },
    });

    const context = this.auditContextService.getContext();

    if (existing) {
      if (existing.active) {
        return existing;
      }

      existing.active = true;

      this.auditEntityService.applyUpdateAudit(existing, context);

      const saved = await this.userRoleRepository.save(existing);

      await this.permissionCacheService.rebuildUserPermissionCache(userId);

      await this.auditLogService.record({
        action: AUDIT_ACTIONS.USER_ROLE_REACTIVATED,

        moduleName: 'IAM',

        entityName: AUDIT_ENTITIES.USER_ROLE,

        recordId: saved.id,

        oldValues: {
          userId,
          roleId: dto.roleId,
          active: false,
        },

        newValues: {
          userId,
          roleId: dto.roleId,
          active: true,
        },
      });

      return saved;
    }

    const relation = this.userRoleRepository.create({
      user_id: userId,
      role_id: dto.roleId,
      active: true,
    });

    this.auditEntityService.applyCreationAudit(relation, context);

    const saved = await this.userRoleRepository.save(relation);

    await this.permissionCacheService.rebuildUserPermissionCache(userId);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.USER_ROLE_ASSIGNED,

      moduleName: 'IAM',

      entityName: AUDIT_ENTITIES.USER_ROLE,

      recordId: saved.id,

      oldValues: {},

      newValues: {
        userId,
        roleId: dto.roleId,
        active: true,
      },
    });

    return saved;
  }

  async updateUserRoleStatus(userId: string, roleId: string, active: boolean): Promise<UserRole> {
    const relation = await this.userRoleRepository.findOne({
      where: {
        user_id: userId,
        role_id: roleId,
      },
    });

    if (!relation) {
      throw new NotFoundException(`UserRole relation not found`);
    }

    const previousStatus = relation.active;
    if (previousStatus === active) {
      return relation;
    }

    if (active) {
      const [profile, role] = await Promise.all([
        this.findProfileOrThrow(userId),
        this.roleRepository.findOne({ where: { id: roleId, active: true } }),
      ]);
      if (!profile.active || !role) {
        throw new NotFoundException('User or role not found or inactive');
      }
    }

    relation.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(relation, context);

    const updated = await this.userRoleRepository.save(relation);
    await this.permissionCacheService.rebuildUserPermissionCache(userId);

    await this.auditLogService.record({
      action: active ? AUDIT_ACTIONS.USER_ROLE_REACTIVATED : AUDIT_ACTIONS.USER_ROLE_DEACTIVATED,

      moduleName: 'IAM',

      entityName: AUDIT_ENTITIES.USER_ROLE,

      recordId: userId,

      oldValues: {
        userId,
        roleId,
        active: previousStatus,
      },

      newValues: {
        userId,
        roleId,
        active,
      },
    });

    return updated;
  }

  async updateUserRoles(userId: string, dto: UpdateUserRolesDto): Promise<void> {
    const user = await this.findProfileOrThrow(userId);
    if (!user.active) {
      throw new NotFoundException(`User ${userId} not found or inactive`);
    }

    const allRelations = await this.userRoleRepository.find({
      where: {
        user_id: userId,
      },
    });
    const currentIds = allRelations
      .filter((relation) => relation.active)
      .map((relation) => relation.role_id);
    const diff = calculateRelationshipDiff(currentIds, dto.roleIds, 'role');

    const roles = diff.incoming.length
      ? await this.roleRepository.find({
          where: { id: In(diff.incoming), active: true },
        })
      : [];
    if (roles.length !== diff.incoming.length) {
      const activeRoleIds = new Set(roles.map((role) => role.id));
      const missingRoleId = diff.incoming.find((roleId) => !activeRoleIds.has(roleId));
      throw new NotFoundException(`Role ${missingRoleId} not found or inactive`);
    }

    const context = this.auditContextService.getContext();
    const relationByRoleId = new Map(allRelations.map((relation) => [relation.role_id, relation]));
    for (const roleId of diff.toDeactivate) {
      const relation = relationByRoleId.get(roleId);
      if (!relation) {
        throw new Error(`Missing user-role relation for role ${roleId}`);
      }
      const oldValues = { userId, roleId, active: relation.active };
      relation.active = false;
      this.auditEntityService.applyUpdateAudit(relation, context);
      await this.userRoleRepository.save(relation);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.USER_ROLE_DEACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.USER_ROLE,
        recordId: relation.id,
        oldValues,
        newValues: { userId, roleId, active: false },
      });
    }

    for (const roleId of diff.toAdd) {
      const existing = relationByRoleId.get(roleId);
      if (existing) {
        const oldValues = { userId, roleId, active: existing.active };
        existing.active = true;
        this.auditEntityService.applyUpdateAudit(existing, context);
        await this.userRoleRepository.save(existing);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.USER_ROLE_REACTIVATED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.USER_ROLE,
          recordId: existing.id,
          oldValues,
          newValues: { userId, roleId, active: true },
        });
      } else {
        const relation = this.userRoleRepository.create({
          user_id: userId,
          role_id: roleId,
          active: true,
        });
        this.auditEntityService.applyCreationAudit(relation, context);
        const saved = await this.userRoleRepository.save(relation);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.USER_ROLE_ASSIGNED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.USER_ROLE,
          recordId: saved.id,
          oldValues: {},
          newValues: { userId, roleId, active: true },
        });
      }
    }

    if (diff.toAdd.length > 0 || diff.toDeactivate.length > 0) {
      await this.permissionCacheService.rebuildUserPermissionCache(userId);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.BULK_RELATIONSHIP_REPLACED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.USER_ROLE,
        recordId: userId,
        oldValues: { roleIds: currentIds },
        newValues: { roleIds: diff.incoming },
      });
    }
  }

  async getUserRolesImpact(
    userId: string,
    dto: UpdateUserRolesDto
  ): Promise<RelationshipImpactResponseDto> {
    const user = await this.findProfileOrThrow(userId);
    if (!user.active) {
      throw new NotFoundException(`User ${userId} not found or inactive`);
    }
    const currentRelations = await this.userRoleRepository.find({
      where: { user_id: userId, active: true },
    });
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.role_id),
      dto.roleIds,
      'role'
    );

    const activeRoles = diff.incoming.length
      ? await this.roleRepository.find({
          where: { id: In(diff.incoming), active: true },
        })
      : [];
    if (activeRoles.length !== diff.incoming.length) {
      const activeRoleIds = new Set(activeRoles.map((role) => role.id));
      const missingRoleId = diff.incoming.find((roleId) => !activeRoleIds.has(roleId));
      throw new NotFoundException(`Role ${missingRoleId} not found or inactive`);
    }

    return createRelationshipImpactResponse(
      diff,
      'user_role',
      'roles del usuario',
      (roleId) => [userId, roleId],
      'El cambio altera los roles efectivos del usuario y actualizará únicamente su caché de permisos.'
    );
  }

  async update(id: string, dto: UpdateUserDto): Promise<UserProfile> {
    const hasFirstName = dto.firstName !== undefined;
    const hasLastName = dto.lastName !== undefined;

    if (hasFirstName !== hasLastName) {
      throw new BadRequestException('firstName y lastName deben enviarse juntos');
    }

    if (!hasFirstName && !hasLastName) {
      throw new BadRequestException('Debe proporcionar datos para actualizar');
    }

    const firstName = dto.firstName?.trim();
    const lastName = dto.lastName?.trim();

    if (!firstName || !lastName) {
      throw new BadRequestException('firstName y lastName no pueden estar vacíos');
    }

    const user = await this.findProfileOrThrow(id);
    const oldValues = {
      full_name: user.full_name,
    };

    user.full_name = `${firstName} ${lastName}`;

    const context = this.auditContextService.getContext();
    this.auditEntityService.applyUpdateAudit(user, context);

    const updated = await this.userProfileRepository.save(user);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.UPDATE,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.USER_PROFILE,
      recordId: updated.id,
      oldValues,
      newValues: {
        full_name: updated.full_name,
      },
    });

    return updated;
  }

  async updateStatus(id: string, dto: UpdateUserStatusDto): Promise<UserProfile> {
    const user = await this.findProfileOrThrow(id);
    const previousStatus = user.active;

    if (previousStatus && !dto.status) {
      await this.authService.logoutAll(user.id);
    }

    user.active = dto.status;

    const context = this.auditContextService.getContext();
    this.auditEntityService.applyUpdateAudit(user, context);

    const updated = await this.userProfileRepository.save(user);
    const action = dto.status
      ? previousStatus
        ? AUDIT_ACTIONS.ACTIVATE
        : AUDIT_ACTIONS.REACTIVATE
      : AUDIT_ACTIONS.DEACTIVATE;

    await this.auditLogService.record({
      action,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.USER_PROFILE,
      recordId: updated.id,
      oldValues: {
        active: previousStatus,
      },
      newValues: {
        active: updated.active,
      },
    });

    return updated;
  }

  async getAccessTree(userId: string) {
    const snapshot = await this.treeSnapshotService.getOrBuild(userId, isTreeSnapshotPayload, () =>
      this.buildTreeSnapshot(userId)
    );

    if (snapshot.cacheHit) {
      await this.navigationService.recordMenuAccess(userId, snapshot.payload.menuAccessAudit);
    }

    const user = await this.findProfileOrThrow(userId);
    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
      },
      ...snapshot.payload.accessTree,
    };
  }

  private async buildTreeSnapshot(userId: string): Promise<TreeSnapshotPayload> {
    const menuSnapshot = await this.navigationService.getMenuSnapshotByUser(userId);
    const accessTree = await this.buildAccessTree(userId, menuSnapshot.menus);

    return {
      accessTree: {
        applications: accessTree.applications,
      },
      menus: menuSnapshot.menus,
      menuAccessAudit: menuSnapshot.auditContext,
    };
  }

  private async buildAccessTree(userId: string, menus: MenuResponseDto[]) {
    const user = await this.findProfileOrThrow(userId);

    const userRoles = await this.userRoleRepository.find({
      where: {
        user_id: userId,
        active: true,
      },
    });

    const roleIds = userRoles.map((relation) => relation.role_id);

    const roles = await this.roleRepository.find({
      where: roleIds.map((id) => ({
        id,
        active: true,
      })),
    });

    const roleModules = await this.roleModuleRepository.find({
      where: roleIds.map((roleId) => ({
        role_id: roleId,
        active: true,
      })),
    });

    const applicationIds = [...new Set(roleModules.map((relation) => relation.application_id))];

    const applications = await this.applicationRepository.find({
      where: applicationIds.map((id) => ({
        id,
        active: true,
      })),
    });

    const moduleIds = [...new Set(roleModules.map((relation) => relation.module_id))];

    const modules = await this.moduleRepository.find({
      where: moduleIds.map((id) => ({
        id,
        active: true,
      })),
    });

    const moduleResources = await this.moduleResourceRepository.find({
      where: moduleIds.map((moduleId) => ({
        module_id: moduleId,
        active: true,
      })),
    });

    const resourceIds = [...new Set(moduleResources.map((relation) => relation.resource_id))];

    const resources = await this.resourceRepository.find({
      where: resourceIds.map((id) => ({
        id,
        active: true,
      })),
    });

    const rolePermissions = await this.rolePermissionRepository.find({
      where: roleIds.map((roleId) => ({
        role_id: roleId,
        active: true,
      })),
    });

    const permissionIds = [
      ...new Set(rolePermissions.map((permission) => permission.permission_id)),
    ];

    const permissions = await this.permissionRepository.find({
      where: permissionIds.map((id) => ({
        id,
        active: true,
      })),
    });

    const menuItems = await this.menuItemRepository.find({
      where: {
        active: true,
      },
    });

    const menuPermissions = await this.menuPermissionRepository.find({
      where: {
        active: true,
      },
    });

    // =========================
    // LOOKUP MAPS
    // =========================

    const menuItemMap = new Map<string, MenuItemEntity>(menuItems.map((item) => [item.id, item]));

    const moduleResourceMap = new Map<string, string>(
      moduleResources.map((relation) => [relation.module_id, relation.resource_id])
    );

    const resourceMap = new Map<string, Resource>(
      resources.map((resource) => [resource.id, resource])
    );

    const permissionMap = new Map<string, Permission>(
      permissions.map((permission) => [permission.id, permission])
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
      },

      applications: applications.map((application) => {
        const applicationModules = roleModules.filter(
          (relation) => relation.application_id === application.id
        );

        return {
          id: application.id,
          code: application.code,
          name: application.name,
          description: application.description,

          roles: roles.map((role) => ({
            id: role.id,
            internalName: role.internal_name,
            externalName: role.external_name,
          })),

          modules: applicationModules.map((relation) => {
            const moduleEntity = modules.find((module) => module.id === relation.module_id);

            return {
              id: moduleEntity?.id,
              internalName: moduleEntity?.internal_name,
              externalName: moduleEntity?.external_name,

              resources: moduleResources
                .filter((resourceRelation) => resourceRelation.module_id === relation.module_id)
                .map((resourceRelation) => {
                  const resource = resources.find(
                    (item) => item.id === resourceRelation.resource_id
                  );

                  return {
                    id: resource?.id,
                    internalName: resource?.internal_name,
                    externalName: resource?.external_name,

                    permissions: rolePermissions
                      .filter(
                        (permissionRelation) =>
                          permissionRelation.resource_id === resourceRelation.resource_id
                      )
                      .map((permissionRelation) => {
                        const permission = permissions.find(
                          (item) => item.id === permissionRelation.permission_id
                        );

                        return {
                          id: permission?.id,
                          code: permission?.permission_code,
                          internalName: permission?.internal_name,
                          externalName: permission?.external_name,
                        };
                      }),
                  };
                }),
            };
          }),

          menus: menus.map((menu) => ({
            ...menu,

            items: menu.items.map((item) => {
              const itemPermissions = menuPermissions.filter(
                (permission) => permission.menuItemId === item.id
              );

              return {
                ...item,

                requiredPermissions: itemPermissions.map((itemPermission) => {
                  const permission = permissionMap.get(itemPermission.permissionId);

                  // Obtener el módulo asociado al menu item
                  const menuItemEntity = menuItemMap.get(item.id);

                  // Obtener el recurso asociado al módulo
                  const resourceId = menuItemEntity?.moduleId
                    ? moduleResourceMap.get(menuItemEntity.moduleId)
                    : undefined;

                  const resource = resourceId ? resourceMap.get(resourceId) : undefined;

                  return {
                    permission: {
                      id: permission?.id,
                      code: permission?.permission_code,
                      internalName: permission?.internal_name,
                      externalName: permission?.external_name,
                    },

                    resource: {
                      id: resource?.id,
                      internalName: resource?.internal_name,
                      externalName: resource?.external_name,
                    },
                  };
                }),
              };
            }),
          })),
        };
      }),
    };
  }

  async getMenuTree(userId: string) {
    const snapshot = await this.treeSnapshotService.getOrBuild(userId, isTreeSnapshotPayload, () =>
      this.buildTreeSnapshot(userId)
    );

    if (snapshot.cacheHit) {
      await this.navigationService.recordMenuAccess(userId, snapshot.payload.menuAccessAudit);
    }

    const user = await this.findProfileOrThrow(userId);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
      },
      menus: snapshot.payload.menus,
    };
  }

  async getSystemTree(userId: string) {
    const accessTree = await this.getAccessTree(userId);

    return {
      generatedAt: new Date().toISOString(),
      ...accessTree,
    };
  }
}
