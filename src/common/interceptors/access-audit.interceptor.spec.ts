import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { AccessAuditInterceptor } from './access-audit.interceptor';
import { UserAccessLogService } from '../../modules/audit/user-access-log.service';

describe('AccessAuditInterceptor', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('classifies Monitoring requests and resolves them to the deployed IAM application code', async () => {
    const register = jest.fn().mockResolvedValue(undefined);
    const interceptor = new AccessAuditInterceptor({
      register,
    } as unknown as UserAccessLogService);
    const request = {
      originalUrl: '/api/v1/monitoring/dashboard',
      method: 'GET',
      headers: { 'user-agent': 'test-agent' },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    const handler = { handle: () => of({ ok: true }) } as CallHandler;
    jest.spyOn(console, 'log').mockImplementation(() => undefined);

    await lastValueFrom(interceptor.intercept(context, handler));

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        moduleName: 'MONITORING',
        applicationCode: 'app_aim',
        endpoint: request.originalUrl,
      })
    );
  });
});
