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
  ApiBody,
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
import { CreateMenuMenuItemDto } from './dto/create-menu-menu-item.dto';
import { MenuItemFilterDto } from './dto/menu-item-filter.dto';
import { MenuItemResponseDto } from './dto/menu-item-response.dto';
import { MenuItemByMenuResponseDto } from './dto/menu-item-by-menu-response.dto';
import { MenuMenuItemResponseDto } from './dto/menu-menu-item-response.dto';
import { NavigationExportQueryDto } from './dto/navigation-export-query.dto';
import { NavigationHistoryQueryDto } from './dto/navigation-history-query.dto';
import { ReorderMenuItemDto } from './dto/reorder-menu-item.dto';
import { ReplaceMenuMenuItemsDto } from './dto/replace-menu-menu-items.dto';
import { UpdateMenuItemDto } from './dto/update-menu-item.dto';
import { UpdateMenuMenuItemStatusDto } from './dto/update-menu-menu-item-status.dto';
import { UpdateMenuMenuItemDto } from './dto/update-menu-menu-item.dto';
import { MenuMenuItemsService } from './menu-menu-items.service';

@ApiTags('Navigation')
@Controller('navigation')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NavigationController {
  constructor(
    private readonly navigationService: NavigationService,
    private readonly menuMenuItemsService: MenuMenuItemsService
  ) {}

  @Post('menus')
  @Permissions('app_aim', 'resource_iam_navigation', '755')
  @ApiOperation({
    summary: 'Crear menú',
    description: `
      Crea un nuevo menú navegable.

      Compatible con:
      - Menu Items
      - Role Menus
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
    - Role Menus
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
    summary: 'Obtener menú dinámico basado en RoleMenus',
    description: `
      Genera la navegación efectiva del usuario mediante RoleMenus, limitada a la
      aplicación registrada en su sesión activa. La aplicación se establece al
      iniciar sesión con applicationCode; no se acepta un identificador de aplicación
      en este endpoint ni se incluye en la respuesta.

      Arquitectura:

      User Roles
      ↓
      Role Menus
      ↓
      Active Menus
      ↓
      Active Menu Items

      Compatible con:

      - Navegación multi aplicación por sesión
      - Autorización independiente mediante RolePermissions
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Menú generado correctamente',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          name: 'Administración',
          icon: 'settings',
          items: [
            {
              id: '550e8400-e29b-41d4-a716-446655440001',
              name: 'Usuarios',
              route: '/iam/users',
              icon: 'users',
            },
          ],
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
    return this.navigationService.getMenusBySession(user.id, user.sessionId);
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
    summary: 'Simulación completa de navegación basada en RoleMenus',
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
            internal_name: 'USERS',
            nombre: 'Usuarios',
          },
          {
            id: 'b2222222-2222-2222-2222-222222222222',
            internal_name: 'ROLES',
            nombre: 'Roles',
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
    description: 'Incluye user_email y filtra created_at por fechas o instantes UTC.',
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
    description:
      'Filtra cada colección por created_at y created_by de forma independiente; las asociaciones pueden quedar sin sus entidades relacionadas.',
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
    return this.navigationService.exportNavigation(query);
  }

  /////////////////////////////

  @Post('menu-menu-items')
  @Permissions('app_aim', 'resource_iam_navigation', '755')
  @ApiOperation({
    summary: 'Asociar un Menu Item a un menú',
    description:
      'Crea o reactiva la asociación independiente del Menu Item. El orden pertenece a esta relación.',
  })
  @ApiBody({
    type: CreateMenuMenuItemDto,
    examples: {
      association: {
        summary: 'Asociar un elemento existente',
        value: {
          menu_id: '550e8400-e29b-41d4-a716-446655440000',
          menu_item_id: '550e8400-e29b-41d4-a716-446655440001',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    type: MenuMenuItemResponseDto,
    example: {
      id: '550e8400-e29b-41d4-a716-446655440002',
      menuId: '550e8400-e29b-41d4-a716-446655440000',
      menuItemId: '550e8400-e29b-41d4-a716-446655440001',
      applicationId: '550e8400-e29b-41d4-a716-446655440003',
      description: 'ADMIN/menu_item_portfolio_e_home',
      displayOrder: 0,
      active: true,
    },
  })
  @ApiResponse({ status: 404, description: 'Menú o Menu Item no encontrado' })
  @ApiResponse({
    status: 409,
    description: 'El elemento ya está asociado o no pertenece a la misma aplicación',
  })
  createMenuMenuItem(@Body() dto: CreateMenuMenuItemDto) {
    return this.menuMenuItemsService.create(dto.menu_id, dto);
  }

  @Get('menus/:menuId/items/:menuItemId')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({ summary: 'Consultar una asociación menú-elemento' })
  @ApiParam({ name: 'menuId', format: 'uuid', description: 'UUID del menú' })
  @ApiParam({ name: 'menuItemId', format: 'uuid', description: 'UUID del Menu Item' })
  @ApiResponse({ status: 200, type: MenuMenuItemResponseDto })
  @ApiResponse({ status: 404, description: 'Asociación no encontrada' })
  findMenuMenuItem(
    @Param('menuId', ParseUUIDPipe) menuId: string,
    @Param('menuItemId', ParseUUIDPipe) menuItemId: string
  ) {
    return this.menuMenuItemsService.findOne(menuId, menuItemId);
  }

  @Patch('menus/:menuId/items/:menuItemId')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Actualizar orden o descripción de una asociación',
    description: 'description es únicamente un snapshot visual; no identifica ni autoriza.',
  })
  @ApiParam({ name: 'menuId', format: 'uuid', description: 'UUID del menú' })
  @ApiParam({ name: 'menuItemId', format: 'uuid', description: 'UUID del Menu Item' })
  @ApiResponse({ status: 200, type: MenuMenuItemResponseDto })
  @ApiResponse({ status: 409, description: 'Conflicto de orden activo en el menú' })
  updateMenuMenuItem(
    @Param('menuId', ParseUUIDPipe) menuId: string,
    @Param('menuItemId', ParseUUIDPipe) menuItemId: string,
    @Body() dto: UpdateMenuMenuItemDto
  ) {
    return this.menuMenuItemsService.update(menuId, menuItemId, dto);
  }

  @Patch('menus/:menuId/items/:menuItemId/status')
  @Permissions('app_aim', 'resource_iam_navigation', '777')
  @ApiOperation({ summary: 'Activar o desactivar una asociación menú-elemento' })
  @ApiParam({ name: 'menuId', format: 'uuid', description: 'UUID del menú' })
  @ApiParam({ name: 'menuItemId', format: 'uuid', description: 'UUID del Menu Item' })
  @ApiResponse({ status: 200, type: MenuMenuItemResponseDto })
  @ApiResponse({
    status: 409,
    description: 'No se puede quitar el último elemento visible de un menú asignado a roles',
  })
  updateMenuMenuItemStatus(
    @Param('menuId', ParseUUIDPipe) menuId: string,
    @Param('menuItemId', ParseUUIDPipe) menuItemId: string,
    @Body() dto: UpdateMenuMenuItemStatusDto
  ) {
    return this.menuMenuItemsService.updateStatus(menuId, menuItemId, dto.active);
  }

  @Get('menu-items/:menuItemId/menus')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({ summary: 'Listar menús asociados a un Menu Item' })
  @ApiParam({ name: 'menuItemId', format: 'uuid', description: 'UUID del Menu Item' })
  @ApiResponse({ status: 200, type: [MenuMenuItemResponseDto] })
  findMenusByMenuItem(@Param('menuItemId', ParseUUIDPipe) menuItemId: string) {
    return this.menuMenuItemsService.findMenusByMenuItem(menuItemId);
  }

  @Put('menus/:menuId/items')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Reemplazar las asociaciones de elementos de un menú',
    description:
      'La operación es transaccional, conserva asociaciones desactivadas y valida que RoleMenus activos sigan teniendo un elemento visible.',
  })
  @ApiParam({ name: 'menuId', format: 'uuid', description: 'UUID del menú' })
  @ApiResponse({ status: 200, type: [MenuMenuItemResponseDto] })
  @ApiResponse({
    status: 409,
    description: 'Lista duplicada, orden ocupado o menú sin elementos visibles',
  })
  replaceMenuMenuItems(
    @Param('menuId', ParseUUIDPipe) menuId: string,
    @Body() dto: ReplaceMenuMenuItemsDto
  ) {
    return this.menuMenuItemsService.replace(menuId, dto);
  }

  @Post('menu-items')
  @Permissions('app_aim', 'resource_iam_navigation', '755')
  @ApiOperation({
    summary: 'Crear Menu Item independiente',
    description:
      'Crea un Menu Item independiente. La asociación con un menú se crea después mediante POST /navigation/menu-menu-items.',
  })
  @ApiResponse({
    status: 201,
    description: 'Menu Item creado correctamente',
    type: MenuItemResponseDto,
    example: {
      id: '550e8400-e29b-41d4-a716-446655440001',
      internal_name: 'menu_item_portfolio_e_home',
      external_name: 'Inicio',
      route: '/',
      icon: 'home',
      active: true,
      moduleId: '550e8400-e29b-41d4-a716-446655440002',
      applicationId: '550e8400-e29b-41d4-a716-446655440003',
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Módulo no encontrado o inactivo',
  })
  @ApiResponse({
    status: 409,
    description: 'El módulo pertenece a otra aplicación o el internal_name ya existe',
  })
  createMenuItem(
    @Body()
    dto: CreateMenuItemDto
  ) {
    return this.navigationService.createMenuItem(dto);
  }

  @Get('menus/:id/items')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Listar items del menú',
    description: `
    El campo id corresponde a la llave primaria de la asociación (menu_menu_items),
    al igual que applicationId, active, description, display_order y los campos de
    auditoría. Solo menu_name, menu_item_name y application_name provienen de
    tablas externas (menus, menu_items y applications).

    Por defecto retorna únicamente asociaciones menú-item activas. El filtro
    y el campo active de la respuesta corresponden a menu_menu_items.active,
    independientemente del estado del Menu Item.

    Filtros:

    - active=true: retorna asociaciones activas.
    - active=false: retorna asociaciones inactivas.
    - includeInactive=true: retorna ambas (prevalece sobre active).
    - applicationId: debe coincidir con la aplicación del menú; si no, retorna [].
    - search: busca por nombre interno o visible.

    El orden se mantiene por displayOrder de la relación.

    Permiso requerido:

    IAM / NAVIGATION / 444
  `,
  })
  @ApiResponse({
    status: 200,
    description: 'Listado de items del menú obtenido correctamente',
    type: [MenuItemByMenuResponseDto],
  })
  @ApiQuery({ name: 'applicationId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'active', required: false, example: false })
  @ApiQuery({ name: 'includeInactive', required: false, example: true })
  @ApiQuery({ name: 'search', required: false, example: 'inicio' })
  findMenuItems(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Query()
    query: MenuItemFilterDto
  ) {
    return this.navigationService.findMenuItems(id, query);
  }

  @Get('menu-items')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({
    summary: 'Listar Menu Items',
    description: `
      Por defecto retorna únicamente registros activos.

      Filtros disponibles:
      - active=true: retorna activos.
      - active=false: retorna inactivos.
      - includeInactive=true: retorna activos e inactivos.
      - applicationId: filtra por aplicación.
      - search: busca por nombre interno o visible.
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Listado completo de Menu Items obtenido correctamente.',
    type: MenuItemResponseDto,
    isArray: true,
  })
  @ApiQuery({ name: 'applicationId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'active', required: false, example: false })
  @ApiQuery({ name: 'includeInactive', required: false, example: true })
  @ApiQuery({ name: 'search', required: false, example: 'inicio' })
  findAllMenuItems(@Query() query: MenuItemFilterDto) {
    return this.navigationService.findAllMenuItems(query);
  }

  @Get('menu-items/:id')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiParam({
    name: 'id',
    description: 'UUID del menúItem',
  })
  @ApiResponse({
    status: 200,
    description: 'menúItem encontrado',
    type: MenuItemResponseDto,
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
    type: MenuItemResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'El módulo/aplicación no coincide o el internal_name ya existe',
  })
  updateMenuItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMenuItemDto) {
    return this.navigationService.updateMenuItem(id, dto);
  }
  ///////////////////To Do @Patch('menu-items/:id/order')
  @Patch('menu-items/:id/order')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Reordenar una asociación de Menu Item',
    description:
      'Ruta legacy. Requiere menuId para identificar la asociación; use PATCH /navigation/menus/:menuId/items/:menuItemId como contrato preferido.',
    deprecated: true,
  })
  @ApiQuery({
    name: 'menuId',
    required: true,
    description: 'UUID del menú cuya asociación debe reordenarse',
  })
  @ApiResponse({
    status: 200,
    description: 'Orden actualizado correctamente',
    type: MenuMenuItemResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Ya existe una asociación activa con ese displayOrder',
  })
  reorderMenuItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('menuId', ParseUUIDPipe) menuId: string,
    @Body() dto: ReorderMenuItemDto
  ) {
    return this.navigationService.reorderMenuItem(menuId, id, dto);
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
    type: MenuItemResponseDto,
  })
  updateMenuItemStatus(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    dto: UpdateStatusDto
  ) {
    return this.navigationService.updateMenuItemStatus(id, dto.active);
  }

  // @Put('menu-items/:id/permissions')
  // @Permissions('app_aim', 'resource_iam_navigation', '644')
  // @ApiOperation({
  //   summary: 'Obsoleto: las asignaciones de navegación se reemplazan por rol',
  // })
  // @ApiResponse({ status: 410, description: 'Use PUT /roles/:id/menus.' })
  // @ApiParam({ name: 'id', description: 'UUID del Menu Item' })
  // replaceMenuPermissions() {
  //   throw new GoneException('Reemplace las asignaciones mediante PUT /roles/:id/menus');
  // }

  // @Patch('menu-permissions/:id/status')
  // @Permissions('app_aim', 'resource_iam_navigation', '777')
  // @ApiOperation({
  //   summary: 'Obsoleto: estado de navegación administrado por rol',
  //   description: `
  //   Realiza eliminación lógica mediante la columna active.

  //   Permite:

  //   - Desactivar Menu Permission
  //   - Reactivar Menu Permission

  //   No elimina registros físicamente.

  //   Permiso requerido:

  //   IAM / NAVIGATION / 777
  // `,
  // })
  // @ApiResponse({ status: 410, description: 'Use PATCH /roles/:id/menus/:menuId/status.' })
  // @ApiParam({
  //   name: 'id',
  //   description: 'UUID del Menu Permission',
  // })
  // @ApiResponse({
  //   status: 200,
  //   description: 'Estado actualizado correctamente',
  // })
  // @ApiResponse({
  //   status: 404,
  //   description: 'Menu Permission no encontrado',
  // })
  // updateMenuPermissionStatus() {
  //   throw new GoneException('Actualice el estado mediante PATCH /roles/:id/menus/:menuId/status');
  // }
}
