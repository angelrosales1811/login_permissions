import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RequestContextService } from '../../common/context/request-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { SessionsController } from './sessions.controller';

describe('Session authorization', () => {
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const guard = new PermissionsGuard(
    new Reflector(),
    new RequestContextService(),
    audit as unknown as AuditLogService,
    { observeRbacDenial: jest.fn().mockResolvedValue(undefined) } as unknown as SecurityEventsService
  );

  function context(
    handler: (...args: never[]) => unknown,
    permissions: Record<string, Record<string, string[]>>
  ): ExecutionContext {
    return {
      getHandler: () => handler,
      getClass: () => SessionsController,
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 'user-id', permissions },
          originalUrl: '/api/v1/sessions',
          method: 'GET',
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('uses JWT authentication for the controller and permits personal sessions without IAM metadata', async () => {
    expect(Reflect.getMetadata('__guards__', SessionsController)).toContain(JwtAuthGuard);
    await expect(guard.canActivate(context(SessionsController.prototype.findMySessions, {})))
      .resolves.toBe(true);
  });

  it.each(['findAll', 'findActive', 'getStats', 'findOne'] as const)(
    '%s requires read permission on the dedicated application resource',
    async (method) => {
      const handler = SessionsController.prototype[method];
      await expect(guard.canActivate(context(handler, {
        app_aim: { resource_iam_user_sessions: ['444'] },
      }))).resolves.toBe(true);
      await expect(guard.canActivate(context(handler, {
        app_aim: { resource_iam_user_sessions: ['777'] },
      }))).resolves.toBe(true);
      await expect(guard.canActivate(context(handler, {
        app_aim: { resource_iam_users: ['777'] },
      }))).rejects.toBeInstanceOf(ForbiddenException);
      await expect(guard.canActivate(context(handler, {
        other_app: { resource_iam_user_sessions: ['777'] },
      }))).rejects.toBeInstanceOf(ForbiddenException);
    }
  );

  it('requires 777 for revocation and rejects read-only access', async () => {
    const handler = SessionsController.prototype.revoke;
    await expect(guard.canActivate(context(handler, {
      app_aim: { resource_iam_user_sessions: ['777'] },
    }))).resolves.toBe(true);
    await expect(guard.canActivate(context(handler, {
      app_aim: { resource_iam_user_sessions: ['444'] },
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
