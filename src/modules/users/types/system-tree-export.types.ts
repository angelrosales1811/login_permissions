export const TREE_EXPORT_MODES = ['extendido', 'simplificado', 'compacto'] as const;

export type TreeExportMode = (typeof TREE_EXPORT_MODES)[number];

export function isTreeExportMode(value: string): value is TreeExportMode {
  return TREE_EXPORT_MODES.some((mode) => mode === value);
}

export interface SystemTreeExportNode {
  entityType: string;
  id: string;
  internalName: string;
  externalName: string;
  children: SystemTreeExportNode[];
}

export interface SystemTreeExportCounts {
  applications: number;
  roles: number;
  modules: number;
  resources: number;
  permissions: number;
  menus: number;
  menu_items: number;
}

export interface SystemTreeExportDocument {
  generatedAt: string;
  user: {
    fullName: string;
    email: string;
  };
  counts: SystemTreeExportCounts;
  root: SystemTreeExportNode;
}
