import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Application } from '../../applications/entities/application.entity';

@Entity({
  schema: 'public',
  name: 'roles',
})
export class Role {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    name: 'application_id',
    type: 'uuid',
  })
  applicationId!: string;

  @ManyToOne(() => Application, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'application_id',
    referencedColumnName: 'id',
  })
  application!: Application;

  @Column()
  internal_name!: string;

  @Column()
  external_name!: string;

  @Column({
    nullable: true,
  })
  description?: string;

  @Column({
    default: true,
  })
  active!: boolean;
  @Column({
    nullable: true,
  })
  created_by?: string;

  @Column({
    nullable: true,
  })
  created_at?: Date;

  @Column({
    nullable: true,
  })
  updated_by?: string;

  @Column({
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
