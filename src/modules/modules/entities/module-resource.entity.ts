import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Unique('uq_module_resources_module_resource', ['module_id', 'resource_id'])
@Entity({
  schema: 'public',
  name: 'module_resources',
})
export class ModuleResource {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  module_id!: string;

  @Column()
  resource_id!: string;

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
