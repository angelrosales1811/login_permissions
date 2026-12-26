import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { RequestContextService } from '../../common/context/request-context.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { ClientIpService } from '../../common/services/client-ip.service';
import { RolesService } from '../roles/roles.service';
import { UserSession } from './entities/user-session.entity';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtStrategy } from './strategies/jwt.strategy';

@Controller()
@UseGuards(JwtAuthGuard)
class ProtectedController {
  @Get('protected')
  get() {
    return { ok: true };
  }
}

describe('JWT security events over HTTP', () => {
  let app: INestApplication<App>;
  const jwt = new JwtService({ secret: 'test-secret' });
  const userId = '123e4567-e89b-42d3-a456-426614174000';
  const sessionId = '223e4567-e89b-42d3-a456-426614174000';
  const session = { id: sessionId, user_id: userId, active: true };
  const sessions = { findOne: jest.fn() };
  const events = {
    recordUnknown: jest.fn<Promise<void>, Parameters<SecurityEventsService['recordUnknown']>>(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [ProtectedController],
      providers: [
        JwtStrategy,
        JwtAuthGuard,
        ClientIpService,
        RequestContextService,
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => 'test-secret', get: () => undefined },
        },
        { provide: RolesService, useValue: { getUserRoles: jest.fn().mockResolvedValue([]) } },
        { provide: getRepositoryToken(UserSession), useValue: sessions },
        { provide: SecurityEventsService, useValue: events },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    sessions.findOne.mockReset().mockResolvedValue(session);
    events.recordUnknown.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts a valid session without recording a rejection', async () => {
    const token = await jwt.signAsync({ sub: userId, sessionId });
    await request(app.getHttpServer())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(events.recordUnknown).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', 'JWT_EXPIRED'],
    ['signature', 'JWT_INVALID_SIGNATURE'],
    ['malformed', 'JWT_MALFORMED'],
    ['missing', 'JWT_INVALID'],
  ])('audits a %s token without its contents or query parameters', async (kind, action) => {
    const token =
      kind === 'expired'
        ? await jwt.signAsync({ sub: userId, sessionId, exp: 1 })
        : kind === 'signature'
          ? await new JwtService({ secret: 'other-secret' }).signAsync({ sub: userId, sessionId })
          : kind === 'malformed'
            ? 'malformed-token'
            : '';
    const call = request(app.getHttpServer())
      .get('/protected?secret=hidden')
      .set('X-Forwarded-For', '203.0.113.250');
    if (token) call.set('Authorization', `Bearer ${token}`);
    await call.expect(401);
    const event = events.recordUnknown.mock.calls[0][0];
    expect(event.action).toBe(action);
    expect(event.ip).not.toBe('203.0.113.250');
    expect(JSON.stringify(event)).not.toContain('secret=hidden');
    if (token) expect(JSON.stringify(event)).not.toContain(token);
  });

  it('distinguishes a missing session from an inactive one without changing the response', async () => {
    const token = await jwt.signAsync({ sub: userId, sessionId });
    sessions.findOne.mockResolvedValue(null);
    await request(app.getHttpServer())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    expect(events.recordUnknown).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: 'SESSION_NOT_FOUND' })
    );
    sessions.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...session, active: false });
    await request(app.getHttpServer())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    expect(events.recordUnknown).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: 'SESSION_INACTIVE' })
    );
  });

  it('preserves 401 when event storage fails', async () => {
    events.recordUnknown.mockRejectedValue(new Error('unavailable'));
    await request(app.getHttpServer()).get('/protected').expect(401);
  });
});
