import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { ModuleResource } from '../modules/entities/module-resource.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionCacheService } from '../permissions/permission-cache.service';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';
import { RolesService } from './roles.service';

describe('RolesService relationship lifecycle', () => {
  let service: RolesService;
  const userRoleRepository = {};
  const roleRepository = { findOne: jest.fn() };
  const rolePermissionRepository = {};
  const permissionRepository = {};
  const resourceRepository = {};
  const moduleRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
  };
  const roleModuleRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const moduleResourceRepository = {};
  const permissionCacheService = { rebuildUsersByRole: jest.fn() };
  const auditContextService = { getContext: jest.fn() };
  const auditEntityService = {
    applyCreationAudit: jest.fn(),
    applyUpdateAudit: jest.fn(),
  };
  const auditLogService = { record: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    roleRepository.findOne.mockResolvedValue({ id: 'role-id', active: true });
    roleModuleRepository.save.mockImplementation((relation: RoleModule) =>
      Promise.resolve(relation)
    );
    roleModuleRepository.create.mockImplementation((data: Partial<RoleModule>) =>
      Object.assign(new RoleModule(), data)
    );
    const app: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        { provide: getRepositoryToken(RolePermission), useValue: rolePermissionRepository },
        { provide: getRepositoryToken(Permission), useValue: permissionRepository },
        { provide: getRepositoryToken(Resource), useValue: resourceRepository },
        { provide: getRepositoryToken(ModuleEntity), useValue: moduleRepository },
        { provide: getRepositoryToken(RoleModule), useValue: roleModuleRepository },
        { provide: getRepositoryToken(ModuleResource), useValue: moduleResourceRepository },
        { provide: PermissionCacheService, useValue: permissionCacheService },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: AuditLogService, useValue: auditLogService },
      ],
    }).compile();
    service = app.get(RolesService);
  });

  it('updates only removed role-module links in a replacement', async () => {
    const removed = Object.assign(new RoleModule(), {
      id: 'removed-link',
      role_id: 'role-id',
      module_id: 'removed-module',
      active: true,
    });
    const retained = Object.assign(new RoleModule(), {
      id: 'retained-link',
      role_id: 'role-id',
      module_id: 'retained-module',
      active: true,
    });
    roleModuleRepository.find.mockResolvedValue([removed, retained]);
    moduleRepository.find.mockResolvedValue([{ id: 'retained-module', active: true }]);

    await service.updateRoleModules('role-id', { moduleIds: ['retained-module'] });

    expect(roleModuleRepository.save).toHaveBeenCalledTimes(1);
    expect(roleModuleRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: removed.id, active: false })
    );
    expect(retained.active).toBe(true);
    expect(permissionCacheService.rebuildUsersByRole).toHaveBeenCalledWith('role-id');
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BULK_RELATIONSHIP_REPLACED' })
    );
  });

  it('reactivates an existing assignment rather than inserting another row', async () => {
    const relation = Object.assign(new RoleModule(), {
      id: 'existing-link',
      role_id: 'role-id',
      module_id: 'module-id',
      application_id: 'old-app',
      active: false,
    });
    moduleRepository.findOne.mockResolvedValue({
      id: 'module-id',
      application_id: 'current-app',
      active: true,
    });
    roleModuleRepository.findOne.mockResolvedValue(relation);

    await expect(
      service.assignRoleModule('role-id', { moduleId: 'module-id' })
    ).resolves.toMatchObject({
      id: relation.id,
      application_id: 'current-app',
      active: true,
    });
    expect(roleModuleRepository.create).not.toHaveBeenCalled();
    expect(roleModuleRepository.save).toHaveBeenCalledTimes(1);
    expect(permissionCacheService.rebuildUsersByRole).toHaveBeenCalledWith('role-id');
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ROLE_MODULE_REACTIVATED' })
    );
  });
});
