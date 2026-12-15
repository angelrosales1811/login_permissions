import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MenuItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ maxLength: 100 })
  internal_name!: string;

  @ApiProperty({ maxLength: 150 })
  external_name!: string;

  @ApiPropertyOptional({ nullable: true })
  route?: string | null;

  @ApiPropertyOptional({ nullable: true })
  icon?: string | null;

  @ApiProperty()
  active!: boolean;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  moduleId?: string | null;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  created_by?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  created_at?: Date | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  updated_by?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  updated_at?: Date | null;

  @ApiPropertyOptional({ maxLength: 45, nullable: true })
  ip_creation?: string | null;

  @ApiPropertyOptional({ maxLength: 45, nullable: true })
  ip_update?: string | null;
}
