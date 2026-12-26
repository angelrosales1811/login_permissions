import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from '../auth/auth.service';
import { UserSession } from '../auth/entities/user-session.entity';
import { RequestContextService } from '../../common/context/request-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { ClientIpService } from '../../common/services/client-ip.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { NavigationService } from '../navigation/navigation.service';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { SystemTreeTxtExporterService } from '../users/services/system-tree-txt-exporter.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';
import { AuthUser } from '../auth/interfaces/auth-user.interface';

describe('Session administration controllers', () => {
  let sessionsController: SessionsController;
  let usersController: UsersController;
  const sessionsService = {
    findByUser: jest.fn(),
    findOwn: jest.fn(),
    findOne: jest.fn(),
  };
  const authService = {
    logout: jest.fn(),
    logoutAll: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const app: TestingModule = await Test.createTestingModule({
      controllers: [SessionsController, UsersController],
      providers: [
        { provide: SessionsService, useValue: sessionsService },
        { provide: AuthService, useValue: authService },
        { provide: UsersService, useValue: {} },
        { provide: NavigationService, useValue: {} },
        { provide: SystemTreeTxtExporterService, useValue: {} },
        { provide: JwtAuthGuard, useValue: { canActivate: jest.fn() } },
        { provide: PermissionsGuard, useValue: { canActivate: jest.fn() } },
        { provide: RequestContextService, useValue: {} },
        { provide: AuditLogService, useValue: { record: jest.fn() } },
        { provide: ClientIpService, useValue: { resolve: () => null } },
        { provide: SecurityEventsService, useValue: {} },
      ],
    }).compile();

    sessionsController = app.get<SessionsController>(SessionsController);
    usersController = app.get<UsersController>(UsersController);
  });

  it('delegates individual session revocation to AuthService', async () => {
    const sessionId = 'session-id';
    const userId = 'user-id';
    const session = Object.assign(new UserSession(), {
      id: sessionId,
      user_id: userId,
      login_at: new Date(),
      active: true,
    });
    const result = { success: true };

    sessionsService.findOne.mockResolvedValue(session);
    authService.logout.mockResolvedValue(result);

    await expect(sessionsController.revoke(sessionId, { sessionId: 'other-session' } as AuthUser)).resolves.toEqual(result);

    expect(sessionsService.findOne).toHaveBeenCalledWith(sessionId);
    expect(authService.logout).toHaveBeenCalledWith(userId, sessionId);
  });

  it('rejects revocation of the current session, including uppercase UUIDs', async () => {
    const id = '28777567-a66f-491f-ab91-2ae018abbc18';
    await expect(
      sessionsController.revoke(id.toUpperCase(), { sessionId: id } as AuthUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(sessionsService.findOne).not.toHaveBeenCalled();
    expect(authService.logout).not.toHaveBeenCalled();
  });

  it('rejects revocation when the current session cannot be identified', async () => {
    await expect(sessionsController.revoke('session-id', {} as AuthUser))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(sessionsService.findOne).not.toHaveBeenCalled();
  });

  it('passes only the authenticated user id to the personal session lookup', () => {
    sessionsController.findMySessions({ id: 'current-user' } as AuthUser, {});
    expect(sessionsService.findOwn).toHaveBeenCalledWith('current-user', {});
  });

  it('delegates user-wide session revocation to AuthService', async () => {
    const userId = 'user-id';
    const result = { success: true };
    authService.logoutAll.mockResolvedValue(result);

    await expect(usersController.revokeAllUserSessions(userId)).resolves.toEqual(result);

    expect(authService.logoutAll).toHaveBeenCalledWith(userId);
  });
});
