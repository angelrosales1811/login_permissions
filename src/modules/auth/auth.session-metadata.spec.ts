import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';
import { AuditLogService } from '../../common/services/audit-log.service';
import { Application } from '../applications/entities/application.entity';
import { NavigationService } from '../navigation/navigation.service';
import { PermissionCache } from '../permissions/entities/permission-cache.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionCacheService } from '../permissions/permission-cache.service';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { RolesService } from '../roles/roles.service';
import { UserProfile } from '../users/entities/user-profile.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { UserSession } from './entities/user-session.entity';

describe('Session metadata on authentication', () => {
  const profile = {
    id: 'profile-id',
    auth_user_id: 'auth-id',
    email: 'user@example.test',
    active: true,
  };
  const sessionRepository = {
    update: jest.fn().mockResolvedValue(undefined),
    save: jest.fn().mockResolvedValue({ id: 'session-id' }),
  };
  const request = {
    ip: '192.0.2.10',
    socket: { remoteAddress: '192.0.2.20' },
    get: jest.fn().mockReturnValue('test-browser'),
  } as unknown as Request;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['password', request, '192.0.2.10', 'test-browser'],
    ['google', request, '192.0.2.10', 'test-browser'],
    [
      'password',
      {
        ip: undefined,
        socket: { remoteAddress: '192.0.2.20' },
        get: () => undefined,
      } as unknown as Request,
      '192.0.2.20',
      undefined,
    ],
  ])('saves available client metadata for %s login', async (method, client, ip, userAgent) => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify(method === 'password' ? { user: { id: 'auth-id' } } : { id: 'auth-id' }),
          { status: 200 }
        )
      );
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthService,
        { provide: JwtService, useValue: { signAsync: jest.fn().mockResolvedValue('token') } },
        { provide: ConfigService, useValue: { getOrThrow: jest.fn().mockReturnValue('test') } },
        { provide: RolesService, useValue: { getUserRoles: jest.fn().mockResolvedValue([]) } },
        { provide: AuditLogService, useValue: { record: jest.fn().mockResolvedValue(undefined) } },
        { provide: PermissionCacheService, useValue: {} },
        { provide: NavigationService, useValue: {} },
        { provide: getRepositoryToken(UserSession), useValue: sessionRepository },
        { provide: getRepositoryToken(UserRole), useValue: {} },
        { provide: getRepositoryToken(Role), useValue: {} },
        { provide: getRepositoryToken(RolePermission), useValue: {} },
        { provide: getRepositoryToken(Permission), useValue: {} },
        {
          provide: getRepositoryToken(Resource),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: getRepositoryToken(Application),
          useValue: {
            find: jest.fn().mockResolvedValue([]),
            findOne: jest.fn().mockResolvedValue(null),
          },
        },
        {
          provide: getRepositoryToken(PermissionCache),
          useValue: {
            find: jest.fn().mockResolvedValue([{ application_id: 'a', resource_id: 'r' }]),
          },
        },
        {
          provide: getRepositoryToken(RefreshToken),
          useValue: {
            update: jest.fn().mockResolvedValue(undefined),
            save: jest.fn().mockResolvedValue({}),
          },
        },
        {
          provide: getRepositoryToken(UserProfile),
          useValue: { findOne: jest.fn().mockResolvedValue(profile) },
        },
      ],
    }).compile();

    try {
      const controller = module.get(AuthController);
      if (method === 'password') {
        await controller.login({ email: profile.email, password: 'password' }, client);
      } else {
        await controller.googleCallback({ accessToken: 'oauth-token' }, client);
      }

      expect(sessionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: profile.id,
          ip,
          user_agent: userAgent,
        })
      );
    } finally {
      await module.close();
    }
  });
});
