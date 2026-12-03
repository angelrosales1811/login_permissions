import { Repository } from 'typeorm';
import { RequestContextService } from '../../common/context/request-context.service';
import { Application } from '../applications/entities/application.entity';
import { UserAccessLog } from './entities/user-access-log.entity';
import { UserAccessLogService } from './user-access-log.service';

describe('UserAccessLogService', () => {
  it('stores Monitoring category and resolves the actual IAM application code', async () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const findOne = jest.fn().mockResolvedValue({ id: 'application-id' });
    const context = new RequestContextService();
    context.setUserId('user-id');
    context.setModuleName('resource_monitoring');
    context.setIp('192.0.2.10');
    const service = new UserAccessLogService(
      { save } as unknown as Repository<UserAccessLog>,
      { findOne } as unknown as Repository<Application>,
      context
    );

    await service.register({
      endpoint: '/api/v1/monitoring/dashboard',
      method: 'GET',
      action: 'ACCESS',
      moduleName: 'MONITORING',
      applicationCode: 'app_aim',
    });

    expect(findOne).toHaveBeenCalledWith({ where: { code: 'app_aim', active: true } });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-id',
        application_id: 'application-id',
        module_name: 'MONITORING',
      })
    );
  });
});
