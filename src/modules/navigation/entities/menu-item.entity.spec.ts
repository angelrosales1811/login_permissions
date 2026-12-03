import { getMetadataArgsStorage } from 'typeorm';
import { MenuItemEntity } from './menu-item.entity';

describe('MenuItemEntity legacy columns', () => {
  it('declares explicit PostgreSQL types while keeping the columns nullable and hidden', () => {
    const columns = getMetadataArgsStorage().columns.filter(
      (column) => column.target === MenuItemEntity
    );
    const menuId = columns.find((column) => column.propertyName === 'menuId');
    const displayOrder = columns.find((column) => column.propertyName === 'displayOrder');

    expect(menuId?.options).toMatchObject({
      type: 'uuid',
      nullable: true,
      select: false,
    });
    expect(displayOrder?.options).toMatchObject({
      type: 'integer',
      nullable: true,
      select: false,
    });
  });
});
