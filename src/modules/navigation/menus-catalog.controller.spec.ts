import { Test, TestingModule } from '@nestjs/testing';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { RequestContextService } from '../../common/context/request-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { NavigationService } from './navigation.service';
import { MenusCatalogController } from './menus-catalog.controller';
import { GoneException } from '@nestjs/common';

describe('MenusCatalogController relationship endpoints', () => {
  let controller: MenusCatalogController;
  const navigationService = {
    assignMenuPermissionsToMenu: jest.fn(),
    updateMenuPermissionStatusForMenu: jest.fn(),
    getMenuPermissionsImpact: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const app: TestingModule = await Test.createTestingModule({
      controllers: [MenusCatalogController],
      providers: [
        { provide: CatalogRelationsService, useValue: {} },
        { provide: DiagramBuilderService, useValue: {} },
        { provide: NavigationService, useValue: navigationService },
        { provide: JwtAuthGuard, useValue: { canActivate: jest.fn().mockReturnValue(true) } },
        { provide: PermissionsGuard, useValue: { canActivate: jest.fn().mockReturnValue(true) } },
        { provide: RequestContextService, useValue: {} },
        { provide: AuditLogService, useValue: {} },
      ],
    }).compile();
    controller = app.get(MenusCatalogController);
  });

  it('marks the old permission impact route as gone', () => {
    expect(() => controller.getPermissionImpact('menu-id', {})).toThrow(GoneException);
  });

  it('marks the old permission status route as gone', () => {
    expect(() => controller.updatePermissionStatus('menu-id', 'permission-id', {})).toThrow(
      GoneException
    );
  });
});
