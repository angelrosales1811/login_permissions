import { ExecutionContext, INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { Request } from 'express';
import { CatalogRelationsService } from './catalog-relations.service';
import { DiagramBuilderService } from './diagram-builder.service';
import { ApplicationsController } from '../applications/applications.controller';
import { ApplicationsService } from '../applications/applications.service';
import { RolesController } from '../roles/roles.controller';
import { RolesService } from '../roles/roles.service';
import { ModulesController } from '../modules/modules.controller';
import { ModulesService } from '../modules/modules.service';
import { ResourcesController } from '../resources/resources.controller';
import { ResourcesService } from '../resources/resources.service';
import { PermissionsController } from '../permissions/permissions.controller';
import { PermissionsService } from '../permissions/permissions.service';
import { MenusCatalogController } from '../navigation/menus-catalog.controller';
import { NavigationService } from '../navigation/navigation.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequestContextService } from '../../common/context/request-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';

describe('Catalog insight controllers', () => {
  const entityId = '676ba779-7c0e-406e-bfbf-ddacee9a769c';
  const filters = { includeInactive: true };
  const relationsService = {
    getApplicationRelations: jest.fn(),
    getApplicationUsers: jest.fn(),
    getRoleRelations: jest.fn(),
    getRoleUsers: jest.fn(),
    getModuleRelations: jest.fn(),
    getResourceRelations: jest.fn(),
    getPermissionRelations: jest.fn(),
    getMenuRelations: jest.fn(),
    getMenuUsers: jest.fn(),
  };
  const diagramBuilderService = {
    buildApplicationDiagram: jest.fn(),
    buildRoleDiagram: jest.fn(),
    buildModuleDiagram: jest.fn(),
    buildResourceDiagram: jest.fn(),
    buildMenuDiagram: jest.fn(),
  };
  const navigationService = {};
  let moduleRef: TestingModule;
  let app: INestApplication<App>;

  beforeEach(async () => {
    jest.clearAllMocks();
    const builder = Test.createTestingModule({
      controllers: [
        ApplicationsController,
        RolesController,
        ModulesController,
        ResourcesController,
        PermissionsController,
        MenusCatalogController,
      ],
      providers: [
        { provide: ApplicationsService, useValue: {} },
        { provide: RolesService, useValue: {} },
        { provide: ModulesService, useValue: {} },
        { provide: ResourcesService, useValue: {} },
        { provide: PermissionsService, useValue: {} },
        { provide: NavigationService, useValue: navigationService },
        { provide: CatalogRelationsService, useValue: relationsService },
        { provide: DiagramBuilderService, useValue: diagramBuilderService },
        {
          provide: RequestContextService,
          useValue: {
            setApplicationId: jest.fn(),
            setModuleName: jest.fn(),
          },
        },
        { provide: AuditLogService, useValue: { record: jest.fn() } },
      ],
    });
    moduleRef = await builder
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: jest.fn((context: ExecutionContext) => {
          const req = context.switchToHttp().getRequest<
            Request & {
              user?: {
                id: string;
                permissions: Record<string, Record<string, string[]>>;
              };
            }
          >();
          if (!req.headers.authorization) {
            throw new UnauthorizedException();
          }
          req.user = {
            id: 'user-1',
            permissions: req.headers['x-test-authorized']
              ? {
                  app_aim: {
                    resource_iam_applications: ['444'],
                    resource_iam_navigation: ['644', '777'],
                  },
                }
              : {},
          };
          return true;
        }),
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  it('delegates each relations, users, and diagram route to its service', async () => {
    await moduleRef.get(ApplicationsController).getRelations(entityId, filters);
    await moduleRef.get(ApplicationsController).getRelatedUsers(entityId, filters);
    await moduleRef.get(ApplicationsController).getDiagram(entityId, filters);
    await moduleRef.get(RolesController).getRelations(entityId, filters);
    await moduleRef.get(RolesController).getRelatedUsers(entityId, filters);
    await moduleRef.get(RolesController).getDiagram(entityId, filters);
    await moduleRef.get(ModulesController).getRelations(entityId, filters);
    await moduleRef.get(ModulesController).getDiagram(entityId, filters);
    await moduleRef.get(ResourcesController).getRelations(entityId, filters);
    await moduleRef.get(ResourcesController).getDiagram(entityId, filters);
    await moduleRef.get(PermissionsController).getRelations(entityId, filters);
    await moduleRef.get(MenusCatalogController).getRelations(entityId, filters);
    await moduleRef.get(MenusCatalogController).getUsers(entityId, filters);
    await moduleRef.get(MenusCatalogController).getDiagram(entityId, filters);

    expect(relationsService.getApplicationRelations).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getApplicationUsers).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getRoleRelations).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getRoleUsers).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getModuleRelations).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getResourceRelations).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getPermissionRelations).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getMenuRelations).toHaveBeenCalledWith(entityId, filters);
    expect(relationsService.getMenuUsers).toHaveBeenCalledWith(entityId, filters);
    expect(diagramBuilderService.buildApplicationDiagram).toHaveBeenCalledWith(entityId, filters);
    expect(diagramBuilderService.buildRoleDiagram).toHaveBeenCalledWith(entityId, filters);
    expect(diagramBuilderService.buildModuleDiagram).toHaveBeenCalledWith(entityId, filters);
    expect(diagramBuilderService.buildResourceDiagram).toHaveBeenCalledWith(entityId, filters);
    expect(diagramBuilderService.buildMenuDiagram).toHaveBeenCalledWith(entityId, filters);
  });

  it('rejects unauthenticated and unauthorized requests and validates UUIDs', async () => {
    await request(app.getHttpServer()).get(`/applications/${entityId}/relations`).expect(401);

    await request(app.getHttpServer())
      .get(`/applications/${entityId}/relations`)
      .set('Authorization', 'Bearer test-token')
      .expect(403);

    await request(app.getHttpServer())
      .get('/applications/not-a-uuid/relations')
      .set('Authorization', 'Bearer test-token')
      .set('x-test-authorized', 'true')
      .expect(400);

    await request(app.getHttpServer()).get(`/menus/${entityId}/relations`).expect(401);

    await request(app.getHttpServer())
      .get(`/menus/${entityId}/relations`)
      .set('Authorization', 'Bearer test-token')
      .expect(403);

    await request(app.getHttpServer())
      .get('/menus/not-a-uuid/relations')
      .set('Authorization', 'Bearer test-token')
      .set('x-test-authorized', 'true')
      .expect(400);

    relationsService.getMenuRelations.mockResolvedValue({});
    await request(app.getHttpServer())
      .get(`/menus/${entityId}/relations`)
      .set('Authorization', 'Bearer test-token')
      .set('x-test-authorized', 'true')
      .expect(200);
  });

  it('does not expose the removed menu-permission routes', async () => {
    for (const authorization of [undefined, 'Bearer test-token']) {
      for (const [method, path] of [
        ['post', `/menus/${entityId}/permissions`],
        ['post', `/menus/${entityId}/permissions/impact`],
        ['patch', `/menus/${entityId}/permissions/${entityId}/status`],
      ] as const) {
        const response = request(app.getHttpServer())[method](path);
        if (authorization) {
          response.set('Authorization', authorization).set('x-test-authorized', 'true');
        }
        await response.expect(404);
      }
    }
  });
});
