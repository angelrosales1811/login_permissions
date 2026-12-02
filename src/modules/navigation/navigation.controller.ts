import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';

import { NavigationService } from './navigation.service';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';

import { AuthUser } from '../auth/interfaces/auth-user.interface';
import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';

import { UpdateStatusDto } from '../../common/dto/update-status.dto';
import { CreateMenuItemDto } from './dto/create-menu-item.dto';
import { CreateMenuPermissionDto } from './dto/create-menu-permission.dto';
import { NavigationExportQueryDto } from './dto/navigation-export-query.dto';
import { NavigationHistoryQueryDto } from './dto/navigation-history-query.dto';
import { ReorderMenuItemDto } from './dto/reorder-menu-item.dto';
import { UpdateMenuItemDto } from './dto/update-menu-item.dto';
import { UpdateMenuPermissionsDto } from './dto/update-menu-permissions.dto';

@ApiTags('Navigation')
@Controller('navigation')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NavigationController {
  constructor(private readonly navigationService: NavigationService) {}

  @Post('menus')
  @Permissions('app_aim', 'resource_iam_navigation', '755')
  @ApiOperation({
    summary: 'Crear menú',
    description: `
      Crea un nuevo menú navegable.

      Compatible con:
      - Menu Items
      - Menu Permissions
      - My Menu

      Fase 1 Navegación Dinámica.
      `,
  })
  @ApiResponse({
    status: 201,
    description: 'Menú creado correctamente',
  })
  @ApiResponse({
    status: 409,
    description: 'Ya existe un menú con el mismo nombre o displayOrder para la aplicación',
  })
  createMenu(@Body() dto: CreateMenuDto) {
    return this.navigationService.createMenu(dto);
  }

  @Get('menus')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Listar menús',
    description: `
    Por defecto retorna únicamente registros activos.

    Filtros:

    GET ?active=true

    GET ?active=false

    GET ?includeInactive=true

    Utilizado para:

    - Soft Delete
    - Reactivación
    - Auditoría
    - Administración de Navegación

    Permiso requerido:

    IAM / NAVIGATION / 444
  `,
  })
  @ApiResponse({
    status: 200,
    description: 'Listado de menús obtenido correctamente',
  })
  @ApiQuery({
    name: 'active',
    required: false,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
  })
  findMenus(
    @Query()
    query: CatalogFilterDto
  ) {
    return this.navigationService.findMenus(query);
  }

  @Get('menus/:id')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiParam({
    name: 'id',
    description: 'UUID del menú',
  })
  @ApiResponse({
    status: 200,
    description: 'Menú encontrado',
  })
  findMenuById(@Param('id', ParseUUIDPipe) id: string) {
    return this.navigationService.findMenuById(id);
  }

  @Patch('menus/:id')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Actualizar menú',
  })
  @ApiResponse({
    status: 200,
    description: 'Menú actualizado',
  })
  @ApiResponse({
    status: 409,
    description: 'Conflicto de displayOrder dentro de la aplicación',
  })
  updateMenu(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMenuDto) {
    return this.navigationService.updateMenu(id, dto);
  }

  @Patch('menus/:id/status')
  @Permissions('app_aim', 'resource_iam_navigation', '777')
  @ApiOperation({
    summary: 'Actualizar estado de menú',
    description: `
    Realiza eliminación lógica mediante la columna active.

    No elimina registros físicamente.

    Permite:
    - Desactivar menú
    - Reactivar menú

    Compatible con:
    - Menu Items
    - Menu Permissions
    - My Menu

    Permiso requerido:

    IAM / NAVIGATION / 777
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del menú',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Menú no encontrado',
  })
  updateMenuStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto) {
    return this.navigationService.updateMenuStatus(id, dto.active);
  }

  @Get('my-menu')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Obtener menú dinámico basado en módulos efectivos y permisos',
    description: `
      Genera la navegación efectiva del usuario.

      Arquitectura:

      User Roles
      ↓
      Role Modules
      ↓
      Modules
      ↓
      Menu Items
      ↓
      Menu Permissions
      ↓
      Permission Cache
      ↓
      Menu Final

      Un elemento de menú únicamente será visible cuando:

      1. El módulo esté asignado al rol.
      2. El permiso exista en permission_cache.
      3. Menu Item y Menu Permission estén activos.

      Compatible con:

      - Navegación multi aplicación
      - GET /permissions/effective
      - POST /token/introspect
      - RBAC centralizado
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Menú generado correctamente',
    schema: {
      example: [
        {
          application: 'IAM',
          module: 'USERS',
          label: 'Usuarios',
          route: '/iam/users',
        },
        {
          application: 'IAM',
          module: 'ROLES',
          label: 'Roles',
          route: '/iam/roles',
        },
      ],
    },
  })
  @ApiResponse({
    status: 401,
    description: 'JWT inválido o expirado',
  })
  @UseGuards(JwtAuthGuard)
  async getMyMenu(@CurrentUser() user: AuthUser) {
    return this.navigationService.getMenusByUser(user.id);
  }

  @Get('user/:userId/menu')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Simulación administrativa por usuario',
    description: 'Permite visualizar exactamente el menú calculado para cualquier usuario.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID del usuario',
  })
  @ApiResponse({
    status: 200,
    description: 'Menú calculado correctamente',
  })
  getUserMenu(
    @Param('userId', ParseUUIDPipe)
    userId: string
  ) {
    return this.navigationService.getMenuSimulationByUser(userId);
  }

  @Get('role/:roleId/menu')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Simulación completa de navegación basada en role_modules y permisos efectivos',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID del rol',
  })
  @ApiResponse({
    status: 200,
    description: 'Menú calculado para el rol',
  })
  getRoleMenu(
    @Param('roleId', ParseUUIDPipe)
    roleId: string
  ) {
    return this.navigationService.getMenuSimulationByRole(roleId);
  }

  @Get('role/:roleId/modules')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Consultar módulos efectivos del rol',
    description: `
  Endpoint de diagnóstico para validar la configuración RBAC.

  Flujo:

  Role
  ↓
  Role Modules
  ↓
  Modules

  Permite verificar qué módulos serán utilizados durante
  la construcción de navegación dinámica.

  Compatible con:

  - GET /navigation/role/:roleId/menu
  - GET /navigation/my-menu
  - GET /permissions/effective (Fase 6)
  - POST /token/introspect (Fase 7)

  Utilizado principalmente para soporte, auditoría
  y validación de asignaciones Role → Module.
  `,
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID del rol',
  })
  @ApiResponse({
    status: 200,
    description: 'Listado de módulos efectivos del rol',
    schema: {
      example: {
        roleId: '676ba779-7c0e-406e-bfbf-ddacee9a769c',
        totalModules: 2,
        modules: [
          {
            id: 'a1111111-1111-1111-1111-111111111111',
            internalName: 'USERS',
            externalName: 'Usuarios',
          },
          {
            id: 'b2222222-2222-2222-2222-222222222222',
            internalName: 'ROLES',
            externalName: 'Roles',
          },
        ],
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Rol no encontrado',
  })
  getRoleModules(
    @Param('roleId', ParseUUIDPipe)
    roleId: string
  ) {
    return this.navigationService.getRoleModules(roleId);
  }

  @Get('history')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Historial de navegación',
  })
  @ApiQuery({
    name: 'action',
    required: false,
  })
  @ApiQuery({
    name: 'page',
    required: false,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
  })
  getNavigationHistory(
    @Query()
    query: NavigationHistoryQueryDto
  ) {
    return this.navigationService.getNavigationHistory(query);
  }

  @Get('export')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Exportar configuración de navegación',
  })
  @ApiQuery({
    name: 'format',
    enum: ['json', 'csv'],
    required: false,
  })
  exportNavigation(
    @Query()
    query: NavigationExportQueryDto
  ) {
    return this.navigationService.exportNavigation(query.format ?? 'json');
  }

  /////////////////////////////

  @Post('menu-items')
  @Permissions('app_aim', 'resource_iam_navigation', '755')
  @ApiOperation({
    summary: 'Crear Menu Item',
  })
  @ApiResponse({
    status: 201,
    description: 'Menu Item creado correctamente',
  })
  createMenuItem(
    @Body()
    dto: CreateMenuItemDto
  ) {
    return this.navigationService.createMenuItem(dto);
  }

  @Post('menu-permissions')
  @Permissions('app_aim', 'resource_iam_navigation', '755')
  @ApiOperation({
    summary: 'Asignar permiso a Menu Item',
  })
  createMenuPermission(
    @Body()
    dto: CreateMenuPermissionDto
  ) {
    return this.navigationService.assignMenuPermission(dto);
  }

  @Get('menu-items/:id/permissions')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Obtener permisos asociados a Menu Item',
  })
  findMenuItemPermissions(
    @Param('id', ParseUUIDPipe)
    id: string
  ) {
    return this.navigationService.findMenuItemPermissions(id);
  }

  @Get('menus/:id/items')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Listar items del menú',
  })
  findMenuItems(
    @Param('id', ParseUUIDPipe)
    id: string
  ) {
    return this.navigationService.findMenuItems(id);
  }

  ///////////////////To Do @Get('menu-items/:id')
  @Get('menu-items/:id')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiParam({
    name: 'id',
    description: 'UUID del menúItem',
  })
  @ApiResponse({
    status: 200,
    description: 'menúItem encontrado',
  })
  findMenuItemById(@Param('id', ParseUUIDPipe) id: string) {
    return this.navigationService.findMenuItemById(id);
  }

  ///////////////////To Do @Patch('menu-items/:id')
  @Patch('menu-items/:id')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Actualizar Menu Item',
  })
  @ApiResponse({
    status: 200,
    description: 'Menu Item actualizado',
  })
  @ApiResponse({
    status: 409,
    description: 'Conflicto de displayOrder dentro del menú',
  })
  updateMenuItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMenuItemDto) {
    return this.navigationService.updateMenuItem(id, dto);
  }
  ///////////////////To Do @Patch('menu-items/:id/order')
  @Patch('menu-items/:id/order')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Reordenar Menu Item',
  })
  @ApiResponse({
    status: 200,
    description: 'Orden actualizado correctamente',
  })
  @ApiResponse({
    status: 409,
    description: 'Ya existe un Menu Item con ese displayOrder',
  })
  reorderMenuItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReorderMenuItemDto) {
    return this.navigationService.reorderMenuItem(id, dto);
  }

  @Patch('menu-items/:id/status')
  @Permissions('app_aim', 'resource_iam_navigation', '777')
  @ApiOperation({
    summary: 'Actualizar estado de Menu Item',
    description: `
    Realiza eliminación lógica mediante la columna active.

    Permite:

    - Desactivar Menu Item
    - Reactivar Menu Item

    No elimina registros físicamente.

    Permiso requerido:

    IAM / NAVIGATION / 777
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del Menu Item',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado correctamente',
  })
  updateMenuItemStatus(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    dto: UpdateStatusDto
  ) {
    return this.navigationService.updateMenuItemStatus(id, dto.active);
  }

  @Put('menu-items/:id/permissions')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Reemplazar permisos de Menu Item',
  })
  replaceMenuPermissions(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    dto: UpdateMenuPermissionsDto
  ) {
    return this.navigationService.replaceMenuPermissions(id, dto);
  }

  @Patch('menu-permissions/:id/status')
  @Permissions('app_aim', 'resource_iam_navigation', '777')
  @ApiOperation({
    summary: 'Actualizar estado de Menu Permission',
    description: `
    Realiza eliminación lógica mediante la columna active.

    Permite:

    - Desactivar Menu Permission
    - Reactivar Menu Permission

    No elimina registros físicamente.

    Permiso requerido:

    IAM / NAVIGATION / 777
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del Menu Permission',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Menu Permission no encontrado',
  })
  updateMenuPermissionStatus(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    dto: UpdateStatusDto
  ) {
    return this.navigationService.updateMenuPermissionStatus(id, dto.active);
  }
}
