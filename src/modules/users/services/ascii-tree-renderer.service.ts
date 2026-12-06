import { Injectable } from '@nestjs/common';
import { TreeExportMode, SystemTreeExportNode } from '../types/system-tree-export.types';

type TreeEntry = { kind: 'label'; value: string } | { kind: 'node'; value: SystemTreeExportNode };

@Injectable()
export class AsciiTreeRendererService {
  render(root: SystemTreeExportNode, mode: TreeExportMode): string {
    const lines: string[] = [];
    this.renderNode(root, mode, '', true, true, lines);
    return lines.join('\n');
  }

  private renderNode(
    node: SystemTreeExportNode,
    mode: TreeExportMode,
    prefix: string,
    isLast: boolean,
    isRoot: boolean,
    lines: string[]
  ): void {
    const [label, ...metadata] = this.buildNodeLabel(node, mode);
    const branch = isRoot ? '' : `${prefix}${isLast ? '└── ' : '├── '}`;
    lines.push(`${branch}${label}`);

    const entries: TreeEntry[] = [
      ...metadata.map((value) => ({ kind: 'label' as const, value })),
      ...node.children.map((value) => ({ kind: 'node' as const, value })),
    ];
    const childPrefix = isRoot ? '' : `${prefix}${isLast ? '    ' : '│   '}`;

    entries.forEach((entry, index) => {
      const entryIsLast = index === entries.length - 1;
      if (entry.kind === 'label') {
        lines.push(`${childPrefix}${entryIsLast ? '└── ' : '├── '}${entry.value}`);
        return;
      }

      this.renderNode(entry.value, mode, childPrefix, entryIsLast, false, lines);
    });
  }

  private buildNodeLabel(node: SystemTreeExportNode, mode: TreeExportMode): string[] {
    switch (mode) {
      case 'extendido':
        return [
          node.entityType,
          `ID: ${node.id}`,
          `INTERNAL_NAME: ${node.internalName}`,
          `EXTERNAL_NAME: ${node.externalName}`,
          `TYPE: ${node.entityType}`,
        ];
      case 'simplificado':
        return [
          node.entityType === 'USER'
            ? node.externalName
            : `[${node.entityType}] ${node.externalName}`,
        ];
      case 'compacto':
        return [`${this.compactEntityType(node.entityType)}: ${node.externalName}`];
    }
  }

  private compactEntityType(entityType: string): string {
    switch (entityType) {
      case 'APPLICATION':
        return 'APP';
      case 'MODULE':
        return 'MOD';
      case 'RESOURCE':
        return 'RES';
      case 'PERMISSION':
        return 'PERM';
      case 'MENU_ITEM':
        return 'ITEM';
      default:
        return entityType;
    }
  }
}
