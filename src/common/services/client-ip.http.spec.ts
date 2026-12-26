import { Controller, Get, INestApplication, Logger, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from '../../modules/auth/auth.controller';
import { AuthService } from '../../modules/auth/auth.service';
import { UserSession } from '../../modules/auth/entities/user-session.entity';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { JwtStrategy } from '../../modules/auth/strategies/jwt.strategy';
import { Application } from '../../modules/applications/entities/application.entity';
import { AuditLog } from '../../modules/audit/entities/audit-log.entity';
import { UserAccessLog } from '../../modules/audit/entities/user-access-log.entity';
import { UserAccessLogService } from '../../modules/audit/user-access-log.service';
import { RolesService } from '../../modules/roles/roles.service';
import { RequestContextService } from '../context/request-context.service';
import { RequestContextMiddleware } from '../middleware/request-context.middleware';
import { AuditContextService } from './audit-context.service';
import { AuditLogService } from './audit-log.service';
import { ClientIpService } from './client-ip.service';
import { SecurityEventsService } from './security-events.service';

@Controller()
class IpTestController {
  constructor(
    private readonly audit: AuditLogService,
    private readonly access: UserAccessLogService
  ) {}

  @Get('audit')
  async record() {
    await this.audit.record({ action: 'LOGIN', moduleName: 'TEST' });
    await this.access.register({
      endpoint: '/audit',
      method: 'GET',
      action: 'TEST',
      moduleName: 'TEST',
      applicationCode: 'app_aim',
    });
    return { ok: true };
  }

  @Get('protected')
  @UseGuards(JwtAuthGuard)
  protected() {
    return { ok: true };
  }
}

describe('Client IP propagation over HTTP', () => {
  let app: INestApplication<App>;
  const auth = {
    login: jest.fn().mockResolvedValue({}),
    googleCallback: jest.fn().mockResolvedValue({}),
  };
  const events = { recordUnknown: jest.fn().mockResolvedValue(undefined) };
  const audit = { create: jest.fn((value: object) => value), save: jest.fn() };
  const access = { save: jest.fn() };
  let warn: jest.SpyInstance;

  async function start(source: 'direct' | 'vercel') {
    const config = new ConfigService({
      CLIENT_IP_SOURCE: source,
      VERCEL: '1',
      JWT_SECRET: 'test-secret',
    });
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [AuthController, IpTestController],
      providers: [
        RequestContextService,
        RequestContextMiddleware,
        ClientIpService,
        AuditContextService,
        AuditLogService,
        UserAccessLogService,
        JwtAuthGuard,
        JwtStrategy,
        { provide: ConfigService, useValue: config },
        { provide: AuthService, useValue: auth },
        { provide: SecurityEventsService, useValue: events },
        { provide: RolesService, useValue: { getUserRoles: jest.fn() } },
        { provide: getRepositoryToken(UserSession), useValue: { findOne: jest.fn() } },
        { provide: getRepositoryToken(AuditLog), useValue: audit },
        { provide: getRepositoryToken(UserAccessLog), useValue: access },
        {
          provide: getRepositoryToken(Application),
          useValue: { findOne: jest.fn().mockResolvedValue({ id: 'app-id' }) },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    const middleware = moduleRef.get(RequestContextMiddleware);
    app.use(middleware.use.bind(middleware));
    await app.init();
  }

  beforeEach(() => {
    jest.clearAllMocks();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(async () => {
    if (app) await app.close();
    jest.restoreAllMocks();
  });

  it.each(['X-Forwarded-For', 'X-Vercel-Forwarded-For'])(
    'propagates %s through login, OAuth, audit, access and JWT rejection',
    async (header) => {
      await start('vercel');
      const ip = '203.0.113.25';
      await request(app.getHttpServer())
        .post('/auth/login')
        .set(header, ip)
        .send({ email: 'user@example.test', password: 'password', applicationCode: 'app_aim' })
        .expect(200);
      expect(auth.login).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ ip })
      );

      await request(app.getHttpServer())
        .post('/auth/google/callback')
        .set(header, ip)
        .send({ accessToken: 'test-token', applicationCode: 'app_aim' })
        .expect(201);
      expect(auth.googleCallback).toHaveBeenLastCalledWith(
        'test-token',
        'app_aim',
        expect.objectContaining({ ip })
      );

      await request(app.getHttpServer()).get('/audit').set(header, ip).expect(200);
      expect(audit.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip }));
      expect(access.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip }));

      await request(app.getHttpServer()).get('/protected').set(header, ip).expect(401);
      expect(events.recordUnknown).toHaveBeenLastCalledWith(expect.objectContaining({ ip }));
    }
  );

  it('ignores a forged forwarding header in direct mode', async () => {
    await start('direct');
    await request(app.getHttpServer())
      .get('/audit')
      .set('X-Forwarded-For', '203.0.113.25')
      .set('X-Vercel-Forwarded-For', '203.0.113.26')
      .expect(200);
    expect(audit.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: '127.0.0.1' }));
    expect(access.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: '127.0.0.1' }));
  });

  it('prefers the Vercel header when another proxy overwrites X-Forwarded-For', async () => {
    await start('vercel');
    await request(app.getHttpServer())
      .get('/audit')
      .set('X-Forwarded-For', '127.0.0.1')
      .set('X-Vercel-Forwarded-For', '203.0.113.25')
      .expect(200);
    expect(audit.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: '203.0.113.25' }));
    expect(access.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: '203.0.113.25' }));
    expect(warn).toHaveBeenCalledWith('[CLIENT_IP_HEADER_MISMATCH] source=vercel');
  });

  it.each([
    ['::ffff:203.0.113.25', '203.0.113.25'],
    ['::ffff:cb00:7119', '203.0.113.25'],
    ['2001:db8:0:0::1', '2001:db8::1'],
  ])('normalizes a valid forwarded IPv4 or IPv6 address', async (header, expected) => {
    await start('vercel');
    await request(app.getHttpServer()).get('/audit').set('X-Forwarded-For', header).expect(200);
    expect(audit.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: expected }));
  });

  it.each(['invalid', '203.0.113.1, 203.0.113.2', '', '127.0.0.1', '::1', '::ffff:7f00:1'])(
    'does not fall back to the proxy IP for an invalid Vercel header',
    async (header) => {
      await start('vercel');
      const call = request(app.getHttpServer()).get('/audit');
      if (header) call.set('X-Forwarded-For', header);
      await call.expect(200);
      expect(audit.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: undefined }));
      expect(access.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: undefined }));
      expect(warn).toHaveBeenCalledWith(
        '[CLIENT_IP_UNAVAILABLE] source=vercel header=x-forwarded-for'
      );

      const login = request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'user@example.test', password: 'password', applicationCode: 'app_aim' });
      if (header) login.set('X-Forwarded-For', header);
      await login.expect(200);
      expect(auth.login).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ ip: undefined })
      );
      const denied = request(app.getHttpServer()).get('/protected');
      if (header) denied.set('X-Forwarded-For', header);
      await denied.expect(401);
      expect(events.recordUnknown).toHaveBeenLastCalledWith(expect.objectContaining({ ip: null }));
    }
  );

  it.each(['invalid', '127.0.0.1', '203.0.113.1, 203.0.113.2'])(
    'does not use a secondary header when the Vercel header is invalid',
    async (header) => {
      await start('vercel');
      await request(app.getHttpServer())
        .get('/audit')
        .set('X-Vercel-Forwarded-For', header)
        .set('X-Forwarded-For', '203.0.113.25')
        .expect(200);
      expect(audit.save).toHaveBeenLastCalledWith(expect.objectContaining({ ip: undefined }));
      expect(warn).toHaveBeenCalledWith(
        '[CLIENT_IP_UNAVAILABLE] source=vercel header=x-vercel-forwarded-for'
      );
    }
  );

  it('requires an explicit Vercel runtime for Vercel mode', () => {
    expect(() => new ClientIpService(new ConfigService({ CLIENT_IP_SOURCE: 'invalid' }))).toThrow(
      'CLIENT_IP_SOURCE must be direct or vercel'
    );
    expect(
      () => new ClientIpService(new ConfigService({ CLIENT_IP_SOURCE: 'vercel', VERCEL: '0' }))
    ).toThrow('CLIENT_IP_SOURCE=vercel requires VERCEL=1');
  });
});
