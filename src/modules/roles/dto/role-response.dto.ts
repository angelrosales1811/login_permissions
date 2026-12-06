import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RoleResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty()
  internal_name!: string;

  @ApiProperty()
  external_name!: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty()
  active!: boolean;
}

export type RoleListDto = RoleResponseDto[];
