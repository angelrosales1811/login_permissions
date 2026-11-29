import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Unique('uq_role_modules_role_module', ['role_id', 'module_id'])
@Entity({
  schema: 'public',
  name: 'role_modules',
})
export class RoleModule {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  role_id!: string;

  @Column()
  module_id!: string;

  @Column()
  application_id!: string;

  @Column({
    default: true,
  })
  active!: boolean;

  @Column({
    nullable: true,
  })
  created_by?: string;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  created_at?: Date;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  updated_by?: string;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  updated_at?: Date;

  @Column({
    nullable: true,
  })
  ip_creation?: string;

  @Column({
    nullable: true,
  })
  ip_update?: string;
}
