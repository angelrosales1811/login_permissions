import { BadRequestException, Injectable } from '@nestjs/common';
import {
  SystemTreeExportCounts,
  SystemTreeExportDocument,
  SystemTreeExportNode,
} from '../types/system-tree-export.types';

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getString(record: RecordValue, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }

  return '-';
}

function getRecords(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function createNode(
  record: RecordValue,
  entityType: string,
  internalNameKeys: string[],
  externalNameKeys: string[],
  children: SystemTreeExportNode[],
  counts: SystemTreeExportCounts
): SystemTreeExportNode {
  switch (entityType) {
    case 'APPLICATION':
      counts.applications += 1;
      break;
    case 'ROLE':
      counts.roles += 1;
      break;
    case 'MODULE':
      counts.modules += 1;
      break;
    case 'RESOURCE':
      counts.resources += 1;
      break;
    case 'PERMISSION':
      counts.permissions += 1;
      break;
    case 'MENU':
      counts.menus += 1;
      break;
    case 'MENU_ITEM':
      counts.menu_items += 1;
      break;
    default:
      break;
  }

  return {
    entityType,
    id: getString(record, 'id'),
    internalName: getString(record, ...internalNameKeys),
    externalName: getString(record, ...externalNameKeys),
    children,
  };
}

function createCounts(): SystemTreeExportCounts {
  return {
    applications: 0,
    roles: 0,
    modules: 0,
    resources: 0,
    permissions: 0,
    menus: 0,
    menu_items: 0,
  };
}

export function createSystemTreeExportDocument(tree: unknown): SystemTreeExportDocument {
  if (!isRecord(tree) || !isRecord(tree.user) || !Array.isArray(tree.applications)) {
    throw new BadRequestException('El árbol del sistema tiene un formato inválido');
  }

  const applications = getRecords(tree.applications);
  if (applications.length === 0) {
    throw new BadRequestException('No hay datos de acceso para exportar');
  }

  const counts = createCounts();
  const applicationNodes = applications.map((application) => {
    const roles = getRecords(application.roles).map((role) =>
      createNode(
        role,
        'ROLE',
        ['internalName', 'internal_name'],
        ['externalName', 'external_name'],
        [],
        counts
      )
    );
    const modules = getRecords(application.modules).map((module) => {
      const resources = getRecords(module.resources).map((resource) => {
        const permissions = getRecords(resource.permissions).map((permission) =>
          createNode(
            permission,
            'PERMISSION',
            ['internalName', 'internal_name'],
            ['externalName', 'external_name'],
            [],
            counts
          )
        );

        return createNode(
          resource,
          'RESOURCE',
          ['internalName', 'internal_name'],
          ['externalName', 'external_name'],
          permissions,
          counts
        );
      });

      return createNode(
        module,
        'MODULE',
        ['internalName', 'internal_name'],
        ['externalName', 'external_name'],
        resources,
        counts
      );
    });
    const menus = getRecords(application.menus).map((menu) => {
      const items = getRecords(menu.items).map((item) =>
        createNode(
          item,
          'MENU_ITEM',
          ['internalName', 'internal_name'],
          ['externalName', 'external_name', 'name'],
          [],
          counts
        )
      );

      return createNode(
        menu,
        'MENU',
        ['internalName', 'internal_name'],
        ['externalName', 'external_name', 'name'],
        items,
        counts
      );
    });

    return createNode(
      application,
      'APPLICATION',
      ['internalName', 'internal_name', 'code'],
      ['externalName', 'external_name', 'name'],
      [...roles, ...modules, ...menus],
      counts
    );
  });

  return {
    generatedAt: getString(tree, 'generatedAt'),
    user: {
      fullName: getString(tree.user, 'fullName', 'full_name'),
      email: getString(tree.user, 'email'),
    },
    counts,
    root: createNode(
      tree.user,
      'USER',
      ['email'],
      ['fullName', 'full_name'],
      applicationNodes,
      counts
    ),
  };
}

@Injectable()
export class TreeNodeMapper {
  map(tree: unknown): SystemTreeExportDocument {
    return createSystemTreeExportDocument(tree);
  }
}
