import { Module } from '@nestjs/common';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';

import { TypeOrmModule } from '@nestjs/typeorm';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { Permission } from './entities/permission.entity';

import { Resource } from '../resources/entities/resource.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { UserProfile } from '../users/entities/user-profile.entity';
import { PermissionCache } from './entities/permission-cache.entity';
import { PermissionCacheService } from './permission-cache.service';
import { CatalogInsightsModule } from '../catalog-insights/catalog-insights.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Permission,
      PermissionCache,
      RolePermission,
      UserRole,
      UserProfile,
      Resource,
      Role,
    ]),
    CatalogInsightsModule,
  ],
  controllers: [PermissionsController],
  providers: [PermissionsService, PermissionCacheService],
  exports: [PermissionCacheService],
})
export class PermissionsModule {}
