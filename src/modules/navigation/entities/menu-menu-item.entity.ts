import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { AuditableEntity } from '../../../common/interfaces/auditable-entity.interface';

@Unique('uq_menu_menu_items_menu_item', ['menuId', 'menuItemId'])
@Entity({
  schema: 'public',
  name: 'menu_menu_items',
})
export class MenuMenuItem implements AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'menu_id', type: 'uuid' })
  menuId!: string;

  @Column({ name: 'menu_item_id', type: 'uuid' })
  menuItemId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description?: string | null;

  @Column({ name: 'display_order', type: 'integer' })
  displayOrder!: number;

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  created_by?: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  created_at!: Date;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updated_by?: string | null;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updated_at!: Date;

  @Column({ name: 'ip_creation', type: 'varchar', length: 45, nullable: true })
  ip_creation?: string | null;

  @Column({ name: 'ip_update', type: 'varchar', length: 45, nullable: true })
  ip_update?: string | null;
}
