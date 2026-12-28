import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { MenuMenuItemsService } from './menu-menu-items.service';
import { NavigationController } from './navigation.controller';
import { NavigationService } from './navigation.service';

describe('Navigation history date filters over HTTP', () => {
  let app: INestApplication<App>;
  const service = {
    getNavigationHistory: jest.fn().mockResolvedValue({ items: [] }),
    exportNavigation: jest.fn().mockResolvedValue({}),
    getMenusBySession: jest.fn().mockResolvedValue([{ id: 'menu-a', name: 'Inicio', items: [] }]),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [NavigationController],
      providers: [
        { provide: NavigationService, useValue: service },
        { provide: MenuMenuItemsService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const req = context
            .switchToHttp()
            .getRequest<{ user: { id: string; sessionId: string } }>();
          req.user = { id: 'user-id', sessionId: 'session-id' };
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
  });

  it('uses the authenticated session for my-menu even when a client supplies an application', async () => {
    const response = await request(app.getHttpServer())
      .get('/navigation/my-menu?applicationId=other-app')
      .set('Origin', 'https://other.example')
      .expect(200);
    expect(service.getMenusBySession).toHaveBeenCalledWith('user-id', 'session-id');
    expect(response.body).toEqual([{ id: 'menu-a', name: 'Inicio', items: [] }]);
  });

  it('accepts date filters, validates their format and documents them', async () => {
    await request(app.getHttpServer())
      .get('/navigation/history?startDate=2026-12-01&endDate=2026-12-31')
      .expect(200);
    expect(service.getNavigationHistory).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: '2026-12-01', endDate: '2026-12-31' })
    );
    await request(app.getHttpServer()).get('/navigation/history?endDate=2026-02-29').expect(400);
    await request(app.getHttpServer())
      .get('/navigation/history?user_id=123e4567-e89b-42d3-a456-426614174000')
      .expect(200);
    expect(service.getNavigationHistory).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: '123e4567-e89b-42d3-a456-426614174000' })
    );
    await request(app.getHttpServer()).get('/navigation/history?user_id=invalid').expect(400);
    await request(app.getHttpServer())
      .get(
        '/navigation/history?startDate=2026-12-01T06:00:00.000Z&endDate=2026-12-18T06:00:00.000Z'
      )
      .expect(200);
    expect(service.getNavigationHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: '2026-12-01T06:00:00.000Z',
        endDate: '2026-12-18T06:00:00.000Z',
      })
    );

    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(document.paths['/navigation/history'].get?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'startDate', required: false }),
        expect.objectContaining({ name: 'endDate', required: false }),
        expect.objectContaining({ name: 'user_id', required: false }),
      ])
    );
  });

  it('accepts optional export filters and documents and validates them', async () => {
    await request(app.getHttpServer()).get('/navigation/export').expect(200);
    expect(service.exportNavigation).toHaveBeenLastCalledWith(
      expect.objectContaining({ format: 'json' })
    );
    await request(app.getHttpServer()).get('/navigation/export?startDate=2026-12-01').expect(200);
    await request(app.getHttpServer()).get('/navigation/export?endDate=2026-12-31').expect(200);
    await request(app.getHttpServer())
      .get('/navigation/export?user_id=123e4567-e89b-42d3-a456-426614174000')
      .expect(200);
    await request(app.getHttpServer())
      .get(
        '/navigation/export?format=csv&startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000'
      )
      .expect(200);
    expect(service.exportNavigation).toHaveBeenLastCalledWith(
      expect.objectContaining({
        format: 'csv',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        user_id: '123e4567-e89b-42d3-a456-426614174000',
      })
    );
    await request(app.getHttpServer()).get('/navigation/export?endDate=2026-02-29').expect(400);
    await request(app.getHttpServer()).get('/navigation/export?user_id=invalid').expect(400);
    await request(app.getHttpServer()).get('/navigation/export?format=xml').expect(400);

    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(document.paths['/navigation/export'].get?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'startDate', required: false }),
        expect.objectContaining({ name: 'endDate', required: false }),
        expect.objectContaining({ name: 'user_id', required: false }),
      ])
    );
  });
});
