import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { Resource } from '../resources/entities/resource.entity';
import { ModuleResource } from './entities/module-resource.entity';
import { Module } from './entities/module.entity';

import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CreateModuleDto } from './dto/create-module.dto';
import { UpdateModuleDto } from './dto/update-module.dto';

import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';

import { AUDIT_ACTIONS } from '../../common/constants/audit-actions.constant';
import { AUDIT_ENTITIES } from '../../common/constants/audit-entities.constant';
import { AuditLogService } from '../../common/services/audit-log.service';
import { AssignModuleResourceDto } from './dto/assign-module-resource.dto';
import { UpdateModuleResourcesDto } from './dto/update-module-resources.dto';
import {
  calculateRelationshipDiff,
  createRelationshipImpactResponse,
} from '../../common/utils/relationship-diff.util';
import { RelationshipImpactResponseDto } from '../../common/dto/relationship-impact.dto';

type ModuleResourceWithNames = ModuleResource & {
  module_name: string;
  resource_name: string;
};

@Injectable()
export class ModulesService {
  constructor(
    @InjectRepository(Module)
    private readonly moduleRepository: Repository<Module>,

    @InjectRepository(ModuleResource)
    private readonly moduleResourceRepository: Repository<ModuleResource>,

    @InjectRepository(Resource)
    private readonly resourceRepository: Repository<Resource>,

    private readonly auditContextService: AuditContextService,

    private readonly auditEntityService: AuditEntityService,

    private readonly auditLogService: AuditLogService
  ) {}

  private async validateModuleCanBeDisabled(moduleId: string): Promise<void> {
    const activeRelations = await this.moduleResourceRepository.find({
      where: {
        module_id: moduleId,
        active: true,
      },
    });

    if (!activeRelations.length) {
      return;
    }

    const resourceIds = activeRelations.map((relation) => relation.resource_id);

    const activeResources = await this.resourceRepository
      .createQueryBuilder('resource')
      .where('resource.id IN (:...ids)', {
        ids: resourceIds,
      })
      .andWhere('resource.active = true')
      .getCount();

    if (activeResources > 0) {
      throw new BadRequestException(
        'No es posible desactivar el módulo porque tiene recursos activos asociados'
      );
    }
  }

  async create(dto: CreateModuleDto): Promise<Module> {
    const exists = await this.moduleRepository.findOne({
      where: {
        internal_name: dto.internal_name,
        application_id: dto.application_id,
      },
    });

    if (exists) {
      throw new ConflictException('El módulo ya existe');
    }

    const module = this.moduleRepository.create({
      ...dto,
      active: true,
    });

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyCreationAudit(module, context);

    const saved = await this.moduleRepository.save(module);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.CREATE,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.MODULE,
      recordId: saved.id,
      applicationId: saved.application_id,
      newValues: { ...saved },
    });

    return saved;
  }

  async findAll(query?: CatalogFilterDto): Promise<Module[]> {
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

    return this.moduleRepository.find({
      where,
      order: {
        internal_name: 'ASC',
      },
    });
  }

  async findOne(id: string): Promise<Module> {
    const module = await this.moduleRepository.findOne({
      where: { id },
    });

    if (!module) {
      throw new NotFoundException('Módulo no encontrado');
    }

    return module;
  }

  private async findActiveModuleOrThrow(id: string): Promise<Module> {
    const module = await this.findOne(id);
    if (!module.active) {
      throw new NotFoundException(`Module ${id} not found or inactive`);
    }
    return module;
  }

  async update(id: string, dto: UpdateModuleDto): Promise<Module> {
    const module = await this.findOne(id);
    const oldValues = {
      ...module,
    };

    module.internal_name = dto.internal_name ?? module.internal_name;

    module.external_name = dto.external_name ?? module.external_name;

    module.route = dto.route ?? module.route;

    module.icon = dto.icon ?? module.icon;

    module.display_order = dto.display_order ?? module.display_order;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(module, context);

    const updated = await this.moduleRepository.save(module);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.UPDATE,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.MODULE,
      recordId: updated.id,
      applicationId: updated.id,
      oldValues,
      newValues: { ...updated },
    });

    return updated;
  }

  async updateStatus(id: string, active: boolean): Promise<Module> {
    const module = await this.findOne(id);
    const previousActive = module.active;

    const oldValues = {
      ...module,
    };

    if (!active) {
      await this.validateModuleCanBeDisabled(id);
    }

    module.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(module, context);

    const updated = await this.moduleRepository.save(module);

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
      entityName: AUDIT_ENTITIES.MODULE,
      recordId: updated.id,
      applicationId: updated.id,
      oldValues,
      newValues: { ...updated },
    });

    return updated;
  }

  async getModuleResources(
    moduleId: string,
    query?: CatalogFilterDto
  ): Promise<ModuleResourceWithNames[]> {
    const module = await this.findOne(moduleId);

    const where: {
      module_id: string;
      active?: boolean;
    } = {
      module_id: moduleId,
    };

    if (!query?.includeInactive) {
      where.active = query?.active !== undefined ? query.active : true;
    }

    const assignments = await this.moduleResourceRepository.find({
      where,
    });
    if (!assignments.length) {
      return [];
    }

    const resources = await this.resourceRepository.find({
      where: { id: In([...new Set(assignments.map((assignment) => assignment.resource_id))]) },
    });
    const resourcesById = new Map(resources.map((resource) => [resource.id, resource]));

    return assignments.map((assignment) => {
      const resource = resourcesById.get(assignment.resource_id);
      if (!resource) {
        throw new NotFoundException(`Resource ${assignment.resource_id} not found`);
      }

      return {
        ...assignment,
        module_name: module.external_name,
        resource_name: resource.external_name,
      };
    });
  }

  async assignModuleResource(
    moduleId: string,
    dto: AssignModuleResourceDto
  ): Promise<ModuleResource> {
    await this.findActiveModuleOrThrow(moduleId);

    const resource = await this.resourceRepository.findOne({
      where: {
        id: dto.resourceId,
        active: true,
      },
    });

    if (!resource) {
      throw new NotFoundException(`Resource ${dto.resourceId} not found`);
    }

    const existing = await this.moduleResourceRepository.findOne({
      where: {
        module_id: moduleId,
        resource_id: dto.resourceId,
      },
    });

    const context = this.auditContextService.getContext();

    if (existing) {
      if (existing.active) {
        return existing;
      }

      existing.active = true;

      this.auditEntityService.applyUpdateAudit(existing, context);

      const saved = await this.moduleResourceRepository.save(existing);

      await this.auditLogService.record({
        action: AUDIT_ACTIONS.MODULE_RESOURCE_REACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.MODULE_RESOURCE,
        recordId: saved.id,
        oldValues: {
          moduleId,
          resourceId: dto.resourceId,
          active: false,
        },
        newValues: {
          moduleId,
          resourceId: dto.resourceId,
          active: true,
        },
      });

      return saved;
    }

    const relation = this.moduleResourceRepository.create({
      module_id: moduleId,
      resource_id: dto.resourceId,
      active: true,
    });

    this.auditEntityService.applyCreationAudit(relation, context);

    const saved = await this.moduleResourceRepository.save(relation);

    await this.auditLogService.record({
      action: AUDIT_ACTIONS.MODULE_RESOURCE_ASSIGNED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.MODULE_RESOURCE,
      recordId: saved.id,
      oldValues: {},
      newValues: {
        moduleId,
        resourceId: dto.resourceId,
        active: true,
      },
    });

    return saved;
  }

  async updateModuleResourceStatus(
    moduleId: string,
    resourceId: string,
    active: boolean
  ): Promise<ModuleResource> {
    const relation = await this.moduleResourceRepository.findOne({
      where: {
        module_id: moduleId,
        resource_id: resourceId,
      },
    });

    if (!relation) {
      throw new NotFoundException('ModuleResource relation not found');
    }

    const previousStatus = relation.active;
    if (previousStatus === active) {
      return relation;
    }

    if (active) {
      const [module, resource] = await Promise.all([
        this.moduleRepository.findOne({ where: { id: moduleId, active: true } }),
        this.resourceRepository.findOne({ where: { id: resourceId, active: true } }),
      ]);
      if (!module || !resource) {
        throw new NotFoundException('Module or resource not found or inactive');
      }
    }

    relation.active = active;

    const context = this.auditContextService.getContext();

    this.auditEntityService.applyUpdateAudit(relation, context);

    const updated = await this.moduleResourceRepository.save(relation);

    await this.auditLogService.record({
      action: active
        ? AUDIT_ACTIONS.MODULE_RESOURCE_REACTIVATED
        : AUDIT_ACTIONS.MODULE_RESOURCE_DEACTIVATED,
      moduleName: 'IAM',
      entityName: AUDIT_ENTITIES.MODULE_RESOURCE,
      recordId: updated.id,
      oldValues: {
        moduleId,
        resourceId,
        active: previousStatus,
      },
      newValues: {
        moduleId,
        resourceId,
        active,
      },
    });

    return updated;
  }

  async updateModuleResources(moduleId: string, dto: UpdateModuleResourcesDto): Promise<void> {
    await this.findActiveModuleOrThrow(moduleId);
    const allRelations = await this.moduleResourceRepository.find({
      where: { module_id: moduleId },
    });
    const currentRelations = allRelations.filter((relation) => relation.active);
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.resource_id),
      dto.resourceIds,
      'resource'
    );
    const resources = diff.incoming.length
      ? await this.resourceRepository.find({
          where: { id: In(diff.incoming), active: true },
        })
      : [];
    if (resources.length !== diff.incoming.length) {
      const activeResourceIds = new Set(resources.map((resource) => resource.id));
      const missingResourceId = diff.incoming.find(
        (resourceId) => !activeResourceIds.has(resourceId)
      );
      throw new NotFoundException(`Resource ${missingResourceId} not found or inactive`);
    }

    const relationByResourceId = new Map(
      allRelations.map((relation) => [relation.resource_id, relation])
    );
    const context = this.auditContextService.getContext();
    for (const resourceId of diff.toDeactivate) {
      const relation = relationByResourceId.get(resourceId);
      if (!relation) {
        throw new Error(`Missing module-resource relation for resource ${resourceId}`);
      }
      const oldValues = { moduleId, resourceId, active: relation.active };
      relation.active = false;
      this.auditEntityService.applyUpdateAudit(relation, context);
      const saved = await this.moduleResourceRepository.save(relation);
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.MODULE_RESOURCE_DEACTIVATED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.MODULE_RESOURCE,
        recordId: saved.id,
        oldValues,
        newValues: { moduleId, resourceId, active: false },
      });
    }

    for (const resourceId of diff.toAdd) {
      const existing = relationByResourceId.get(resourceId);
      if (existing) {
        const oldValues = { moduleId, resourceId, active: existing.active };
        existing.active = true;
        this.auditEntityService.applyUpdateAudit(existing, context);
        const saved = await this.moduleResourceRepository.save(existing);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.MODULE_RESOURCE_REACTIVATED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.MODULE_RESOURCE,
          recordId: saved.id,
          oldValues,
          newValues: { moduleId, resourceId, active: true },
        });
      } else {
        const relation = this.moduleResourceRepository.create({
          module_id: moduleId,
          resource_id: resourceId,
          active: true,
        });
        this.auditEntityService.applyCreationAudit(relation, context);
        const saved = await this.moduleResourceRepository.save(relation);
        await this.auditLogService.record({
          action: AUDIT_ACTIONS.MODULE_RESOURCE_ASSIGNED,
          moduleName: 'IAM',
          entityName: AUDIT_ENTITIES.MODULE_RESOURCE,
          recordId: saved.id,
          oldValues: {},
          newValues: { moduleId, resourceId, active: true },
        });
      }
    }

    if (diff.toAdd.length > 0 || diff.toDeactivate.length > 0) {
      await this.auditLogService.record({
        action: AUDIT_ACTIONS.BULK_RELATIONSHIP_REPLACED,
        moduleName: 'IAM',
        entityName: AUDIT_ENTITIES.MODULE_RESOURCE,
        recordId: moduleId,
        oldValues: { resourceIds: currentRelations.map((relation) => relation.resource_id) },
        newValues: { resourceIds: diff.incoming },
      });
    }
  }

  async getModuleResourcesImpact(
    moduleId: string,
    dto: UpdateModuleResourcesDto
  ): Promise<RelationshipImpactResponseDto> {
    await this.findActiveModuleOrThrow(moduleId);
    const currentRelations = await this.moduleResourceRepository.find({
      where: { module_id: moduleId, active: true },
    });
    const diff = calculateRelationshipDiff(
      currentRelations.map((relation) => relation.resource_id),
      dto.resourceIds,
      'resource'
    );
    const resources = diff.incoming.length
      ? await this.resourceRepository.find({
          where: { id: In(diff.incoming), active: true },
        })
      : [];
    if (resources.length !== diff.incoming.length) {
      const activeResourceIds = new Set(resources.map((resource) => resource.id));
      const missingResourceId = diff.incoming.find(
        (resourceId) => !activeResourceIds.has(resourceId)
      );
      throw new NotFoundException(`Resource ${missingResourceId} not found or inactive`);
    }

    return createRelationshipImpactResponse(
      diff,
      'module_resource',
      'recursos del módulo',
      (resourceId) => [moduleId, resourceId],
      'El cambio puede afectar permisos efectivos y diagramas de autorización.'
    );
  }
}
