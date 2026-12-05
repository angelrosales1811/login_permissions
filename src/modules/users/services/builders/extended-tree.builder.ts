import { Injectable } from '@nestjs/common';
import { SystemTreeExportDocument } from '../../types/system-tree-export.types';
import { AsciiTreeRendererService } from '../ascii-tree-renderer.service';

@Injectable()
export class ExtendedTreeBuilder {
  constructor(private readonly treeRenderer: AsciiTreeRendererService) {}

  build(document: SystemTreeExportDocument): string {
    const lines = [
      '====================================================',
      'SYSTEM TREE EXPORT',
      '====================================================',
      '',
      'Generated At:',
      document.generatedAt,
      '',
      'User:',
      document.user.fullName,
      '',
      'Email:',
      document.user.email,
      '',
      `Applications: ${document.counts.applications}`,
      `Roles: ${document.counts.roles}`,
      `Modules: ${document.counts.modules}`,
      `Resources: ${document.counts.resources}`,
      `Permissions: ${document.counts.permissions}`,
      `Menus: ${document.counts.menus}`,
      `MenuItems: ${document.counts.menu_items}`,
      '',
      '====================================================',
      '',
    ];

    lines.push(this.treeRenderer.render(document.root, 'extendido'));
    return `${lines.join('\n')}\n`;
  }
}
