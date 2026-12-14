import { NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { In } from 'typeorm';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { Resource } from '../resources/entities/resource.entity';
import { ModuleResource } from './entities/module-resource.entity';
import { Module } from './entities/module.entity';
import { ModulesService } from './modules.service';

describe('ModulesService relationship lifecycle', () => {
  let service: ModulesService;
  const moduleRepository = { findOne: jest.fn() };
  const moduleResourceRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const resourceRepository = {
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
    moduleRepository.findOne.mockResolvedValue({ id: 'module-id', active: true });
    moduleResourceRepository.save.mockImplementation((relation: ModuleResource) =>
      Promise.resolve(relation)
    );
    moduleResourceRepository.create.mockImplementation((data: Partial<ModuleResource>) =>
      Object.assign(new ModuleResource(), data)
    );
    const app: TestingModule = await Test.createTestingModule({
      providers: [
        ModulesService,
        { provide: getRepositoryToken(Module), useValue: moduleRepository },
        { provide: getRepositoryToken(ModuleResource), useValue: moduleResourceRepository },
        { provide: getRepositoryToken(Resource), useValue: resourceRepository },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: AuditLogService, useValue: auditLogService },
      ],
    }).compile();
    service = app.get(ModulesService);
  });

  it('returns assignment ids and names from the linked module and resources', async () => {
    const relation = Object.assign(new ModuleResource(), {
      id: 'relation-id',
      module_id: 'module-id',
      resource_id: 'resource-id',
      active: true,
    });
    const secondRelation = Object.assign(new ModuleResource(), {
      id: 'second-relation-id',
      module_id: 'module-id',
      resource_id: 'second-resource-id',
      active: false,
    });
    moduleRepository.findOne.mockResolvedValue({
      id: 'module-id',
      external_name: 'Administración',
    });
    moduleResourceRepository.find.mockResolvedValue([relation, secondRelation]);
    resourceRepository.find.mockResolvedValue([
      { id: 'second-resource-id', internal_name: 'ROLES', external_name: 'Roles' },
      { id: 'resource-id', internal_name: 'USERS', external_name: 'Usuarios' },
    ]);

    await expect(
      service.getModuleResources('module-id', { includeInactive: true })
    ).resolves.toEqual([
      {
        id: 'relation-id',
        module_id: 'module-id',
        resource_id: 'resource-id',
        active: true,
        module_name: 'Administración',
        resource_name: 'Usuarios',
      },
      {
        id: 'second-relation-id',
        module_id: 'module-id',
        resource_id: 'second-resource-id',
        active: false,
        module_name: 'Administración',
        resource_name: 'Roles',
      },
    ]);
    expect(moduleResourceRepository.find).toHaveBeenCalledWith({
      where: { module_id: 'module-id' },
    });
    expect(resourceRepository.find).toHaveBeenCalledWith({
      where: { id: In(['resource-id', 'second-resource-id']) },
    });
    expect(resourceRepository.find).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ active: false }, { module_id: 'module-id', active: false }],
    [{ includeInactive: true }, { module_id: 'module-id' }],
  ])('preserves module-resource status filters for %o', async (query, where) => {
    moduleResourceRepository.find.mockResolvedValue([]);

    await expect(service.getModuleResources('module-id', query)).resolves.toEqual([]);
    expect(moduleResourceRepository.find).toHaveBeenCalledWith({ where });
  });

  it('rejects a missing module before listing its resources', async () => {
    moduleRepository.findOne.mockResolvedValue(null);

    await expect(service.getModuleResources('missing-module')).rejects.toThrow(NotFoundException);
    expect(moduleResourceRepository.find).not.toHaveBeenCalled();
  });

  it('rejects an assignment with a missing resource', async () => {
    moduleResourceRepository.find.mockResolvedValue([
      Object.assign(new ModuleResource(), { resource_id: 'missing-resource' }),
    ]);
    resourceRepository.find.mockResolvedValue([]);

    await expect(service.getModuleResources('module-id')).rejects.toThrow(
      'Resource missing-resource not found'
    );
  });

  it('soft-deactivates only resources omitted from a replacement', async () => {
    const removed = Object.assign(new ModuleResource(), {
      id: 'removed-link',
      module_id: 'module-id',
      resource_id: 'removed-resource',
      active: true,
    });
    const retained = Object.assign(new ModuleResource(), {
      id: 'retained-link',
      module_id: 'module-id',
      resource_id: 'retained-resource',
      active: true,
    });
    moduleResourceRepository.find.mockResolvedValue([removed, retained]);
    resourceRepository.find.mockResolvedValue([{ id: 'retained-resource', active: true }]);

    await service.updateModuleResources('module-id', {
      resourceIds: ['retained-resource'],
    });

    expect(moduleResourceRepository.save).toHaveBeenCalledTimes(1);
    expect(moduleResourceRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: removed.id, active: false })
    );
    expect(retained.active).toBe(true);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'MODULE_RESOURCE_DEACTIVATED',
        recordId: removed.id,
      })
    );
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BULK_RELATIONSHIP_REPLACED' })
    );
  });

  it('previews impact without changing relationship state', async () => {
    const existing = Object.assign(new ModuleResource(), {
      id: 'existing-link',
      module_id: 'module-id',
      resource_id: 'old-resource',
      active: true,
    });
    moduleResourceRepository.find.mockResolvedValue([existing]);
    resourceRepository.find.mockResolvedValue([{ id: 'new-resource', active: true }]);

    await expect(
      service.getModuleResourcesImpact('module-id', {
        resourceIds: ['new-resource'],
      })
    ).resolves.toMatchObject({
      current: 1,
      incoming: 1,
      toAdd: 1,
      toKeep: 0,
      toDeactivate: 1,
    });
    expect(moduleResourceRepository.save).not.toHaveBeenCalled();
    expect(existing.active).toBe(true);
  });

  it('rejects impact requests with an inactive or missing resource', async () => {
    moduleResourceRepository.find.mockResolvedValue([]);
    resourceRepository.find.mockResolvedValue([]);

    await expect(
      service.getModuleResourcesImpact('module-id', {
        resourceIds: ['missing-resource'],
      })
    ).rejects.toThrow(NotFoundException);
    expect(moduleResourceRepository.save).not.toHaveBeenCalled();
  });
});
