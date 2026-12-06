import { INestApplication, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { NavigationService } from '../navigation/navigation.service';
import { SessionsService } from '../sessions/sessions.service';
import { CompactTreeBuilder } from './services/builders/compact-tree.builder';
import { ExtendedTreeBuilder } from './services/builders/extended-tree.builder';
import { SimplifiedTreeBuilder } from './services/builders/simplified-tree.builder';
import { AsciiTreeRendererService } from './services/ascii-tree-renderer.service';
import { SystemTreeTxtExporterService } from './services/system-tree-txt-exporter.service';
import { TreeNodeMapper } from './services/tree-node.mapper';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('System tree TXT export integration', () => {
  let app: INestApplication<App>;
  const usersService = {
    getSystemTree: jest.fn(),
  };
  const treeRenderer = new AsciiTreeRendererService();
  const systemTreeTxtExporter = new SystemTreeTxtExporterService(
    new ExtendedTreeBuilder(treeRenderer),
    new SimplifiedTreeBuilder(treeRenderer),
    new CompactTreeBuilder(treeRenderer),
    new TreeNodeMapper()
  );
  const systemTree = {
    generatedAt: '2026-12-04T20:00:00.000Z',
    user: { id: 'user-id', email: 'user@example.com', fullName: 'Example User' },
    applications: [
      {
        id: 'application-id',
        code: 'portfolio',
        name: 'Portafolio Escolar',
        roles: [{ id: 'role-id', internalName: 'subscriber', externalName: 'Suscriptor' }],
        modules: [
          {
            id: 'module-id',
            internalName: 'projects',
            externalName: 'Proyectos',
            resources: [
              {
                id: 'resource-id',
                internalName: 'projects-resource',
                externalName: 'Proyectos',
                permissions: [
                  {
                    id: 'permission-id',
                    internalName: 'read',
                    externalName: 'Acceso de lectura',
                  },
                ],
              },
            ],
          },
        ],
        menus: [
          {
            id: 'menu-id',
            name: 'Navegación principal',
            items: [{ id: 'item-id', name: 'Inicio' }],
          },
        ],
      },
    ],
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    usersService.getSystemTree.mockResolvedValue(systemTree);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useValue: usersService },
        { provide: SystemTreeTxtExporterService, useValue: systemTreeTxtExporter },
        { provide: NavigationService, useValue: {} },
        { provide: SessionsService, useValue: {} },
        { provide: AuthService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it.each([
    ['extendido', 'SYSTEM TREE EXPORT'],
    ['simplificado', '[APPLICATION] Portafolio Escolar'],
    ['compacto', 'APP: Portafolio Escolar'],
  ])('downloads a %s TXT file with the expected headers', async (mode, content) => {
    const response = await request(app.getHttpServer())
      .get(`/users/123e4567-e89b-42d3-a456-426614174000/system-tree/export/txt/${mode}`)
      .expect(200);

    expect(response.headers['content-type']).toMatch(/^text\/plain/);
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename=system-tree-${mode}.txt`
    );
    expect(response.text).toContain(content);
    expect(usersService.getSystemTree).toHaveBeenCalledTimes(1);
    expect(usersService.getSystemTree).toHaveBeenCalledWith('123e4567-e89b-42d3-a456-426614174000');
  });

  it('exports all node types and navigation branches in compact mode', async () => {
    const response = await request(app.getHttpServer())
      .get('/users/123e4567-e89b-42d3-a456-426614174000/system-tree/export/txt/compacto')
      .expect(200);

    for (const label of [
      'USER: Example User',
      'APP: Portafolio Escolar',
      'ROLE: Suscriptor',
      'MOD: Proyectos',
      'RES: Proyectos',
      'PERM: Acceso de lectura',
      'MENU: Navegación principal',
      'ITEM: Inicio',
    ]) {
      expect(response.text).toContain(label);
    }

    expect(response.text).toContain('MENU: Navegación principal\n        └── ITEM: Inicio');
    expect(usersService.getSystemTree).toHaveBeenCalledTimes(1);
  });

  it('rejects an unsupported mode without building the tree', async () => {
    await request(app.getHttpServer())
      .get('/users/123e4567-e89b-42d3-a456-426614174000/system-tree/export/txt/xml')
      .expect(400);

    expect(usersService.getSystemTree).not.toHaveBeenCalled();
  });

  it('returns 404 when the requested user does not exist', async () => {
    usersService.getSystemTree.mockRejectedValueOnce(new NotFoundException('User not found'));

    await request(app.getHttpServer())
      .get('/users/123e4567-e89b-42d3-a456-426614174000/system-tree/export/txt/compacto')
      .expect(404);
  });

  it('rejects a tree with no applications', async () => {
    usersService.getSystemTree.mockResolvedValueOnce({ ...systemTree, applications: [] });

    await request(app.getHttpServer())
      .get('/users/123e4567-e89b-42d3-a456-426614174000/system-tree/export/txt/compacto')
      .expect(400);
  });
});
