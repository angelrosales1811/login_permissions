import { ApiProperty } from '@nestjs/swagger';

export class CatalogRelationItemDto {
  @ApiProperty({ example: '676ba779-7c0e-406e-bfbf-ddacee9a769c' })
  id!: string;

  @ApiProperty({ example: 'Administrator' })
  label!: string;

  @ApiProperty({ example: true })
  active!: boolean;
}

export class CatalogRelatedUserDto {
  @ApiProperty({ example: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b' })
  id!: string;

  @ApiProperty({
    example: null,
    nullable: true,
    description: 'El modelo UserProfile no almacena username.',
  })
  username!: string | null;

  @ApiProperty({ example: 'user01@company.com' })
  email!: string;

  @ApiProperty({ example: 'User One', nullable: true })
  display_name!: string | null;

  @ApiProperty({ example: true })
  active!: boolean;
}

export class CatalogRelationsResponseDto {
  @ApiProperty({ example: 'role' })
  entity_type!: string;

  @ApiProperty({ example: '676ba779-7c0e-406e-bfbf-ddacee9a769c' })
  entity_id!: string;

  @ApiProperty({ type: [CatalogRelationItemDto] })
  related_applications!: CatalogRelationItemDto[];

  @ApiProperty({ type: [CatalogRelationItemDto] })
  related_roles!: CatalogRelationItemDto[];

  @ApiProperty({ type: [CatalogRelationItemDto] })
  related_modules!: CatalogRelationItemDto[];

  @ApiProperty({ type: [CatalogRelationItemDto] })
  related_resources!: CatalogRelationItemDto[];

  @ApiProperty({ type: [CatalogRelationItemDto] })
  related_permissions!: CatalogRelationItemDto[];

  @ApiProperty({ type: [CatalogRelationItemDto] })
  related_menus!: CatalogRelationItemDto[];

  @ApiProperty({ type: [CatalogRelationItemDto] })
  related_menu_items!: CatalogRelationItemDto[];

  @ApiProperty({ type: [CatalogRelatedUserDto] })
  related_users!: CatalogRelatedUserDto[];
}
