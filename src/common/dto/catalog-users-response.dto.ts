import { ApiProperty } from '@nestjs/swagger';
import { CatalogRelatedUserDto } from './catalog-relations-response.dto';

export class CatalogUsersResponseDto {
  @ApiProperty({ example: 'role' })
  entity_type!: string;

  @ApiProperty({ example: '676ba779-7c0e-406e-bfbf-ddacee9a769c' })
  entity_id!: string;

  @ApiProperty({ example: 1 })
  total_users!: number;

  @ApiProperty({ type: [CatalogRelatedUserDto] })
  users!: CatalogRelatedUserDto[];
}
