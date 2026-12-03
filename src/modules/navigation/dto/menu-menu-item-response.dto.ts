import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MenuMenuItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  menuId!: string;

  @ApiProperty({ format: 'uuid' })
  menuItemId!: string;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  description!: string | null;

  @ApiProperty({ minimum: 0 })
  displayOrder!: number;

  @ApiProperty()
  active!: boolean;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  created_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: Date;

  @ApiPropertyOptional({ nullable: true, maxLength: 45 })
  ip_creation!: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 45 })
  ip_update!: string | null;
}
