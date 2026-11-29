import { Injectable } from '@nestjs/common';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import {
  DiagramEdgeDto,
  DiagramNodeDto,
  DiagramResponseDto,
} from '../../common/dto/diagram-response.dto';
import { CatalogEntityType, CatalogRelationsService } from './catalog-relations.service';

type RelationKey =
  | 'related_applications'
  | 'related_roles'
  | 'related_modules'
  | 'related_resources'
  | 'related_permissions'
  | 'related_menus'
  | 'related_menu_items';

const RELATION_NODE_TYPES: Array<[RelationKey, string]> = [
  ['related_applications', 'application'],
  ['related_roles', 'role'],
  ['related_modules', 'module'],
  ['related_resources', 'resource'],
  ['related_permissions', 'permission'],
  ['related_menus', 'menu'],
  ['related_menu_items', 'menu_item'],
];

@Injectable()
export class DiagramBuilderService {
  constructor(private readonly relationsService: CatalogRelationsService) {}

  buildApplicationDiagram(id: string, filters?: CatalogFilterDto): Promise<DiagramResponseDto> {
    return this.buildDiagram('application', id, filters);
  }

  buildRoleDiagram(id: string, filters?: CatalogFilterDto): Promise<DiagramResponseDto> {
    return this.buildDiagram('role', id, filters);
  }

  buildModuleDiagram(id: string, filters?: CatalogFilterDto): Promise<DiagramResponseDto> {
    return this.buildDiagram('module', id, filters);
  }

  buildResourceDiagram(id: string, filters?: CatalogFilterDto): Promise<DiagramResponseDto> {
    return this.buildDiagram('resource', id, filters);
  }

  buildMenuDiagram(id: string, filters?: CatalogFilterDto): Promise<DiagramResponseDto> {
    return this.buildDiagram('menu', id, filters);
  }

  private async buildDiagram(
    entityType: CatalogEntityType,
    id: string,
    filters?: CatalogFilterDto
  ): Promise<DiagramResponseDto> {
    const includeInactive = filters?.includeInactive === true;
    const [entity, relations] = await Promise.all([
      this.relationsService.getEntitySummary(entityType, id, includeInactive),
      this.getRelations(entityType, id, filters),
    ]);

    const nodes = new Map<string, DiagramNodeDto>();
    nodes.set(entity.id, {
      id: entity.id,
      type: entityType,
      label: entity.label,
    });

    const edges: DiagramEdgeDto[] = [];
    for (const [relationKey, nodeType] of RELATION_NODE_TYPES) {
      for (const related of relations[relationKey]) {
        nodes.set(related.id, {
          id: related.id,
          type: nodeType,
          label: related.label,
        });
        edges.push({
          source: entity.id,
          target: related.id,
          label: relationKey.replaceAll('_', ' '),
        });
      }
    }

    for (const user of relations.related_users) {
      nodes.set(user.id, {
        id: user.id,
        type: 'user',
        label: user.display_name ?? user.email,
      });
      edges.push({
        source: entity.id,
        target: user.id,
        label: 'related users',
      });
    }

    const nodeList = [...nodes.values()];
    const mermaidLines = ['graph TD'];
    for (const node of nodeList) {
      mermaidLines.push(`${this.mermaidId(node)}["${this.escapeMermaid(node.label)}"]`);
    }
    for (const edge of edges) {
      const source = nodes.get(edge.source);
      const target = nodes.get(edge.target);
      if (source && target) {
        mermaidLines.push(
          `${this.mermaidId(source)} -->|${this.escapeMermaid(edge.label)}| ${this.mermaidId(target)}`
        );
      }
    }

    return {
      nodes: nodeList,
      edges,
      mermaid: mermaidLines.join('\n'),
    };
  }

  private getRelations(entityType: CatalogEntityType, id: string, filters?: CatalogFilterDto) {
    switch (entityType) {
      case 'application':
        return this.relationsService.getApplicationRelations(id, filters);
      case 'role':
        return this.relationsService.getRoleRelations(id, filters);
      case 'module':
        return this.relationsService.getModuleRelations(id, filters);
      case 'resource':
        return this.relationsService.getResourceRelations(id, filters);
      case 'menu':
        return this.relationsService.getMenuRelations(id, filters);
      default:
        throw new Error(`Unsupported diagram entity type: ${entityType}`);
    }
  }

  private mermaidId(node: DiagramNodeDto): string {
    return `${node.type}_${node.id.replace(/-/g, '_')}`;
  }

  private escapeMermaid(value: string): string {
    return value.replace(/"/g, '&quot;').replace(/\n/g, ' ');
  }
}
