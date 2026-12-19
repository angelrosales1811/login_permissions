import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { App } from 'supertest/types';
import {
  And,
  DataSource,
  FindManyOptions,
  LessThan,
  MoreThanOrEqual,
  SelectQueryBuilder,
} from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { UserSession } from '../auth/entities/user-session.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { UserProfile } from '../users/entities/user-profile.entity';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

describe('Session date filters', () => {
  const currentUserId = '28777567-a66f-491f-ab91-2ae018abbc18';
  const otherUserId = '1cc160a3-f51d-4823-87be-17e76224622f';
  const applicationId = '917aa417-9342-4164-acd1-84fa64928bc2';
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let query: SelectQueryBuilder<UserSession>;
  const count = jest.fn<Promise<number>, [FindManyOptions<UserSession>?]>();

  beforeAll(async () => {
    dataSource = new DataSource({ type: 'postgres', entities: [UserSession, UserProfile] });
    jest.spyOn(dataSource.driver, 'connect').mockResolvedValue(undefined);
    jest.spyOn(dataSource.driver, 'afterConnect').mockResolvedValue(undefined);
    jest.spyOn(dataSource.driver, 'disconnect').mockResolvedValue(undefined);
    await dataSource.initialize();
    const repository = dataSource.getRepository(UserSession);
    jest.spyOn(repository, 'count').mockImplementation(count);
    jest.spyOn(repository, 'createQueryBuilder').mockImplementation(() => {
      query = dataSource.createQueryBuilder(UserSession, 'session');
      jest.spyOn(query, 'getRawAndEntities').mockResolvedValue({ entities: [], raw: [] });
      return query;
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [SessionsController],
      providers: [
        SessionsService,
        { provide: getRepositoryToken(UserSession), useValue: repository },
        { provide: AuthService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest<{ user: { id: string } }>().user = {
            id: currentUserId,
          };
          return true;
        },
      })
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
    await dataSource.destroy();
  });

  it('keeps the query unfiltered when dates are omitted', async () => {
    await request(app.getHttpServer()).get('/sessions').expect(200);
    expect(query.getSql()).not.toContain(' WHERE ');
  });

  it('documents all optional filters on the four session routes', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    for (const path of ['/sessions', '/sessions/active', '/sessions/stats', '/sessions/me']) {
      const parameters = document.paths[path].get?.parameters ?? [];
      expect(parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'startDate', required: false }),
          expect.objectContaining({ name: 'endDate', required: false }),
          expect.objectContaining({
            name: 'application_id',
            required: false,
            schema: { type: 'string', format: 'uuid' },
          }),
          expect.objectContaining({
            name: 'user_id',
            required: false,
            schema: { type: 'string', format: 'uuid' },
          }),
        ])
      );
    }
  });

  it('documents application_id in session response schemas', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const schema = document.components?.schemas?.SessionResponseDto;
    expect(schema && 'required' in schema && schema.required?.includes('application_id')).toBe(
      true
    );
    expect(schema && 'properties' in schema && schema.properties?.application_id).toEqual({
      type: 'string',
      format: 'uuid',
    });
  });

  it('uses the entire UTC day for both inclusive dates, including fractional seconds', async () => {
    await request(app.getHttpServer())
      .get('/sessions?startDate=2024-02-29&endDate=2024-02-29')
      .expect(200);
    expect(query.getSql()).toContain('"session"."login_at" >= $1');
    expect(query.getSql()).toContain('"session"."login_at" < $2');
    expect(query.getParameters()).toEqual({
      startDate: new Date('2024-02-29T00:00:00.000Z'),
      endExclusive: new Date('2024-03-01T00:00:00.000Z'),
    });
  });

  it.each(['', '/active', '/me'])(
    'uses exact half-open UTC instants for the %s listing',
    async (path) => {
      await request(app.getHttpServer())
        .get(`/sessions${path}?startDate=2026-12-16T06:00:00.000Z&endDate=2026-12-17T06:00:00.000Z`)
        .expect(200);
      expect(query.getParameters()).toMatchObject({
        startDate: new Date('2026-12-16T06:00:00.000Z'),
        endExclusive: new Date('2026-12-17T06:00:00.000Z'),
      });
    }
  );

  it('uses exact UTC instants for session statistics', async () => {
    count.mockReset().mockResolvedValueOnce(3).mockResolvedValueOnce(2);
    await request(app.getHttpServer())
      .get('/sessions/stats?startDate=2026-12-16T06:00:00.000Z&endDate=2026-12-17T06:00:00.000Z')
      .expect(200);
    expect(count).toHaveBeenNthCalledWith(1, {
      where: {
        login_at: And(
          MoreThanOrEqual(new Date('2026-12-16T06:00:00.000Z')),
          LessThan(new Date('2026-12-17T06:00:00.000Z'))
        ),
      },
    });
  });

  it.each([
    ['startDate=2026-12-16T06:00:00Z', 'startDate', '2026-12-16T06:00:00Z'],
    ['endDate=2026-12-17T06:00:00Z', 'endExclusive', '2026-12-17T06:00:00Z'],
  ])('supports one-sided UTC instant ranges: %s', async (filter, key, value) => {
    await request(app.getHttpServer()).get(`/sessions?${filter}`).expect(200);
    expect(query.getParameters()).toEqual({ [key]: new Date(value) });
  });

  it('accepts fractional seconds and mixed date and instant bounds', async () => {
    await request(app.getHttpServer())
      .get('/sessions?startDate=2026-12-16T06:00:00.1Z&endDate=2026-12-16')
      .expect(200);
    expect(query.getParameters()).toEqual({
      startDate: new Date('2026-12-16T06:00:00.100Z'),
      endExclusive: new Date('2026-12-17T00:00:00.000Z'),
    });
  });

  it.each([
    'startDate=2026-02-30T06:00:00.000Z',
    'startDate=2026-12-16T24:00:00Z',
    'startDate=2026-12-16T06:00:00',
    'startDate=2026-12-16T06:00:00.1234Z',
    'startDate=2026-12-16T06:00:00%2B00:00',
    'startDate=2026-12-16T06:00:00Z&endDate=2026-12-16T06:00:00Z',
    'startDate=2026-12-17T06:00:00Z&endDate=2026-12-16T06:00:00Z',
    'startAt=2026-12-16T06:00:00Z',
  ])('rejects invalid instant filters: %s', async (filter) => {
    await request(app.getHttpServer()).get(`/sessions?${filter}`).expect(400);
  });

  it.each([
    ['startDate=2026-12-01', 'startDate', '2026-12-01T00:00:00.000Z'],
    ['endDate=2026-12-31', 'endExclusive', '2027-01-01T00:00:00.000Z'],
  ])('supports one-sided ranges: %s', async (filter, key, value) => {
    await request(app.getHttpServer()).get(`/sessions?${filter}`).expect(200);
    expect(query.getParameters()).toEqual({ [key]: new Date(value) });
  });

  it.each([
    ['active', 'active', true],
    ['me', 'userId', currentUserId],
  ])('filters %s sessions without losing their scope', async (route, key, value) => {
    await request(app.getHttpServer())
      .get(`/sessions/${route}?startDate=2026-12-01&endDate=2026-12-01`)
      .expect(200);
    expect(query.getParameters()).toEqual({
      [key]: value,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endExclusive: new Date('2026-12-02T00:00:00.000Z'),
    });
    expect(query.getSql()).toContain('"profile"."email" AS "user_email"');
  });

  it('counts only sessions in the requested date range', async () => {
    count.mockReset().mockResolvedValueOnce(3).mockResolvedValueOnce(2);
    const response = await request(app.getHttpServer())
      .get('/sessions/stats?startDate=2026-12-01&endDate=2026-12-01')
      .expect(200);
    expect(response.body).toEqual({ total: 3, active: 2, inactive: 1 });
    expect(count).toHaveBeenNthCalledWith(1, {
      where: {
        login_at: And(
          MoreThanOrEqual(new Date('2026-12-01T00:00:00.000Z')),
          LessThan(new Date('2026-12-02T00:00:00.000Z'))
        ),
      },
    });
  });

  it.each(['', '/active', '/me'])(
    'combines both identifiers and date filters for the %s listing',
    async (path) => {
      await request(app.getHttpServer())
        .get(`/sessions${path}`)
        .query({
          application_id: applicationId,
          user_id: otherUserId,
          startDate: '2026-12-01',
          endDate: '2026-12-01',
        })
        .expect(200);
      expect(query.getSql()).toContain('"session"."application_id" =');
      expect(query.getSql()).toContain('"session"."user_id" =');
      expect(Object.values(query.getParameters())).toEqual(
        expect.arrayContaining([
          applicationId,
          otherUserId,
          new Date('2026-12-01T00:00:00.000Z'),
          new Date('2026-12-02T00:00:00.000Z'),
        ])
      );
      if (path === '/active') {
        expect(query.getParameters()).toMatchObject({ active: true });
      }
      if (path === '/me') {
        expect(query.getParameters()).toMatchObject({ userId: currentUserId });
        expect(query.getSql().match(/"session"\."user_id" =/g)).toHaveLength(2);
      }
    }
  );

  it.each(['application_id', 'user_id'] as const)(
    'supports %s as the only identifier filter',
    async (key) => {
      const value = key === 'application_id' ? applicationId : otherUserId;
      await request(app.getHttpServer())
        .get('/sessions')
        .query({ [key]: value })
        .expect(200);
      expect(query.getSql()).toContain(`"session"."${key}" =`);
      expect(Object.values(query.getParameters())).toEqual([value]);
    }
  );

  it('combines identifier and date filters in both statistics counts', async () => {
    count.mockReset().mockResolvedValueOnce(3).mockResolvedValueOnce(2);
    const response = await request(app.getHttpServer())
      .get('/sessions/stats')
      .query({
        application_id: applicationId,
        user_id: otherUserId,
        startDate: '2026-12-01',
      })
      .expect(200);
    const where = {
      application_id: applicationId,
      user_id: otherUserId,
      login_at: MoreThanOrEqual(new Date('2026-12-01T00:00:00.000Z')),
    };
    expect(count).toHaveBeenNthCalledWith(1, { where });
    expect(count).toHaveBeenNthCalledWith(2, { where: { ...where, active: true } });
    expect(response.body).toEqual({ total: 3, active: 2, inactive: 1 });
  });

  it.each(['', '/active', '/me', '/stats'])(
    'rejects invalid identifier filters on %s',
    async (path) => {
      for (const filter of ['application_id', 'user_id']) {
        for (const value of ['invalid', '']) {
          await request(app.getHttpServer())
            .get(`/sessions${path}`)
            .query({ [filter]: value })
            .expect(400);
        }
      }
    }
  );

  it.each([
    'startDate=2026-02-29',
    'endDate=2026-13-01',
    'startDate=',
    'startDate=2026-12-02&endDate=2026-12-01',
  ])('rejects invalid date filters: %s', async (filter) => {
    await request(app.getHttpServer()).get(`/sessions?${filter}`).expect(400);
  });
});
