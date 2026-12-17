import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import request from 'supertest';
import { App } from 'supertest/types';
import { DocsController } from './docs.controller';
import { setSwaggerDocument, summarizeSwagger } from './swagger.document';

describe('Documentation dashboard', () => {
  const document: OpenAPIObject = {
    openapi: '3.0.0',
    info: { title: 'Test API', version: '1' },
    paths: {
      '/items': {
        summary: 'Not an endpoint',
        get: { tags: ['Items', 'Shared', 'Items'], responses: {} },
        post: { tags: ['Items'], responses: {} },
      },
      '/items/{id}': {
        delete: { tags: ['Shared'], responses: {} },
        patch: { responses: {} },
      },
      '/tags': {
        get: { tags: ['<script>alert(1)</script>'], responses: {} },
      },
    },
  };
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [DocsController] }).compile();
    app = moduleRef.createNestApplication();
    app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
            scriptSrc: ["'self'", 'https://unpkg.com'],
          },
        },
      })
    );
    app.setGlobalPrefix('api/v1');
    setSwaggerDocument(document);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('counts unique method-path operations and each distinct group membership', () => {
    const summary = summarizeSwagger(document);
    expect(summary.total).toBe(5);
    expect(summary.groups).toHaveLength(4);
    expect(summary.groups).toContainEqual({ name: 'Items', count: 2 });
    expect(summary.groups).toContainEqual({ name: 'Shared', count: 2 });
    expect(summary.groups).toContainEqual({ name: 'default', count: 1 });
    expect(summary.groups).toContainEqual({ name: '<script>alert(1)</script>', count: 1 });
    expect(summarizeSwagger({ ...document, paths: {} })).toEqual({ total: 0, groups: [] });
  });

  it('renders the summary before Swagger UI and escapes group names', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/docs').expect(200);
    expect(response.text).toContain('Endpoints totales');
    expect(response.text).toContain('Grupos de endpoints');
    expect(response.text).toContain('<strong class="summary-value">5</strong>');
    expect(response.text).toContain('<strong class="summary-value">4</strong>');
    expect(response.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(response.text).not.toContain('<script>alert(1)</script>');
    expect(response.text.indexOf('Resumen de endpoints')).toBeLessThan(
      response.text.indexOf('id="swagger-ui"')
    );
    expect(response.text).toContain('src="/api/v1/docs/swagger-init.js"');
    expect(response.headers['content-security-policy']).not.toMatch(
      /script-src[^;]*'unsafe-inline'/
    );
    expect(response.text).not.toContain('<script>');
  });

  it('styles the dashboard for the dark mode controlled by Swagger UI', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/docs').expect(200);
    expect(response.text).toContain('html.dark-mode body');
    expect(response.text).toContain('html.dark-mode .dashboard-heading');
    expect(response.text).toContain('html.dark-mode .summary-card');
    expect(response.text).toContain('html.dark-mode .group-card');
    expect(response.text).toContain('html.dark-mode .group-count');
  });

  it('preserves the OpenAPI JSON and serves Swagger initialization without exposing it as an operation', async () => {
    const json = await request(app.getHttpServer()).get('/api/v1/docs/json').expect(200);
    expect(json.body).toEqual(document);
    const init = await request(app.getHttpServer()).get('/api/v1/docs/swagger-init.js').expect(200);
    expect(init.headers['content-type']).toContain('application/javascript');
    expect(init.text).toContain("url: window.location.origin + '/api/v1/docs/json'");
    const generated = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(generated.paths['/api/v1/docs/swagger-init.js']).toBeUndefined();
  });
});
