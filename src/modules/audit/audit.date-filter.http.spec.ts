import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { AuditLog } from './entities/audit-log.entity';
import { UserAccessLog } from './entities/user-access-log.entity';

describe('Audit date filters over HTTP', () => {
  let app: INestApplication<App>;
  const query = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    getMany: jest.fn().mockResolvedValue([]),
    getCount: jest.fn().mockResolvedValue(0),
  };
  const repository = { createQueryBuilder: jest.fn().mockReturnValue(query) };
  const routes = [
    '/audit/history',
    '/audit/access-history',
    '/audit/rbac',
    '/audit/rbac/entity/roles',
    '/audit/rbac/entity/roles/123e4567-e89b-42d3-a456-426614174000',
    '/audit/rbac-metrics',
    '/audit',
  ];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuditController],
      providers: [
        AuditService,
        { provide: getRepositoryToken(AuditLog), useValue: repository },
        { provide: getRepositoryToken(UserAccessLog), useValue: repository },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(routes)('accepts and validates date filters on %s', async (route) => {
    await request(app.getHttpServer())
      .get(`${route}?startDate=2026-12-01&endDate=2026-12-31`)
      .expect(200);
    await request(app.getHttpServer()).get(`${route}?startDate=2026-12-01`).expect(200);
    await request(app.getHttpServer()).get(`${route}?endDate=2026-12-31`).expect(200);
    await request(app.getHttpServer()).get(`${route}?startDate=2026-02-29`).expect(400);
    await request(app.getHttpServer())
      .get(`${route}?startDate=2026-12-02&endDate=2026-12-01`)
      .expect(400);
  });

  it('returns the paginated history shape from the audit root', async () => {
    const response = await request(app.getHttpServer()).get('/audit').expect(200);
    expect(response.body).toEqual({ total: 0, page: 1, limit: 50, items: [] });
  });

  it.each(routes)('applies exact UTC timestamp bounds on %s', async (route) => {
    query.andWhere.mockClear();
    await request(app.getHttpServer())
      .get(`${route}?startDate=2026-12-01T06:00:00.000Z&endDate=2026-12-18T06:00:00.000Z`)
      .expect(200);
    const alias = route.includes('access-history') ? 'access' : 'audit';
    expect(query.andWhere).toHaveBeenCalledWith(`${alias}.created_at >= :startDate`, {
      startDate: new Date('2026-12-01T06:00:00.000Z'),
    });
    expect(query.andWhere).toHaveBeenCalledWith(`${alias}.created_at < :endExclusive`, {
      endExclusive: new Date('2026-12-18T06:00:00.000Z'),
    });
  });

  it.each(routes)('filters by user independently or with dates on %s', async (route) => {
    const userId = '123e4567-e89b-42d3-a456-426614174000';
    const alias = route.includes('access-history') ? 'access' : 'audit';
    query.andWhere.mockClear();
    await request(app.getHttpServer()).get(`${route}?user_id=${userId}`).expect(200);
    expect(query.andWhere).toHaveBeenCalledWith(`${alias}.user_id = :filterUserId`, {
      filterUserId: userId,
    });
    await request(app.getHttpServer())
      .get(`${route}?startDate=2026-12-01&endDate=2026-12-31&user_id=${userId}`)
      .expect(200);
    await request(app.getHttpServer()).get(`${route}?user_id=invalid`).expect(400);
    await request(app.getHttpServer()).get(route).expect(200);
  });

  it.each(['/audit', '/audit/history', '/audit/rbac', '/audit/access-history'])(
    'supports the legacy userId and rejects conflicting identifiers on %s',
    async (route) => {
      const userId = '123e4567-e89b-42d3-a456-426614174000';
      query.andWhere.mockClear();
      await request(app.getHttpServer())
        .get(`${route}?userId=${userId}&user_id=${userId}`)
        .expect(200);
      expect(query.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('.user_id = :filterUserId'),
        { filterUserId: userId }
      );
      await request(app.getHttpServer())
        .get(`${route}?userId=${userId}&user_id=223e4567-e89b-42d3-a456-426614174000`)
        .expect(400);
    }
  );

  it('rejects mixing new and legacy filters', async () => {
    await request(app.getHttpServer())
      .get('/audit/history?startDate=2026-12-01&fromDate=2026-11-01')
      .expect(400);
    await request(app.getHttpServer())
      .get('/audit/rbac?endDate=2026-12-01&to=2026-12-01')
      .expect(400);
  });

  it('documents both optional date parameters on every audit history route', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    for (const path of [
      '/audit/history',
      '/audit/access-history',
      '/audit/rbac',
      '/audit/rbac/entity/{entity}',
      '/audit/rbac/entity/{entity}/{id}',
      '/audit/rbac-metrics',
      '/audit',
    ]) {
      expect(document.paths[path].get?.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'startDate', required: false }),
          expect.objectContaining({ name: 'endDate', required: false }),
          expect.objectContaining({ name: 'user_id', required: false }),
        ])
      );
    }
  });
});
