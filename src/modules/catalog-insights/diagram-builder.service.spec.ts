import { Test } from '@nestjs/testing';
import { CatalogRelationsService } from './catalog-relations.service';
import { DiagramBuilderService } from './diagram-builder.service';

describe('DiagramBuilderService', () => {
  it('builds a reusable node/edge graph and Mermaid representation', async () => {
    const relationsService = {
      getEntitySummary: jest.fn().mockResolvedValue({
        id: 'app-1',
        label: 'IAM',
        active: true,
      }),
      getApplicationRelations: jest.fn().mockResolvedValue({
        entity_type: 'application',
        entity_id: 'app-1',
        related_applications: [],
        related_roles: [],
        related_modules: [{ id: 'module-1', label: 'Users', active: true }],
        related_resources: [],
        related_permissions: [],
        related_menus: [],
        related_menu_items: [],
        related_users: [],
      }),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        DiagramBuilderService,
        { provide: CatalogRelationsService, useValue: relationsService },
      ],
    }).compile();
    const service = moduleRef.get(DiagramBuilderService);

    const result = await service.buildApplicationDiagram('app-1');

    expect(result.nodes).toEqual([
      { id: 'app-1', type: 'application', label: 'IAM' },
      { id: 'module-1', type: 'module', label: 'Users' },
    ]);
    expect(result.edges).toEqual([
      {
        source: 'app-1',
        target: 'module-1',
        label: 'related modules',
      },
    ]);
    expect(result.mermaid).toContain('graph TD');
    expect(result.mermaid).toContain('related modules');
    await moduleRef.close();
  });

  it('does not duplicate a shared Menu Item node in a catalog diagram', async () => {
    const sharedItem = { id: 'item-1', label: 'Shared item', active: true };
    const relationsService = {
      getEntitySummary: jest.fn().mockResolvedValue({
        id: 'menu-1',
        label: 'Menu',
        active: true,
      }),
      getMenuRelations: jest.fn().mockResolvedValue({
        entity_type: 'menu',
        entity_id: 'menu-1',
        related_applications: [],
        related_roles: [],
        related_modules: [],
        related_resources: [],
        related_permissions: [],
        related_menus: [],
        related_menu_items: [sharedItem, sharedItem],
        related_users: [],
      }),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        DiagramBuilderService,
        { provide: CatalogRelationsService, useValue: relationsService },
      ],
    }).compile();
    const service = moduleRef.get(DiagramBuilderService);

    const result = await service.buildMenuDiagram('menu-1');

    expect(result.nodes.filter((node) => node.id === 'item-1')).toHaveLength(1);
    await moduleRef.close();
  });
});
