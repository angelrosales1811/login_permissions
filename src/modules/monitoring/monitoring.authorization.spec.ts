import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditLogEvent } from '../../common/interfaces/audit-log-event.interface';
import { AuditLogService } from '../../common/services/audit-log.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { RequestContextService } from '../../common/context/request-context.service';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { MonitoringController } from './monitoring.controller';

describe('Monitoring RBAC authorization', () => {
  const handler = () => undefined;

  function executionContext(permissions: Record<string, Record<string, string[]>>) {
    return {
      getHandler: () => handler,
      getClass: () => MonitoringController,
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            id: 'user-id',
            permissions,
          },
          originalUrl: '/api/v1/monitoring/dashboard',
          method: 'GET',
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('requires the dedicated Monitoring resource with read permission 444', async () => {
    const reflector = new Reflector();
    expect(reflector.get('permission', MonitoringController)).toEqual({
      application: 'app_aim',
      resource: 'resource_monitoring',
      permissionCode: '444',
    });

    const auditLogService = {
      record: jest.fn<Promise<void>, [AuditLogEvent]>().mockResolvedValue(undefined),
    };
    const guard = new PermissionsGuard(
      reflector,
      new RequestContextService(),
      auditLogService as unknown as AuditLogService,
      {
        observeRbacDenial: jest.fn().mockResolvedValue(undefined),
      } as unknown as SecurityEventsService
    );

    await expect(
      guard.canActivate(executionContext({ app_aim: { resource_monitoring: ['444'] } }))
    ).resolves.toBe(true);
  });

  it('rejects users who do not have Monitoring permission', async () => {
    const auditLogService = {
      record: jest.fn<Promise<void>, [AuditLogEvent]>().mockResolvedValue(undefined),
    };
    const guard = new PermissionsGuard(
      new Reflector(),
      new RequestContextService(),
      auditLogService as unknown as AuditLogService,
      {
        observeRbacDenial: jest.fn().mockResolvedValue(undefined),
      } as unknown as SecurityEventsService
    );

    await expect(
      guard.canActivate(executionContext({ app_aim: { resource_iam_navigation: ['777'] } }))
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(auditLogService.record.mock.calls[0][0]).toMatchObject({
      action: 'PERMISSION_DENIED',
      newValues: { resource: 'resource_monitoring' },
    });
  });
});
