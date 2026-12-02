import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Unique('uq_role_menus_role_menu', ['role_id', 'menu_id'])
@Entity({
  schema: 'public',
  name: 'role_menus',
})
export class RoleMenu {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  role_id!: string;

  @Column()
  menu_id!: string;

  @Column()
  application_id!: string;

  @Column({ default: true })
  active!: boolean;

  @Column({ nullable: true })
  created_by?: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  created_at!: Date;

  @Column({ type: 'uuid', nullable: true })
  updated_by?: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  updated_at!: Date;

  @Column({ nullable: true })
  ip_creation?: string;

  @Column({ nullable: true })
  ip_update?: string;
}
