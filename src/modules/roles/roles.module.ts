import { Module } from '@nestjs/common';
import { RolesController } from './roles.controller';
import { RolesService } from './roles.service';

import { TypeOrmModule } from '@nestjs/typeorm';

import { Permission } from '../permissions/entities/permission.entity';
//import { PermissionCacheService } from '../permissions/permission-cache.service';
import { ModuleResource } from '../modules/entities/module-resource.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { RoleModule } from '../modules/entities/role-module.entity';

import { PermissionsModule } from '../permissions/permissions.module';
import { Resource } from '../resources/entities/resource.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';
import { RoleMenu } from './entities/role-menu.entity';
import { Menu } from '../navigation/entities/menu.entity';
import { CatalogInsightsModule } from '../catalog-insights/catalog-insights.module';
import { Application } from '../applications/entities/application.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Role,
      Application,
      UserRole,
      RoleMenu,
      Menu,
      RolePermission,
      Permission,
      Resource,
      ModuleEntity,
      RoleModule,
      ModuleResource,
    ]),
    PermissionsModule,
    CatalogInsightsModule,
  ],
  controllers: [RolesController],
  providers: [
    RolesService,
    // PermissionCacheService
  ],
  exports: [RolesService],
})
export class RolesModule {}
