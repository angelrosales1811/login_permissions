import { BadRequestException, Injectable } from '@nestjs/common';
import { SystemTreeExporter } from '../interfaces/system-tree-exporter.interface';
import { TreeExportMode } from '../types/system-tree-export.types';
import { CompactTreeBuilder } from './builders/compact-tree.builder';
import { ExtendedTreeBuilder } from './builders/extended-tree.builder';
import { SimplifiedTreeBuilder } from './builders/simplified-tree.builder';
import { TreeNodeMapper } from './tree-node.mapper';

@Injectable()
export class SystemTreeTxtExporterService implements SystemTreeExporter {
  constructor(
    private readonly extendedTreeBuilder: ExtendedTreeBuilder,
    private readonly simplifiedTreeBuilder: SimplifiedTreeBuilder,
    private readonly compactTreeBuilder: CompactTreeBuilder,
    private readonly treeNodeMapper: TreeNodeMapper
  ) {}

  export(tree: unknown, mode: TreeExportMode = 'extendido'): Promise<Buffer> {
    switch (mode) {
      case 'extendido':
        return this.exportExtended(tree);
      case 'simplificado':
        return this.exportSimplified(tree);
      case 'compacto':
        return this.exportCompact(tree);
      default:
        throw new BadRequestException(`Modo de exportación inválido: ${String(mode)}`);
    }
  }

  exportExtended(tree: unknown): Promise<Buffer> {
    return Promise.resolve().then(() => {
      const document = this.treeNodeMapper.map(tree);
      return Buffer.from(this.extendedTreeBuilder.build(document), 'utf8');
    });
  }

  exportSimplified(tree: unknown): Promise<Buffer> {
    return Promise.resolve().then(() => {
      const document = this.treeNodeMapper.map(tree);
      return Buffer.from(this.simplifiedTreeBuilder.build(document), 'utf8');
    });
  }

  exportCompact(tree: unknown): Promise<Buffer> {
    return Promise.resolve().then(() => {
      const document = this.treeNodeMapper.map(tree);
      return Buffer.from(this.compactTreeBuilder.build(document), 'utf8');
    });
  }
}
