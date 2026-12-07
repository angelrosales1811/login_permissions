import { getMetadataArgsStorage } from 'typeorm';
import { MenuItemEntity } from './menu-item.entity';

describe('MenuItemEntity schema', () => {
  it('maps item fields without the menu association column or entity relation', () => {
    const columns = getMetadataArgsStorage().columns.filter(
      (column) => column.target === MenuItemEntity
    );
    const columnNames = columns.map((column) => column.options.name ?? column.propertyName);
    const relations = getMetadataArgsStorage().relations.filter(
      (relation) => relation.target === MenuItemEntity
    );

    expect(columnNames).toEqual([
      'id',
      'internal_name',
      'external_name',
      'route',
      'icon',
      'active',
      'module_id',
      'application_id',
      'created_by',
      'created_at',
      'updated_by',
      'updated_at',
      'ip_creation',
      'ip_update',
    ]);
    expect(relations).toHaveLength(0);
  });
});
