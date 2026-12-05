export interface SystemTreeExporter {
  export(tree: unknown): Promise<Buffer>;
}
