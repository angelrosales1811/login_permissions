import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from '../auth/auth.service';
import { UserSession } from '../auth/entities/user-session.entity';
import { RequestContextService } from '../../common/context/request-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { NavigationService } from '../navigation/navigation.service';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

describe('Session administration controllers', () => {
  let sessionsController: SessionsController;
  let usersController: UsersController;
  const sessionsService = {
    findByUser: jest.fn(),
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
        { provide: JwtAuthGuard, useValue: { canActivate: jest.fn() } },
        { provide: PermissionsGuard, useValue: { canActivate: jest.fn() } },
        { provide: RequestContextService, useValue: {} },
        { provide: AuditLogService, useValue: { record: jest.fn() } },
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

    await expect(sessionsController.revoke(sessionId)).resolves.toEqual(result);

    expect(sessionsService.findOne).toHaveBeenCalledWith(sessionId);
    expect(authService.logout).toHaveBeenCalledWith(userId, sessionId);
  });

  it('delegates user-wide session revocation to AuthService', async () => {
    const userId = 'user-id';
    const result = { success: true };
    authService.logoutAll.mockResolvedValue(result);

    await expect(usersController.revokeAllUserSessions(userId)).resolves.toEqual(result);

    expect(authService.logoutAll).toHaveBeenCalledWith(userId);
  });
});
