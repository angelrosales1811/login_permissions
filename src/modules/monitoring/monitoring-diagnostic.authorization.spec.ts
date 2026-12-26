import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import passport from 'passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import request from 'supertest';
import { App } from 'supertest/types';
import { RequestContextService } from '../../common/context/request-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { ClientIpService } from '../../common/services/client-ip.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { MonitoringController } from './monitoring.controller';
import { MonitoringCatalogsService } from './services/monitoring-catalogs.service';
import { MonitoringDiagnosticService } from './services/monitoring-diagnostic.service';
import { MonitoringOverviewService } from './services/monitoring-overview.service';
import { MonitoringUsersService } from './services/monitoring-users.service';
import { MonitoringHealthService } from './services/monitoring-health.service';
import { MonitoringSecurityService } from './services/monitoring-security.service';
import { MonitoringUsageService } from './services/monitoring-usage.service';

describe('diagnostic HTTP authorization', () => {
  let app: INestApplication<App>;
  const jwt = new JwtService({ secret: 'isolated-test-secret' });
  const diagnostics = { getSummary: jest.fn(), getIssues: jest.fn() };

  beforeAll(async () => {
    passport.use(
      'jwt',
      new Strategy(
        {
          jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
          secretOrKey: 'isolated-test-secret',
        },
        (payload: object, done: (error: Error | null, user?: object) => void) => done(null, payload)
      )
    );
    const moduleRef = await Test.createTestingModule({
      controllers: [MonitoringController],
      providers: [
        JwtAuthGuard,
        PermissionsGuard,
        RequestContextService,
        { provide: AuditLogService, useValue: { record: jest.fn().mockResolvedValue(undefined) } },
        { provide: ClientIpService, useValue: { resolve: () => null } },
        {
          provide: SecurityEventsService,
          useValue: { recordUnknown: jest.fn(), observeRbacDenial: jest.fn() },
        },
        { provide: MonitoringOverviewService, useValue: {} },
        { provide: MonitoringUsersService, useValue: {} },
        { provide: MonitoringCatalogsService, useValue: {} },
        { provide: MonitoringDiagnosticService, useValue: diagnostics },
        { provide: MonitoringHealthService, useValue: { getHealth: jest.fn() } },
        { provide: MonitoringUsageService, useValue: { getUsage: jest.fn() } },
        { provide: MonitoringSecurityService, useValue: { getSecurity: jest.fn() } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    diagnostics.getSummary.mockResolvedValue({});
    diagnostics.getIssues.mockResolvedValue({});
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    passport.unuse('jwt');
  });

  it.each(['summary', 'issues'])(
    'protects diagnostics/%s with JWT and Monitoring permission',
    async (endpoint) => {
      const url = `/api/v1/monitoring/diagnostics/${endpoint}`;
      const denied = jwt.sign({ id: 'user-id', permissions: { app_aim: {} } });
      const allowed = jwt.sign({
        id: 'user-id',
        permissions: { app_aim: { resource_monitoring: ['444'] } },
      });
      await request(app.getHttpServer()).get(url).expect(401);
      await request(app.getHttpServer())
        .get(url)
        .set('Authorization', 'Bearer invalid')
        .expect(401);
      await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${denied}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${allowed}`)
        .expect(200);
    }
  );
});
