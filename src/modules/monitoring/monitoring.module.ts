import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SessionsModule } from '../sessions/sessions.module';
import { MonitoringController } from './monitoring.controller';
import { MonitoringCatalogsService } from './services/monitoring-catalogs.service';
import { MonitoringDiagnosticService } from './services/monitoring-diagnostic.service';
import { MonitoringOverviewService } from './services/monitoring-overview.service';
import { MonitoringUsersService } from './services/monitoring-users.service';
import { MonitoringHealthService } from './services/monitoring-health.service';
import { MonitoringSecurityService } from './services/monitoring-security.service';
import { MonitoringUsageService } from './services/monitoring-usage.service';

@Module({
  imports: [AuthModule, SessionsModule],
  controllers: [MonitoringController],
  providers: [
    MonitoringOverviewService,
    MonitoringUsersService,
    MonitoringCatalogsService,
    MonitoringDiagnosticService,
    MonitoringHealthService,
    MonitoringUsageService,
    MonitoringSecurityService,
    JwtAuthGuard,
    PermissionsGuard,
  ],
})
export class MonitoringModule {}
