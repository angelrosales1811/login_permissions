import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from '../../common/common.module';

import { Application } from '../applications/entities/application.entity';
import { Module as ModuleEntity } from '../modules/entities/module.entity';
import { MenuItemEntity } from './entities/menu-item.entity';
import { MenuMenuItem } from './entities/menu-menu-item.entity';
import { Menu } from './entities/menu.entity';

import { NavigationController } from './navigation.controller';
import { NavigationService } from './navigation.service';

import { AuditLog } from '../audit/entities/audit-log.entity';
import { RoleModule } from '../modules/entities/role-module.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { RoleMenu } from '../roles/entities/role-menu.entity';
import { CatalogInsightsModule } from '../catalog-insights/catalog-insights.module';
import { MenusCatalogController } from './menus-catalog.controller';
import { MenuMenuItemsService } from './menu-menu-items.service';
import { UserSession } from '../auth/entities/user-session.entity';

@Module({
  imports: [
    CommonModule,
    TypeOrmModule.forFeature([
      Menu,
      MenuItemEntity,
      MenuMenuItem,
      ModuleEntity,
      UserRole,
      Role,
      RoleMenu,
      AuditLog,
      RoleModule,
      Application,
      UserSession,
    ]),
    CatalogInsightsModule,
  ],
  controllers: [NavigationController, MenusCatalogController],
  providers: [NavigationService, MenuMenuItemsService],
  exports: [NavigationService],
})
export class NavigationModule {}
