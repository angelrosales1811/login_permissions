import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditLog } from '../modules/audit/entities/audit-log.entity';

import { RequestContextService } from './context/request-context.service';
import { RequestContextMiddleware } from './middleware/request-context.middleware';
import { AuditContextService } from './services/audit-context.service';
import { AuditEntityService } from './services/audit-entity.service';
import { AuditLogService } from './services/audit-log.service';
import { SecurityEventsService } from './services/security-events.service';
import { LoginAttemptsService } from './services/login-attempts.service';
import { ClientIpService } from './services/client-ip.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  providers: [
    RequestContextService,
    RequestContextMiddleware,
    AuditContextService,
    AuditEntityService,
    AuditLogService,
    SecurityEventsService,
    LoginAttemptsService,
    ClientIpService,
  ],
  exports: [
    RequestContextService,
    AuditContextService,
    AuditEntityService,
    AuditLogService,
    SecurityEventsService,
    LoginAttemptsService,
    ClientIpService,
  ],
})
export class CommonModule {}
