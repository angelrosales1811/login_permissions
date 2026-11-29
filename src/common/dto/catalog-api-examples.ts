import { CatalogRelationsResponseDto } from './catalog-relations-response.dto';
import { CatalogUsersResponseDto } from './catalog-users-response.dto';
import { DiagramResponseDto } from './diagram-response.dto';

const exampleId = '676ba779-7c0e-406e-bfbf-ddacee9a769c';
const relatedId = '4a0d4cda-2053-48a5-9d6c-263c57175ab5';
const userId = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b';

export function catalogRelationsExample(entityType: string): CatalogRelationsResponseDto {
  const response: CatalogRelationsResponseDto = {
    entity_type: entityType,
    entity_id: exampleId,
    related_applications: [],
    related_roles: [],
    related_modules: [],
    related_resources: [],
    related_permissions: [],
    related_menus: [],
    related_menu_items: [],
    related_users: [],
  };

  const examples: Record<string, string> = {
    application: 'User Administration',
    role: 'User Administration',
    module: 'User Profile',
    resource: 'Read (444)',
    permission: 'Administrator',
    menu: 'Users',
  };
  const relatedLabel = examples[entityType];
  const item = {
    id: relatedId,
    label: relatedLabel ?? 'Related catalog item',
    active: true,
  };
  switch (entityType) {
    case 'application':
    case 'role':
      response.related_modules.push(item);
      break;
    case 'module':
      response.related_resources.push(item);
      break;
    case 'resource':
      response.related_permissions.push(item);
      break;
    case 'permission':
      response.related_roles.push(item);
      break;
    case 'menu':
      response.related_menu_items.push(item);
      break;
  }

  response.related_users = [
    {
      id: userId,
      username: null,
      email: 'user01@company.com',
      display_name: 'User One',
      active: true,
    },
  ];

  return response;
}

export function catalogUsersExample(entityType: string): CatalogUsersResponseDto {
  return {
    entity_type: entityType,
    entity_id: exampleId,
    total_users: 1,
    users: [
      {
        id: userId,
        username: null,
        email: 'user01@company.com',
        display_name: 'User One',
        active: true,
      },
    ],
  };
}

export function diagramExample(entityType: string): DiagramResponseDto {
  const examples: Record<
    string,
    { label: string; childType: string; childLabel: string; edgeLabel: string }
  > = {
    application: {
      label: 'IAM',
      childType: 'module',
      childLabel: 'User Administration',
      edgeLabel: 'related modules',
    },
    role: {
      label: 'Administrator',
      childType: 'module',
      childLabel: 'User Administration',
      edgeLabel: 'related modules',
    },
    module: {
      label: 'User Administration',
      childType: 'resource',
      childLabel: 'User Profile',
      edgeLabel: 'related resources',
    },
    resource: {
      label: 'User Profile',
      childType: 'permission',
      childLabel: 'Read (444)',
      edgeLabel: 'related permissions',
    },
    menu: {
      label: 'Administration',
      childType: 'menu_item',
      childLabel: 'Users',
      edgeLabel: 'related menu items',
    },
  };
  const example = examples[entityType] ?? {
    label: 'Catalog item',
    childType: 'related',
    childLabel: 'Related item',
    edgeLabel: 'related catalog item',
  };
  return {
    nodes: [
      {
        id: exampleId,
        type: entityType,
        label: example.label,
      },
      {
        id: relatedId,
        type: example.childType,
        label: example.childLabel,
      },
    ],
    edges: [
      {
        source: exampleId,
        target: relatedId,
        label: example.edgeLabel,
      },
    ],
    mermaid: `graph TD\n${entityType}_${exampleId.replace(/-/g, '_')}["${example.label}"] -->|${example.edgeLabel}| ${example.childType}_${relatedId.replace(/-/g, '_')}["${example.childLabel}"]`,
  };
}
