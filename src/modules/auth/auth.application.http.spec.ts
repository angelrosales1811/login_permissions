import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SecurityEventsService } from '../../common/services/security-events.service';
import { ClientIpService } from '../../common/services/client-ip.service';

describe('Session application HTTP contract', () => {
  let app: INestApplication<App>;
  const authService = {
    login: jest.fn().mockResolvedValue({}),
    googleCallback: jest.fn().mockResolvedValue({}),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: ClientIpService, useValue: { resolve: () => null } },
        { provide: SecurityEventsService, useValue: { recordUnknown: jest.fn() } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['/auth/login', { email: 'user@example.test', password: 'password' }, 'login'],
    ['/auth/google/callback', { accessToken: 'token' }, 'googleCallback'],
  ] as const)('requires applicationCode for %s', async (path, body, method) => {
    authService[method].mockClear();
    await request(app.getHttpServer()).post(path).send(body).expect(400);
    expect(authService[method]).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .post(path)
      .send({ ...body, applicationCode: '' })
      .expect(400);
    await request(app.getHttpServer())
      .post(path)
      .send({ ...body, applicationCode: 'app_aim' })
      .expect(path === '/auth/login' ? 200 : 201);
    expect(authService[method]).toHaveBeenCalledTimes(1);
  });

  it('documents the required application code for both flows', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    for (const name of ['LoginDto', 'GoogleCallbackDto']) {
      const schema = document.components?.schemas?.[name];
      expect(schema && 'required' in schema && schema.required?.includes('applicationCode')).toBe(
        true
      );
      expect(schema && 'properties' in schema && schema.properties?.applicationCode).toBeDefined();
    }
  });
});
