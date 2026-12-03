import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { AuditableEntity } from '../../../common/interfaces/auditable-entity.interface';

@Entity({
  schema: 'public',
  name: 'menu_items',
})
export class MenuItemEntity implements AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Deprecated - usar menu_menu_items.
  @Column({
    name: 'menu_id',
    type: 'uuid',
    nullable: true,
    select: false,
  })
  menuId?: string | null;

  @Column({
    name: 'internal_name',
  })
  internalName!: string;

  @Column({
    name: 'external_name',
  })
  externalName!: string;

  @Column({
    nullable: true,
  })
  route?: string;

  @Column({
    nullable: true,
  })
  icon?: string;

  // Deprecated - usar menu_menu_items.
  @Column({
    name: 'display_order',
    type: 'integer',
    nullable: true,
    select: false,
  })
  displayOrder?: number | null;

  @Column()
  active!: boolean;

  @Column({
    name: 'module_id',
    nullable: true,
  })
  moduleId?: string;

  @Column({
    name: 'application_id',
  })
  applicationId!: string;

  @Column({
    name: 'created_by',
    type: 'uuid',
    nullable: true,
  })
  created_by?: string | null;

  @Column({
    name: 'created_at',
    type: 'timestamptz',
    nullable: true,
  })
  created_at?: Date | null;

  @Column({
    name: 'updated_by',
    type: 'uuid',
    nullable: true,
  })
  updated_by?: string | null;

  @Column({
    name: 'updated_at',
    type: 'timestamptz',
    nullable: true,
  })
  updated_at?: Date | null;

  @Column({
    name: 'ip_creation',
    type: 'varchar',
    length: 45,
    nullable: true,
  })
  ip_creation?: string | null;

  @Column({
    name: 'ip_update',
    type: 'varchar',
    length: 45,
    nullable: true,
  })
  ip_update?: string | null;
}
