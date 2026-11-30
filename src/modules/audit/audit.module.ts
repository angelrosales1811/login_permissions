import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

import { Application } from '../applications/entities/application.entity';
import { AuditLog } from './entities/audit-log.entity';
import { UserAccessLog } from './entities/user-access-log.entity';
import { UserAccessLogService } from './user-access-log.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog, UserAccessLog, Application])],
  controllers: [AuditController],
  providers: [AuditService, UserAccessLogService, JwtAuthGuard, PermissionsGuard],
  exports: [AuditService, UserAccessLogService],
})
export class AuditModule {}
