import { Injectable } from '@nestjs/common';
import { SystemTreeExportDocument } from '../../types/system-tree-export.types';
import { AsciiTreeRendererService } from '../ascii-tree-renderer.service';

@Injectable()
export class SimplifiedTreeBuilder {
  constructor(private readonly treeRenderer: AsciiTreeRendererService) {}

  build(document: SystemTreeExportDocument): string {
    return `${this.treeRenderer.render(document.root, 'simplificado')}\n`;
  }
}
