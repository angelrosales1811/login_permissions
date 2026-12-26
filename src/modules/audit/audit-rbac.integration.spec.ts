import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Repository } from 'typeorm';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { RequestContextService } from '../../common/context/request-context.service';
import { IAM_APPLICATION_ID } from '../../common/constants/iam-application.constant';
import { AuditLog } from './entities/audit-log.entity';
import { AuditService } from './audit.service';
import { UserAccessLog } from './entities/user-access-log.entity';
import { AUDIT_ACTIONS } from '../../common/constants/audit-actions.constant';
import { AUDIT_ENTITIES } from '../../common/constants/audit-entities.constant';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { AuditController } from './audit.controller';

const actionCases = [
  { action: AUDIT_ACTIONS.CREATE, entity: AUDIT_ENTITIES.APPLICATION, expected: 'CREATE' },
  { action: AUDIT_ACTIONS.UPDATE, entity: AUDIT_ENTITIES.ROLE, expected: 'UPDATE' },
  { action: AUDIT_ACTIONS.ACTIVATE, entity: AUDIT_ENTITIES.ROLE, expected: 'ACTIVATE' },
  { action: AUDIT_ACTIONS.DEACTIVATE, entity: AUDIT_ENTITIES.ROLE, expected: 'DEACTIVATE' },
  { action: AUDIT_ACTIONS.CREATE_MENU, entity: AUDIT_ENTITIES.MENU, expected: 'CREATE' },
  { action: AUDIT_ACTIONS.UPDATE_MENU, entity: AUDIT_ENTITIES.MENU, expected: 'UPDATE' },
  { action: AUDIT_ACTIONS.DEACTIVATE_MENU, entity: AUDIT_ENTITIES.MENU, expected: 'DEACTIVATE' },
  { action: AUDIT_ACTIONS.REACTIVATE_MENU, entity: AUDIT_ENTITIES.MENU, expected: 'ACTIVATE' },
  { action: AUDIT_ACTIONS.CREATE_MENU_ITEM, entity: AUDIT_ENTITIES.MENU_ITEM, expected: 'CREATE' },
  { action: AUDIT_ACTIONS.UPDATE_MENU_ITEM, entity: AUDIT_ENTITIES.MENU_ITEM, expected: 'UPDATE' },
  {
    action: AUDIT_ACTIONS.DEACTIVATE_MENU_ITEM,
    entity: AUDIT_ENTITIES.MENU_ITEM,
    expected: 'DEACTIVATE',
  },
  {
    action: AUDIT_ACTIONS.GOOGLE_REGISTER,
    entity: AUDIT_ENTITIES.USER_PROFILE,
    expected: 'CREATE',
  },
  {
    action: AUDIT_ACTIONS.USER_ROLE_ASSIGNED,
    entity: AUDIT_ENTITIES.USER_ROLE,
    expected: 'ASSIGN_ROLE',
  },
  {
    action: AUDIT_ACTIONS.USER_ROLE_DEACTIVATED,
    entity: AUDIT_ENTITIES.USER_ROLE,
    expected: 'REMOVE_ROLE',
  },
  {
    action: AUDIT_ACTIONS.ROLE_MODULE_ASSIGNED,
    entity: AUDIT_ENTITIES.ROLE_MODULE,
    expected: 'ASSIGN_MODULE',
  },
  {
    action: AUDIT_ACTIONS.ROLE_MODULE_DEACTIVATED,
    entity: AUDIT_ENTITIES.ROLE_MODULE,
    expected: 'REMOVE_MODULE',
  },
  {
    action: AUDIT_ACTIONS.MODULE_RESOURCE_ASSIGNED,
    entity: AUDIT_ENTITIES.MODULE_RESOURCE,
    expected: 'ASSIGN_RESOURCE',
  },
  {
    action: AUDIT_ACTIONS.MODULE_RESOURCE_DEACTIVATED,
    entity: AUDIT_ENTITIES.MODULE_RESOURCE,
    expected: 'REMOVE_RESOURCE',
  },
  {
    action: AUDIT_ACTIONS.ROLE_PERMISSION_ASSIGNED,
    entity: AUDIT_ENTITIES.ROLE_PERMISSION,
    expected: 'ASSIGN_PERMISSION',
  },
  {
    action: AUDIT_ACTIONS.ROLE_PERMISSION_DEACTIVATED,
    entity: AUDIT_ENTITIES.ROLE_PERMISSION,
    expected: 'REMOVE_PERMISSION',
  },
  {
    action: AUDIT_ACTIONS.MENU_PERMISSION_ASSIGNED,
    entity: AUDIT_ENTITIES.MENU_PERMISSION,
    expected: 'ASSIGN_MENU',
  },
  {
    action: AUDIT_ACTIONS.MENU_PERMISSION_DEACTIVATED,
    entity: AUDIT_ENTITIES.MENU_PERMISSION,
    expected: 'REMOVE_MENU',
  },
  {
    action: AUDIT_ACTIONS.ROLE_MENU_ASSIGNED,
    entity: AUDIT_ENTITIES.ROLE_MENU,
    expected: 'ROLE_MENU_ASSIGNED',
  },
  {
    action: AUDIT_ACTIONS.ROLE_MENU_DEACTIVATED,
    entity: AUDIT_ENTITIES.ROLE_MENU,
    expected: 'ROLE_MENU_DEACTIVATED',
  },
  {
    action: AUDIT_ACTIONS.ROLE_MENU_REACTIVATED,
    entity: AUDIT_ENTITIES.ROLE_MENU,
    expected: 'ROLE_MENU_REACTIVATED',
  },
];

describe('RBAC audit integration', () => {
  it('authorizes all RBAC audit queries with the existing AUDIT read-only code', async () => {
    const auditLogService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    const reflector = new Reflector();
    expect(reflector.get('permission', AuditController)).toEqual({
      application: 'app_aim',
      resource: 'resource_iam_audit',
      permissionCode: '444',
    });
    const guard = new PermissionsGuard(
      reflector,
      new RequestContextService(),
      auditLogService as unknown as AuditLogService,
      {
        observeRbacDenial: jest.fn().mockResolvedValue(undefined),
      } as unknown as SecurityEventsService
    );
    const handler = () => undefined;
    const context = {
      getHandler: () => handler,
      getClass: () => AuditController,
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            id: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
            uid: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
            email: 'reader@example.test',
            sessionId: 'session-id',
            roles: ['READ_ONLY'],
            permissions: { app_aim: { resource_iam_audit: ['444'] } },
          },
          originalUrl: '/api/v1/audit/rbac',
          method: 'GET',
        }),
      }),
    } as unknown as ExecutionContext;

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('keeps request actors isolated across concurrent async requests', async () => {
    const requestContext = new RequestContextService();
    const results = await Promise.all(
      ['user-a', 'user-b'].map((userId) =>
        requestContext.run(async () => {
          requestContext.setUserId(userId);
          await new Promise((resolve) => setTimeout(resolve, 1));
          return requestContext.getUserId();
        })
      )
    );

    expect(results).toEqual(['user-a', 'user-b']);
  });

  it.each(actionCases)('stores $expected for $entity', async ({ action, entity, expected }) => {
    const save = jest.fn();
    const repository = {
      create: jest.fn((event: Partial<AuditLog>) => event),
      save,
    } as unknown as Repository<AuditLog>;
    const writer = new AuditLogService(
      new AuditContextService(new RequestContextService()),
      repository
    );

    await writer.record({ action, moduleName: 'IAM', entityName: entity });

    expect(save).toHaveBeenCalledWith(expect.objectContaining({ action: expected }));
  });

  it('records a normalized event and returns it from the paginated RBAC history', async () => {
    const stored: AuditLog[] = [];
    const queryBuilder = {
      andWhere: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn(() =>
        Promise.resolve([stored, stored.length] as [AuditLog[], number])
      ),
      getMany: jest.fn(() => Promise.resolve(stored)),
    };
    const save = jest.fn((event: Partial<AuditLog>) => {
      const row = { ...event, id: '42', created_at: new Date() } as AuditLog;
      stored.push(row);
      return Promise.resolve(row);
    });
    const repository = {
      create: jest.fn((event: Partial<AuditLog>) => event),
      save,
      createQueryBuilder: jest.fn(() => queryBuilder),
      manager: {
        getRepository: jest.fn().mockReturnValue({
          find: jest
            .fn()
            .mockResolvedValue([
              { id: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b', email: 'user@example.test' },
            ]),
        }),
      },
    } as unknown as Repository<AuditLog>;

    const requestContext = new RequestContextService();
    requestContext.setUserId('abc97121-c050-4bbe-a6e1-b39ccb68da0b');
    requestContext.setIp('192.0.2.10');
    const contextService = new AuditContextService(requestContext);
    const writer = new AuditLogService(contextService, repository);
    const reader = new AuditService(repository, {} as unknown as Repository<UserAccessLog>);

    await writer.record({
      action: 'USER_ROLE_ASSIGNED',
      moduleName: 'IAM',
      entityName: 'USER_ROLE',
      recordId: '9bf51a27-180b-4f91-93ba-08623b0470af',
      oldValues: {},
      newValues: { roleId: 'role-1', active: true },
    });

    const result = await reader.getRbacHistory({ page: 1, limit: 25 });

    expect(result).toMatchObject({
      total: 1,
      page: 1,
      limit: 25,
      items: [
        {
          action: 'ASSIGN_ROLE',
          entityName: 'user_roles',
          applicationId: IAM_APPLICATION_ID,
          success: true,
          userId: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
          user_email: 'user@example.test',
          ip: '192.0.2.10',
        },
      ],
    });
    expect(queryBuilder.andWhere).toHaveBeenCalledWith('audit.application_id = :applicationId', {
      applicationId: IAM_APPLICATION_ID,
    });
    expect(queryBuilder.orderBy).toHaveBeenCalledWith('audit.created_at', 'DESC');
  });

  it('returns complete history scoped to the requested record', async () => {
    const queryBuilder = {
      andWhere: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    const repository = {
      createQueryBuilder: jest.fn(() => queryBuilder),
    } as unknown as Repository<AuditLog>;
    const reader = new AuditService(repository, {} as unknown as Repository<UserAccessLog>);

    await reader.getRbacRecordHistory('roles', '9bf51a27-180b-4f91-93ba-08623b0470af');

    expect(queryBuilder.andWhere).toHaveBeenCalledWith('audit.record_id = :recordId', {
      recordId: '9bf51a27-180b-4f91-93ba-08623b0470af',
    });
  });
});
