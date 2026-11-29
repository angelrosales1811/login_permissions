import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from '../../common/common.module';

import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { MenuPermissionEntity } from './entities/menu-permission.entity';
import { Menu } from './entities/menu.entity';

import { NavigationController } from './navigation.controller';
import { NavigationService } from './navigation.service';

import { AuditLog } from '../audit/entities/audit-log.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { CatalogInsightsModule } from '../catalog-insights/catalog-insights.module';
import { MenusCatalogController } from './menus-catalog.controller';

@Module({
  imports: [
    CommonModule,
    TypeOrmModule.forFeature([
      Menu,
      MenuItemEntity,
      MenuPermissionEntity,
      ModuleEntity,
      Permission,
      UserRole,
      RolePermission,
      AuditLog,
      RoleModule,
    ]),
    CatalogInsightsModule,
  ],
  controllers: [NavigationController, MenusCatalogController],
  providers: [NavigationService],
  exports: [NavigationService],
})
export class NavigationModule {}
