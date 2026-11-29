import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { Application } from '../applications/entities/application.entity';
import { AuthService } from '../auth/auth.service';
import { MenuItemEntity } from '../navigation/entities/menu-item.entity';
import { MenuPermissionEntity } from '../navigation/entities/menu-permission.entity';
import { NavigationService } from '../navigation/navigation.service';
import { ModuleResource } from '../modules/entities/module-resource.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionCacheService } from '../permissions/permission-cache.service';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { UserProfile } from './entities/user-profile.entity';
import { UsersService } from './users.service';

describe('UsersService individual lifecycle', () => {
  let service: UsersService;
  const userProfileRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const userRoleRepository = {
    find: jest.fn(),
  };
  const auditContextService = {
    getContext: jest.fn(),
  };
  const auditEntityService = {
    applyUpdateAudit: jest.fn(),
  };
  const auditLogService = {
    record: jest.fn(),
  };
  const authService = {
    logoutAll: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    userProfileRepository.save.mockImplementation((user: UserProfile) => Promise.resolve(user));

    const repositoryEntities = [
      Role,
      RoleModule,
      ModuleResource,
      RolePermission,
      MenuItemEntity,
      MenuPermissionEntity,
      Application,
      ModuleEntity,
      Resource,
      Permission,
    ];

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(UserProfile), useValue: userProfileRepository },
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        ...repositoryEntities.map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: {},
        })),
        { provide: PermissionCacheService, useValue: {} },
        { provide: AuditContextService, useValue: auditContextService },
        { provide: AuditEntityService, useValue: auditEntityService },
        { provide: NavigationService, useValue: {} },
        { provide: AuditLogService, useValue: auditLogService },
        { provide: AuthService, useValue: authService },
      ],
    }).compile();

    service = app.get(UsersService);
  });

  it('returns the profile with its active role assignments', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      auth_user_id: 'identity-id',
      email: 'user@example.com',
      active: true,
    });
    const roles = [
      Object.assign(new UserRole(), {
        id: 'assignment-id',
        user_id: user.id,
        role_id: 'role-id',
        active: true,
      }),
    ];
    userProfileRepository.findOne.mockResolvedValue(user);
    userRoleRepository.find.mockResolvedValue(roles);

    await expect(service.findOne(user.id)).resolves.toEqual({
      ...user,
      roles,
    });

    expect(userRoleRepository.find).toHaveBeenCalledWith({
      where: {
        user_id: user.id,
        active: true,
      },
    });
  });

  it('updates the stored full name without changing identity-provider fields', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      auth_user_id: 'identity-id',
      email: 'user@example.com',
      full_name: 'Old Name',
      active: true,
    });
    userProfileRepository.findOne.mockResolvedValue(user);

    await service.update(user.id, {
      firstName: 'Miguel Angel',
      lastName: 'Rosales Jimenez',
    });

    expect(userProfileRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: user.id,
        auth_user_id: user.auth_user_id,
        email: user.email,
        full_name: 'Miguel Angel Rosales Jimenez',
      })
    );
    expect(auditLogService.record).toHaveBeenCalled();
  });

  it('revokes active sessions through AuthService when deactivating a user', async () => {
    const user = Object.assign(new UserProfile(), {
      id: 'user-id',
      auth_user_id: 'identity-id',
      email: 'user@example.com',
      active: true,
    });
    userProfileRepository.findOne.mockResolvedValue(user);

    await service.updateStatus(user.id, { status: false });

    expect(authService.logoutAll).toHaveBeenCalledWith(user.id);
    expect(userProfileRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: user.id,
        active: false,
      })
    );
  });
});
