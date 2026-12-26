import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuditLogService } from '../../common/services/audit-log.service';
import { LoginAttemptsService } from '../../common/services/login-attempts.service';
import { Application } from '../applications/entities/application.entity';
import { AuthService } from '../auth/auth.service';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { UserSession } from '../auth/entities/user-session.entity';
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

describe('Session permission on token refresh', () => {
  it('includes the dedicated resource from the permission cache in the renewed access token', async () => {
    const jwt = new JwtService({ secret: 'test-access-secret' });
    const oldToken = await jwt.signAsync({
      sub: 'user-id', uid: 'uid', email: 'test@example.invalid',
      sessionId: 'session-id', familyId: 'family-id', type: 'refresh',
    }, { secret: 'test-refresh-secret' });
    const cache = { find: jest.fn().mockResolvedValue([{
      application_id: 'app-id', resource_id: 'resource-id', permission_code: '444',
    }]) };
    const refresh = {
      findOne: jest.fn().mockResolvedValue({
        session_id: 'session-id', revoked: false, expires_at: new Date(Date.now() + 60000),
      }),
      save: jest.fn().mockImplementation(async (record) => ({ ...record, id: 'new-token-id' })),
    };
    const application = {
      find: jest.fn().mockResolvedValue([{ id: 'app-id', code: 'app_aim' }]),
      findOne: jest.fn().mockResolvedValue(null),
    };
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test-access-secret' })],
      providers: [
        AuthService,
        { provide: LoginAttemptsService, useValue: { record: jest.fn().mockResolvedValue(undefined) } },
        { provide: ConfigService, useValue: { getOrThrow: (key: string) => ({
          REFRESH_TOKEN_SECRET: 'test-refresh-secret',
          REFRESH_TOKEN_EXPIRES_IN: '1h',
        })[key] } },
        { provide: RolesService, useValue: { getUserRoles: jest.fn().mockResolvedValue([]) } },
        { provide: AuditLogService, useValue: { record: jest.fn().mockResolvedValue(undefined) } },
        { provide: PermissionCacheService, useValue: {} },
        { provide: NavigationService, useValue: {} },
        { provide: getRepositoryToken(UserSession), useValue: { findOne: jest.fn().mockResolvedValue({ id: 'session-id' }) } },
        { provide: getRepositoryToken(UserRole), useValue: {} },
        { provide: getRepositoryToken(Role), useValue: {} },
        { provide: getRepositoryToken(RolePermission), useValue: {} },
        { provide: getRepositoryToken(Permission), useValue: {} },
        { provide: getRepositoryToken(Resource), useValue: { find: jest.fn().mockResolvedValue([
          { id: 'resource-id', internal_name: 'resource_iam_user_sessions' },
        ]) } },
        { provide: getRepositoryToken(Application), useValue: application },
        { provide: getRepositoryToken(PermissionCache), useValue: cache },
        { provide: getRepositoryToken(RefreshToken), useValue: refresh },
        { provide: getRepositoryToken(UserProfile), useValue: {} },
      ],
    }).compile();

    try {
      const result = await module.get(AuthService).refresh({ refreshToken: oldToken });
      const payload = await jwt.verifyAsync<{ permissions: Record<string, Record<string, string[]>> }>(
        result.accessToken,
      );
      expect(cache.find).toHaveBeenCalledWith({ where: { user_id: 'user-id', active: true } });
      expect(payload.permissions).toEqual({ app_aim: { resource_iam_user_sessions: ['444'] } });
    } finally {
      await module.close();
    }
  });
});
