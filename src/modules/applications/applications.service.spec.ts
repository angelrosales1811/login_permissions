import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Application } from './entities/application.entity';
import { Role } from '../roles/entities/role.entity';
import { AuditContextService } from '../../common/services/audit-context.service';
import { AuditEntityService } from '../../common/services/audit-entity.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { ApplicationsService } from './applications.service';

describe('ApplicationsService role lifecycle', () => {
  const applicationRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const roleRepository = { count: jest.fn() };
  const auditContextService = { getContext: jest.fn() };
  const auditEntityService = { applyUpdateAudit: jest.fn() };
  const auditLogService = { record: jest.fn() };

  let service: ApplicationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ApplicationsService(
      applicationRepository as unknown as Repository<Application>,
      roleRepository as unknown as Repository<Role>,
      auditContextService as unknown as AuditContextService,
      auditEntityService as unknown as AuditEntityService,
      auditLogService as unknown as AuditLogService
    );
    applicationRepository.findOne.mockResolvedValue({ id: 'app-id', active: true });
    roleRepository.count.mockResolvedValue(0);
    applicationRepository.save.mockImplementation((application) => Promise.resolve(application));
  });

  it('prevents deactivating an application that still has active roles', async () => {
    roleRepository.count.mockResolvedValueOnce(1);

    await expect(service.updateStatus('app-id', false)).rejects.toBeInstanceOf(
      BadRequestException
    );
    expect(applicationRepository.save).not.toHaveBeenCalled();
  });

  it('allows deactivating an application after its roles are deactivated', async () => {
    await expect(service.updateStatus('app-id', false)).resolves.toMatchObject({ active: false });
    expect(roleRepository.count).toHaveBeenCalledWith({
      where: { applicationId: 'app-id', active: true },
    });
  });
});
