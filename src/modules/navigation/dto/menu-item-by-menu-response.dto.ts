import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MenuItemByMenuResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Llave primaria de la asociación menú-elemento.' })
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'Identificador del menú.' })
  menu_id!: string;

  @ApiProperty({ format: 'uuid', description: 'Identificador del Menu Item.' })
  menu_item_id!: string;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ description: 'Nombre visible del menú.' })
  menu_name!: string;

  @ApiProperty({ description: 'Nombre visible del Menu Item.' })
  menu_item_name!: string;

  @ApiProperty({ description: 'Nombre de la aplicación vinculada por application_id.' })
  application_name!: string;

  @ApiProperty({ type: Number, description: 'Orden de la asociación dentro del menú.' })
  display_order!: number;

  @ApiProperty({ type: String, nullable: true, description: 'Descripción de la asociación.' })
  description!: string | null;

  @ApiProperty({ description: 'Estado de la asociación entre el menú y el Menu Item.' })
  active!: boolean;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  created_by?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  created_at?: Date | null;

  @ApiPropertyOptional({ maxLength: 45, nullable: true })
  ip_creation?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  updated_by?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  updated_at?: Date | null;

  @ApiPropertyOptional({ maxLength: 45, nullable: true })
  ip_update?: string | null;
}
