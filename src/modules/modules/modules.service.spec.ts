import { NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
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

  it('adds resource names to module-resource assignments', async () => {
    const relation = Object.assign(new ModuleResource(), {
      id: 'relation-id',
      module_id: 'module-id',
      resource_id: 'resource-id',
      active: true,
    });
    moduleResourceRepository.find.mockResolvedValue([relation]);
    resourceRepository.find.mockResolvedValue([
      {
        id: 'resource-id',
        internal_name: 'resource_iam_users',
        external_name: 'Usuarios',
      },
    ]);

    await expect(service.getModuleResources('module-id')).resolves.toEqual([
      {
        ...relation,
        internal_name: 'resource_iam_users',
        external_name: 'Usuarios',
      },
    ]);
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
