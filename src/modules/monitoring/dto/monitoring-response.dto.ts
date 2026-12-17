import { ApiProperty } from '@nestjs/swagger';

export class MonitoringCountDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  active!: number;

  @ApiProperty()
  inactive!: number;
}

export class MonitoringDashboardDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty({ type: MonitoringCountDto })
  applications!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  roles!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  users!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  modules!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  resources!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  permissions!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  menus!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  menuItems!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  menuItemAssociations!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  roleMenus!: MonitoringCountDto;

  @ApiProperty({ type: MonitoringCountDto })
  userRoles!: MonitoringCountDto;

  @ApiProperty()
  activeSessions!: number;
}

export class MonitoringUserActivityDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ format: 'email' })
  user_email!: string;

  @ApiProperty()
  sessions!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '3 de diciembre de 2026 a las 14:51 horas',
  })
  lastAccess!: string | null;
}

export class MonitoringTopUserDto extends MonitoringUserActivityDto {
  @ApiProperty()
  rank!: number;
}

export class MonitoringInactiveUserDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ format: 'email' })
  user_email!: string;

  @ApiProperty({ nullable: true })
  daysWithoutActivity!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '3 de diciembre de 2026 a las 14:51 horas',
  })
  lastAccess!: string | null;
}

export class MonitoringUsersResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty()
  days!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [MonitoringUserActivityDto] })
  items!: MonitoringUserActivityDto[];
}

export class MonitoringTopUsersResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty()
  days!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [MonitoringTopUserDto] })
  items!: MonitoringTopUserDto[];
}

export class MonitoringInactiveUsersResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty()
  days!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [MonitoringInactiveUserDto] })
  items!: MonitoringInactiveUserDto[];
}

export class MonitoringApplicationCatalogDto {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  active!: boolean;

  @ApiProperty()
  roles!: number;

  @ApiProperty()
  users!: number;

  @ApiProperty()
  modules!: number;

  @ApiProperty()
  resources!: number;

  @ApiProperty()
  permissions!: number;

  @ApiProperty()
  menus!: number;

  @ApiProperty()
  menuItems!: number;

  @ApiProperty()
  menuItemAssociations!: number;

  @ApiProperty()
  roleMenus!: number;

  @ApiProperty()
  userRoles!: number;
}

export class MonitoringApplicationsCatalogResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty({ type: [MonitoringApplicationCatalogDto] })
  applications!: MonitoringApplicationCatalogDto[];
}

export class MonitoringOrphanSummaryDto {
  @ApiProperty()
  rolesWithoutPermissions!: number;

  @ApiProperty()
  modulesWithoutResources!: number;

  @ApiProperty()
  menusWithoutItems!: number;

  @ApiProperty()
  menusWithoutRoles!: number;

  @ApiProperty()
  resourcesWithoutPermissions!: number;

  @ApiProperty()
  usersWithoutRoles!: number;
}

export class MonitoringOrphanDetailDto {
  @ApiProperty({
    enum: [
      'rolesWithoutPermissions',
      'modulesWithoutResources',
      'menusWithoutItems',
      'menusWithoutRoles',
      'resourcesWithoutPermissions',
      'usersWithoutRoles',
    ],
  })
  type!: string;

  @ApiProperty({ format: 'uuid' })
  entityId!: string;

  @ApiProperty({ nullable: true })
  entityName!: string | null;
}

export class MonitoringOrphansResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty({ type: MonitoringOrphanSummaryDto })
  summary!: MonitoringOrphanSummaryDto;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [MonitoringOrphanDetailDto] })
  details!: MonitoringOrphanDetailDto[];
}

export class MonitoringTopUsedItemDto {
  @ApiProperty()
  entityType!: string;

  @ApiProperty()
  entityName!: string;

  @ApiProperty()
  hits!: number;

  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  lastAccess!: string;
}

export class MonitoringTopUsedResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty()
  days!: number;

  @ApiProperty({ type: [MonitoringTopUsedItemDto] })
  items!: MonitoringTopUsedItemDto[];
}

export class MonitoringApplicationUsageDto {
  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  hits!: number;

  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  lastAccess!: string;
}

export class MonitoringApplicationsUsageResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty()
  days!: number;

  @ApiProperty({ type: [MonitoringApplicationUsageDto] })
  items!: MonitoringApplicationUsageDto[];
}

export class MonitoringRecentCatalogItemDto {
  @ApiProperty()
  entityType!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  createdAt!: string;

  @ApiProperty()
  daysAgo!: number;

  @ApiProperty()
  active!: boolean;
}

export class MonitoringRecentCatalogResponseDto {
  @ApiProperty({ type: String, example: '3 de diciembre de 2026 a las 14:51 horas' })
  generatedAt!: string;

  @ApiProperty()
  days!: number;

  @ApiProperty({ type: [MonitoringRecentCatalogItemDto] })
  items!: MonitoringRecentCatalogItemDto[];
}
