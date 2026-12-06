import { BadRequestException } from '@nestjs/common';
import { CompactTreeBuilder } from './builders/compact-tree.builder';
import { ExtendedTreeBuilder } from './builders/extended-tree.builder';
import { SimplifiedTreeBuilder } from './builders/simplified-tree.builder';
import { AsciiTreeRendererService } from './ascii-tree-renderer.service';
import { SystemTreeTxtExporterService } from './system-tree-txt-exporter.service';
import { TreeNodeMapper } from './tree-node.mapper';

describe('SystemTreeTxtExporterService', () => {
  let exporter: SystemTreeTxtExporterService;
  let treeRenderer: AsciiTreeRendererService;

  const tree = {
    generatedAt: '2026-12-04T20:00:00.000Z',
    user: {
      id: 'user-id',
      email: 'user@example.com',
      fullName: 'Example User',
    },
    applications: [
      {
        id: 'application-one',
        code: 'portfolio',
        name: 'Portafolio Escolar',
        roles: [
          { id: 'role-one', internalName: 'subscriber', externalName: 'Suscriptor' },
          { id: 'role-two', internalName: 'editor', externalName: 'Editor' },
        ],
        modules: [
          {
            id: 'module-one',
            internalName: 'home',
            externalName: 'Inicio',
            resources: [
              {
                id: 'resource-one',
                internalName: 'home-resource',
                externalName: 'Inicio',
                permissions: [
                  {
                    id: 'permission-one',
                    internalName: 'guest-access',
                    externalName: 'Acceso Invitado',
                  },
                  {
                    id: 'permission-two',
                    internalName: 'member-access',
                    externalName: 'Acceso Miembro',
                  },
                ],
              },
            ],
          },
          {
            id: 'module-two',
            internalName: 'profile',
            externalName: 'Perfil',
            resources: [
              {
                id: 'resource-two',
                internalName: 'profile-resource',
                externalName: 'Perfil',
                permissions: [],
              },
            ],
          },
        ],
        menus: [
          {
            id: 'menu-one',
            name: 'Navegación principal',
            items: [
              { id: 'item-one', name: 'Inicio' },
              { id: 'item-two', name: 'Mi perfil' },
            ],
          },
          { id: 'menu-two', name: 'Navegación secundaria', items: [] },
        ],
      },
      {
        id: 'application-two',
        code: 'iam',
        name: 'Administración',
        roles: [{ id: 'role-three', internalName: 'admin', externalName: 'Administrador' }],
        modules: [
          {
            id: 'module-three',
            internalName: 'users',
            externalName: 'Usuarios',
            resources: [],
          },
        ],
        menus: [
          {
            id: 'menu-three',
            name: 'Administración',
            items: [{ id: 'item-three', name: 'Usuarios' }],
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    treeRenderer = new AsciiTreeRendererService();
    exporter = new SystemTreeTxtExporterService(
      new ExtendedTreeBuilder(treeRenderer),
      new SimplifiedTreeBuilder(treeRenderer),
      new CompactTreeBuilder(treeRenderer),
      new TreeNodeMapper()
    );
  });

  it('rejects an empty access tree, including a user without roles', async () => {
    const emptyTree = { ...tree, applications: [] };

    await expect(exporter.exportExtended(emptyTree)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('counts entities across multiple applications, modules, and menus', async () => {
    const output = (await exporter.exportExtended(tree)).toString('utf8');

    expect(output).toContain('Applications: 2');
    expect(output).toContain('Roles: 3');
    expect(output).toContain('Modules: 3');
    expect(output).toContain('Resources: 2');
    expect(output).toContain('Permissions: 2');
    expect(output).toContain('Menus: 3');
    expect(output).toContain('MenuItems: 3');
  });

  it('renders the extended hierarchy with IDs and entity metadata', async () => {
    const output = (await exporter.exportExtended(tree)).toString('utf8');

    expect(output).toContain('├── APPLICATION\n│   ├── ID: application-one');
    expect(output).toContain('INTERNAL_NAME: portfolio');
    expect(output).toContain('EXTERNAL_NAME: Portafolio Escolar');
    expect(output).toContain('TYPE: APPLICATION');
    expect(output).toContain('└── MENU_ITEM');
    expect(output).toContain('ID: item-three');
    expect(output).toContain('│   ├── MODULE\n│   │   ├── ID: module-one');
    expect(output).toContain('│   │   └── RESOURCE\n│   │       ├── ID: resource-one');
    expect(output).toContain('│   │       ├── PERMISSION\n│   │       │   ├── ID: permission-one');
    expect(output).toContain('│   │       └── PERMISSION\n│   │           ├── ID: permission-two');
  });

  it('renders simplified labels without IDs or internal names', async () => {
    const output = (await exporter.exportSimplified(tree)).toString('utf8');

    expect(output).toContain('[APPLICATION] Portafolio Escolar');
    expect(output).toContain('[ROLE] Suscriptor');
    expect(output).toContain('[MODULE] Inicio');
    expect(output).toContain('[RESOURCE] Inicio');
    expect(output).toContain('[PERMISSION] Acceso Invitado');
    expect(output).not.toContain('application-one');
    expect(output).not.toContain('INTERNAL_NAME');
    expect(output).not.toContain('[USER]');
    expect(output).toContain('Example User\n├── [APPLICATION] Portafolio Escolar');
    expect(output).toContain('└── [APPLICATION] Administración');
  });

  it('renders compact labels with short entity types and without metadata', async () => {
    const output = (await exporter.exportCompact(tree)).toString('utf8');

    expect(output).toContain('USER: Example User');
    expect(output).toContain('APP: Portafolio Escolar');
    expect(output).toContain('ROLE: Suscriptor');
    expect(output).toContain('MOD: Inicio');
    expect(output).toContain('RES: Inicio');
    expect(output).toContain('PERM: Acceso Invitado');
    expect(output).toContain('MENU: Navegación principal');
    expect(output).toContain('ITEM: Inicio');
    expect(output).not.toContain('application-one');
    expect(output).not.toContain('INTERNAL_NAME');
    expect(output).not.toContain('[APPLICATION]');
    expect(output).toContain('USER: Example User\n├── APP: Portafolio Escolar');
    expect(output).toContain('└── APP: Administración');
  });

  it('preserves every simplified label and branch in compact mode', async () => {
    const simplified = (await exporter.exportSimplified(tree)).toString('utf8');
    const compact = (await exporter.exportCompact(tree)).toString('utf8');
    const simplifiedLines = simplified.split('\n').map((line) => line.replace(/\[[A-Z_]+\] /, ''));
    const compactLines = compact
      .split('\n')
      .map((line) => line.replace(/\b(?:USER|APP|ROLE|MOD|RES|PERM|MENU|ITEM): /, ''));

    expect(compactLines).toEqual(simplifiedLines);
  });

  it('preserves application, module, resource, permission, and menu hierarchy in simplified mode', async () => {
    const singleApplicationTree = {
      ...tree,
      applications: [tree.applications[0]],
    };
    const output = (await exporter.exportSimplified(singleApplicationTree)).toString('utf8');

    expect(output).toContain(
      [
        'Example User',
        '└── [APPLICATION] Portafolio Escolar',
        '    ├── [ROLE] Suscriptor',
        '    ├── [ROLE] Editor',
        '    ├── [MODULE] Inicio',
        '    │   └── [RESOURCE] Inicio',
        '    │       ├── [PERMISSION] Acceso Invitado',
        '    │       └── [PERMISSION] Acceso Miembro',
        '    ├── [MODULE] Perfil',
        '    │   └── [RESOURCE] Perfil',
        '    ├── [MENU] Navegación principal',
        '    │   ├── [MENU_ITEM] Inicio',
        '    │   └── [MENU_ITEM] Mi perfil',
        '    └── [MENU] Navegación secundaria',
      ].join('\n')
    );
  });

  it('preserves module/resource/permission and menu/item branches in compact mode', async () => {
    const singleApplicationTree = {
      ...tree,
      applications: [tree.applications[0]],
    };
    const output = (await exporter.exportCompact(singleApplicationTree)).toString('utf8');

    expect(output).toContain(
      [
        'Example User',
        '└── APP: Portafolio Escolar',
        '    ├── ROLE: Suscriptor',
        '    ├── ROLE: Editor',
        '    ├── MOD: Inicio',
        '    │   └── RES: Inicio',
        '    │       ├── PERM: Acceso Invitado',
        '    │       └── PERM: Acceso Miembro',
        '    ├── MOD: Perfil',
        '    │   └── RES: Perfil',
        '    ├── MENU: Navegación principal',
        '    │   ├── ITEM: Inicio',
        '    │   └── ITEM: Mi perfil',
        '    └── MENU: Navegación secundaria',
      ].join('\n')
    );
  });

  it('renders one role and one menu item under their owning application', async () => {
    const application = tree.applications[0];
    const singleApplicationTree = {
      ...tree,
      applications: [
        {
          ...application,
          roles: [application.roles[0]],
          modules: [],
          menus: [{ ...application.menus[0], items: [application.menus[0].items[0]] }],
        },
      ],
    };

    const output = (await exporter.exportCompact(singleApplicationTree)).toString('utf8');

    expect(output).toContain(
      [
        'USER: Example User',
        '└── APP: Portafolio Escolar',
        '    ├── ROLE: Suscriptor',
        '    └── MENU: Navegación principal',
        '        └── ITEM: Inicio',
      ].join('\n')
    );
  });

  it('keeps a shared permission visible under each resource that references it', async () => {
    const application = tree.applications[0];
    const sharedPermission = application.modules[0].resources[0].permissions[0];
    const singleApplicationTree = {
      ...tree,
      applications: [
        {
          ...application,
          modules: [
            ...application.modules,
            {
              id: 'module-three',
              internalName: 'shared',
              externalName: 'Compartido',
              resources: [
                {
                  id: 'resource-three',
                  internalName: 'shared-resource',
                  externalName: 'Recurso compartido',
                  permissions: [sharedPermission],
                },
              ],
            },
          ],
        },
      ],
    };

    const output = (await exporter.exportCompact(singleApplicationTree)).toString('utf8');

    expect(output.match(/PERM: Acceso Invitado/g)).toHaveLength(2);
    expect(output).toContain('MOD: Compartido\n    │   └── RES: Recurso compartido');
  });

  it('dispatches the selected export mode', async () => {
    const output = (await exporter.export(tree, 'compacto')).toString('utf8');

    expect(output).toContain('Portafolio Escolar');
    expect(output).toContain('APP: Portafolio Escolar');
  });
});
