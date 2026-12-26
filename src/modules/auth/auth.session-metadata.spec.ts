import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { validateSync } from 'class-validator';
import type { Request } from 'express';
import { AuditLogService } from '../../common/services/audit-log.service';
import { LoginAttemptsService } from '../../common/services/login-attempts.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { ClientIpService } from '../../common/services/client-ip.service';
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
import { GoogleCallbackDto } from './dto/google-callback.dto';
import { LoginDto } from './dto/login.dto';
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
  const applicationRepository = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
  };
  const attempts = { record: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const request = {
    ip: '192.0.2.10',
    socket: { remoteAddress: '192.0.2.10' },
    get: jest.fn().mockReturnValue('test-browser'),
  } as unknown as Request;

  beforeEach(() => {
    jest.clearAllMocks();
    applicationRepository.findOne.mockImplementation(
      ({ where }: { where: { code: string; active: boolean } }) =>
        Promise.resolve(
          where.active && where.code === 'app_aim'
            ? { id: 'app-id' }
            : where.active && where.code === 'app_school_portfolio'
              ? { id: 'school-id' }
              : null
        )
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['password', request, '192.0.2.10', 'test-browser', 'app_aim', 'app-id', 'direct'],
    [
      'google',
      request,
      '192.0.2.10',
      'test-browser',
      'app_school_portfolio',
      'school-id',
      'direct',
    ],
    [
      'password',
      {
        ip: undefined,
        socket: { remoteAddress: '192.0.2.20' },
        get: () => undefined,
      } as unknown as Request,
      '192.0.2.20',
      undefined,
      'app_aim',
      'app-id',
      'direct',
    ],
    [
      'password',
      {
        headers: { 'x-forwarded-for': '203.0.113.25' },
        socket: { remoteAddress: '127.0.0.1' },
        get: () => 'test-browser',
      } as unknown as Request,
      '203.0.113.25',
      'test-browser',
      'app_aim',
      'app-id',
      'vercel',
    ],
  ])(
    'saves available client metadata for %s login',
    async (method, client, ip, userAgent, applicationCode, applicationId, source) => {
      jest
        .spyOn(global, 'fetch')
        .mockImplementation(() =>
          Promise.resolve(
            new Response(
              JSON.stringify(
                method === 'password' ? { user: { id: 'auth-id' } } : { id: 'auth-id' }
              ),
              { status: 200 }
            )
          )
        );
      const module = await Test.createTestingModule({
        controllers: [AuthController],
        providers: [
          AuthService,
          ClientIpService,
          { provide: LoginAttemptsService, useValue: attempts },
          {
            provide: SecurityEventsService,
            useValue: { recordUnknown: jest.fn().mockResolvedValue(undefined) },
          },
          { provide: JwtService, useValue: { signAsync: jest.fn().mockResolvedValue('token') } },
          {
            provide: ConfigService,
            useValue: {
              getOrThrow: jest.fn().mockReturnValue('test'),
              get: (name: string) =>
                name === 'CLIENT_IP_SOURCE' ? source : name === 'VERCEL' ? '1' : undefined,
            },
          },
          { provide: RolesService, useValue: { getUserRoles: jest.fn().mockResolvedValue([]) } },
          {
            provide: AuditLogService,
            useValue: audit,
          },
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
            useValue: applicationRepository,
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
          await controller.login(
            { email: profile.email, password: 'password', applicationCode },
            client
          );
        } else {
          await controller.googleCallback({ accessToken: 'oauth-token', applicationCode }, client);
        }

        expect(sessionRepository.save).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: profile.id,
            application_id: applicationId,
            ip,
            user_agent: userAgent,
          })
        );
        expect(applicationRepository.findOne).toHaveBeenCalledWith({
          where: { code: applicationCode, active: true },
        });
        expect(attempts.record).toHaveBeenCalledWith(
          expect.objectContaining({
            method: method === 'password' ? 'PASSWORD' : 'GOOGLE',
            applicationCode,
            authUserId: 'auth-id',
            ip,
            success: true,
          })
        );

        audit.record.mockRejectedValueOnce(new Error('audit unavailable'));
        applicationRepository.findOne.mockImplementation(
          ({ where }: { where: { code: string } }) => {
            if (where.code === 'IAM') throw new Error('audit-only lookup unavailable');
            return Promise.resolve({ id: applicationId });
          }
        );
        const successfulLogin =
          method === 'password'
            ? controller.login(
                { email: profile.email, password: 'password', applicationCode },
                client
              )
            : controller.googleCallback({ accessToken: 'oauth-token', applicationCode }, client);
        await expect(successfulLogin).resolves.toBeDefined();

        jest.clearAllMocks();
        applicationRepository.findOne.mockResolvedValue(null);
        const request =
          method === 'password'
            ? controller.login(
                { email: profile.email, password: 'password', applicationCode: 'unknown' },
                client
              )
            : controller.googleCallback(
                { accessToken: 'oauth-token', applicationCode: 'unknown' },
                client
              );

        await expect(request).rejects.toThrow('La aplicación no existe o está inactiva');
        expect(sessionRepository.save).not.toHaveBeenCalled();
        expect(sessionRepository.update).not.toHaveBeenCalled();
      } finally {
        await module.close();
      }
    }
  );

  it.each(['password', 'google'])(
    'records a failed %s authentication without a token',
    async (method) => {
      jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }));
      const service = new AuthService(
        {} as JwtService,
        { getOrThrow: () => 'test' } as unknown as ConfigService,
        {} as RolesService,
        audit as unknown as AuditLogService,
        attempts as unknown as LoginAttemptsService,
        {} as PermissionCacheService,
        {} as NavigationService,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never
      );
      if (method === 'password') {
        await expect(
          service.login({ email: profile.email, password: 'password', applicationCode: 'app_aim' })
        ).rejects.toThrow('Credenciales inválidas');
      } else {
        await expect(service.googleCallback('sensitive-token', 'app_aim')).rejects.toThrow(
          'Token OAuth inválido'
        );
      }
      expect(attempts.record).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          method: method === 'password' ? 'PASSWORD' : 'GOOGLE',
          failureReason: method === 'password' ? 'INVALID_CREDENTIALS' : 'OAUTH_PROVIDER_ERROR',
        })
      );
      expect(JSON.stringify(attempts.record.mock.calls)).not.toContain('sensitive-token');
      expect(JSON.stringify(attempts.record.mock.calls)).not.toContain('password');
    }
  );

  it('requires a nonempty application code in both authentication DTOs', () => {
    for (const dto of [
      Object.assign(new LoginDto(), { email: profile.email, password: 'password' }),
      Object.assign(new GoogleCallbackDto(), { accessToken: 'token' }),
    ]) {
      expect(validateSync(dto).some((error) => error.property === 'applicationCode')).toBe(true);
      dto.applicationCode = 'app_aim';
      expect(validateSync(dto).some((error) => error.property === 'applicationCode')).toBe(false);
    }
  });
});
