import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { MonitoringController } from './monitoring.controller';
import { MonitoringHealthService } from './services/monitoring-health.service';
import { MonitoringSecurityService } from './services/monitoring-security.service';
import { MonitoringUsageService } from './services/monitoring-usage.service';
import { MonitoringCatalogsService } from './services/monitoring-catalogs.service';
import { MonitoringDiagnosticService } from './services/monitoring-diagnostic.service';
import { MonitoringOverviewService } from './services/monitoring-overview.service';
import { MonitoringUsersService } from './services/monitoring-users.service';

describe('MonitoringController HTTP integration', () => {
  let app: INestApplication<App>;
  const overviewService = { getDashboard: jest.fn() };
  const usersService = {
    getActiveUsers: jest.fn(),
    getTopUsers: jest.fn(),
    getInactiveUsers: jest.fn(),
  };
  const catalogsService = {
    getByApplication: jest.fn(),
    getOrphans: jest.fn(),
    getTopUsed: jest.fn(),
    getTopUsedApplications: jest.fn(),
    getRecent: jest.fn(),
  };
  const diagnosticService = {
    getSummary: jest.fn(),
    getIssues: jest.fn(),
  };
  const healthService = { getHealth: jest.fn() };
  const usageService = { getUsage: jest.fn() };
  const securityService = { getSecurity: jest.fn() };
  const routeCases = [
    { path: '/monitoring/health?days=14', handler: healthService.getHealth },
    { path: '/monitoring/usage?page=1&limit=10', handler: usageService.getUsage },
    {
      path: '/monitoring/security?startDate=2026-12-01&endDate=2026-12-02',
      handler: securityService.getSecurity,
    },
    { path: '/monitoring/diagnostics/summary', handler: diagnosticService.getSummary },
    { path: '/monitoring/diagnostics/issues', handler: diagnosticService.getIssues },
    { path: '/monitoring/dashboard', handler: overviewService.getDashboard },
    { path: '/monitoring/users/active?days=14', handler: usersService.getActiveUsers },
    { path: '/monitoring/users/top?days=14&page=2&limit=5', handler: usersService.getTopUsers },
    { path: '/monitoring/users/inactive?days=14', handler: usersService.getInactiveUsers },
    {
      path: '/monitoring/catalogs/by-application',
      handler: catalogsService.getByApplication,
    },
    { path: '/monitoring/catalogs/orphans?page=2&limit=10', handler: catalogsService.getOrphans },
    {
      path: '/monitoring/catalogs/top-used?days=7&limit=4',
      handler: catalogsService.getTopUsed,
    },
    {
      path: '/monitoring/applications/top-used?days=7&limit=4',
      handler: catalogsService.getTopUsedApplications,
    },
    { path: '/monitoring/catalogs/recent?days=14&limit=5', handler: catalogsService.getRecent },
  ];

  beforeAll(async () => {
    const builder = Test.createTestingModule({
      controllers: [MonitoringController],
      providers: [
        { provide: MonitoringOverviewService, useValue: overviewService },
        { provide: MonitoringUsersService, useValue: usersService },
        { provide: MonitoringCatalogsService, useValue: catalogsService },
        { provide: MonitoringDiagnosticService, useValue: diagnosticService },
        { provide: MonitoringHealthService, useValue: healthService },
        { provide: MonitoringUsageService, useValue: usageService },
        { provide: MonitoringSecurityService, useValue: securityService },
      ],
    });
    const moduleRef: TestingModule = await builder
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      })
    );
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    overviewService.getDashboard.mockResolvedValue({ generatedAt: '2026-12-01T00:00:00.000Z' });
    usersService.getActiveUsers.mockResolvedValue({ items: [] });
    usersService.getTopUsers.mockResolvedValue({ items: [] });
    usersService.getInactiveUsers.mockResolvedValue({ items: [] });
    catalogsService.getByApplication.mockResolvedValue({ applications: [] });
    catalogsService.getOrphans.mockResolvedValue({ details: [] });
    catalogsService.getTopUsed.mockResolvedValue({ items: [] });
    catalogsService.getTopUsedApplications.mockResolvedValue({ items: [] });
    catalogsService.getRecent.mockResolvedValue({ items: [] });
    diagnosticService.getSummary.mockResolvedValue({ topIssues: [] });
    diagnosticService.getIssues.mockResolvedValue({ items: [] });
    healthService.getHealth.mockResolvedValue({ catalog_issues: [] });
    usageService.getUsage.mockResolvedValue({ top_users: { items: [] } });
    securityService.getSecurity.mockResolvedValue({ security_events: [], login_failures: [] });
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(routeCases)(
    'routes $path to the corresponding read service',
    async ({ path, handler }) => {
      await request(app.getHttpServer()).get(`/api/v1${path}`).expect(200);
      expect(handler).toHaveBeenCalledTimes(1);
    }
  );

  it('rejects invalid periods and unknown query parameters', async () => {
    await request(app.getHttpServer()).get('/api/v1/monitoring/users/active?days=0').expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/monitoring/catalogs/recent?unexpected=true')
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/monitoring/health?startDate=2026-12-01T00:00:00')
      .expect(400);
    await request(app.getHttpServer()).get('/api/v1/monitoring/usage?page=0').expect(400);
    await request(app.getHttpServer()).get('/api/v1/monitoring/usage?page=1001').expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/monitoring/security?application_id=invalid')
      .expect(400);
  });

  it('documents the analytics filters and routes', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    for (const endpoint of ['health', 'usage', 'security']) {
      const operation = document.paths[`/api/v1/monitoring/${endpoint}`].get;
      expect(operation?.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'startDate', required: false }),
          expect.objectContaining({ name: 'endDate', required: false }),
          expect.objectContaining({ name: 'application_id', required: false }),
        ])
      );
      expect(operation?.responses).toHaveProperty('200');
      expect(operation?.responses).toHaveProperty('401');
      expect(operation?.responses).toHaveProperty('403');
    }
  });

  it('validates diagnostic filters and pagination on both routes', async () => {
    const application = '123e4567-e89b-42d3-a456-426614174000';
    for (const endpoint of ['summary', 'issues']) {
      await request(app.getHttpServer())
        .get(
          `/api/v1/monitoring/diagnostics/${endpoint}?aplication=${application}&category=RBAC&severity=WARNING&entityType=ROLE`
        )
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/v1/monitoring/diagnostics/${endpoint}?aplication=invalid`)
        .expect(400);
      await request(app.getHttpServer())
        .get(`/api/v1/monitoring/diagnostics/${endpoint}?severity=HEALTHY`)
        .expect(400);
      await request(app.getHttpServer())
        .get(`/api/v1/monitoring/diagnostics/${endpoint}?unexpected=true`)
        .expect(400);
    }
    await request(app.getHttpServer())
      .get('/api/v1/monitoring/diagnostics/issues?page=0')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/monitoring/diagnostics/summary?topLimit=101')
      .expect(400);
    expect(diagnosticService.getSummary).toHaveBeenCalledWith(
      expect.objectContaining({ aplication: application, category: 'RBAC', topLimit: 10 })
    );
    expect(diagnosticService.getIssues).toHaveBeenCalledWith(
      expect.objectContaining({ aplication: application, severity: 'WARNING', limit: 25 })
    );
  });

  it('documents the diagnostic filters and response contracts', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    for (const endpoint of ['summary', 'issues']) {
      const operation = document.paths[`/api/v1/monitoring/diagnostics/${endpoint}`].get;
      expect(operation?.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'aplication', required: false }),
          expect.objectContaining({ name: 'severity', required: false }),
          expect.objectContaining({ name: 'entityType', required: false }),
        ])
      );
      expect(operation?.responses).toHaveProperty('200');
      expect(operation?.responses).toHaveProperty('400');
      expect(operation?.responses).toHaveProperty('401');
      expect(operation?.responses).toHaveProperty('403');
      expect(operation?.responses).toHaveProperty('404');
    }
  });

  it('accepts a user filter only on active users and validates its UUID', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/monitoring/users/active?user_id=123e4567-e89b-42d3-a456-426614174000')
      .expect(200);
    expect(usersService.getActiveUsers).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: '123e4567-e89b-42d3-a456-426614174000' })
    );
    await request(app.getHttpServer())
      .get('/api/v1/monitoring/users/active?user_id=invalid')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/monitoring/users/top?user_id=123e4567-e89b-42d3-a456-426614174000')
      .expect(400);
  });

  it('accepts explicit UTC dates on every period endpoint and rejects invalid dates', async () => {
    for (const path of [
      '/monitoring/users/active',
      '/monitoring/users/top',
      '/monitoring/users/inactive',
      '/monitoring/catalogs/top-used',
      '/monitoring/applications/top-used',
      '/monitoring/catalogs/recent',
    ]) {
      await request(app.getHttpServer())
        .get(`/api/v1${path}?startDate=2026-12-01&endDate=2026-12-31`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/v1${path}?startDate=2026-12-01T06:00:00.000Z&endDate=2026-12-18T06:00:00.000Z`)
        .expect(200);
      await request(app.getHttpServer()).get(`/api/v1${path}?startDate=2026-02-29`).expect(400);
    }
    expect(usersService.getActiveUsers).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: '2026-12-01', endDate: '2026-12-31' })
    );
  });

  it('documents the date parameters on Monitoring period endpoints', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(document.paths['/api/v1/monitoring/users/active'].get?.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'user_id', required: false })])
    );
    for (const path of [
      '/api/v1/monitoring/users/active',
      '/api/v1/monitoring/users/top',
      '/api/v1/monitoring/users/inactive',
      '/api/v1/monitoring/catalogs/top-used',
      '/api/v1/monitoring/applications/top-used',
      '/api/v1/monitoring/catalogs/recent',
    ]) {
      const parameters = document.paths[path].get?.parameters ?? [];
      expect(parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'startDate', required: false }),
          expect.objectContaining({ name: 'endDate', required: false }),
        ])
      );
    }
  });
});
