import { Test, TestingModule } from '@nestjs/testing';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { RequestContextService } from '../../common/context/request-context.service';
import { AuditLogService } from '../../common/services/audit-log.service';
import { NavigationService } from './navigation.service';
import { MenusCatalogController } from './menus-catalog.controller';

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

  it('delegates the menu permission impact request without mutation', async () => {
    const dto = { permissionIds: ['permission-id'] };
    await controller.getPermissionImpact('menu-id', dto);

    expect(navigationService.getMenuPermissionsImpact).toHaveBeenCalledWith('menu-id', dto);
  });

  it('delegates relationship status with the requested active state', async () => {
    const dto = { active: false };
    await controller.updatePermissionStatus('menu-id', 'permission-id', dto);

    expect(navigationService.updateMenuPermissionStatusForMenu).toHaveBeenCalledWith(
      'menu-id',
      'permission-id',
      false
    );
  });
});
