import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { PermissionsGuard } from '../auth/guards/permission.guard';

import { Permissions } from '../auth/decorators/permission.decorator';

import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleModulesDto } from './dto/update-role-modules.dto';
import { UpdateRolePermissionsDto } from './dto/update-role-permissions.dto';

import { UpdateRoleStatusDto } from './dto/update-role-status.dto';

import {
  catalogRelationsExample,
  catalogUsersExample,
  diagramExample,
} from '../../common/dto/catalog-api-examples';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CatalogRelationsResponseDto } from '../../common/dto/catalog-relations-response.dto';
import { CatalogUsersResponseDto } from '../../common/dto/catalog-users-response.dto';
import { DiagramResponseDto } from '../../common/dto/diagram-response.dto';
import { RelationshipImpactResponseDto } from '../../common/dto/relationship-impact.dto';
import { findRelationOrThrow } from '../../common/utils/relation-lookup.util';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { AssignRoleModuleDto } from './dto/assign-role-module.dto';
import { AssignRolePermissionDto } from './dto/assign-role-permission.dto';
import { AssignRoleMenuDto } from './dto/assign-role-menu.dto';
import { UpdateRoleModuleStatusDto } from './dto/update-role-module-status.dto';
import { UpdateRoleMenuStatusDto } from './dto/update-role-menu-status.dto';
import { UpdateRolePermissionStatusDto } from './dto/update-role-permission-status.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RoleFilterDto } from './dto/role-filter.dto';
import { RoleResponseDto } from './dto/role-response.dto';
import { RoleListDto } from './dto/role-response.dto';
import { UpdateRoleMenusDto } from './dto/update-role-menus.dto';
import { RolesService } from './roles.service';

@ApiTags('Roles')
@ApiBearerAuth('JWT-auth')
@Controller('roles')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RolesController {
  constructor(
    private readonly rolesService: RolesService,
    private readonly catalogRelationsService: CatalogRelationsService,
    private readonly diagramBuilderService: DiagramBuilderService
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Crear rol',
    description: `
      Crea un nuevo rol dentro del sistema IAM.

      Ejemplos:

      ADMINISTRATOR
      IAM_ADMIN
      AUDITOR
      SUPERVISOR

      Permiso requerido:

      IAM / ROLES / 755
      `,
  })
  @ApiCreatedResponse({ description: 'Rol creado correctamente', type: RoleResponseDto })
  @ApiResponse({
    status: 409,
    description: 'El rol ya existe',
  })
  @Permissions('app_aim', 'resource_iam_roles', '755')
  create(@Body() createRoleDto: CreateRoleDto) {
    return this.rolesService.create(createRoleDto);
  }

  @Get()
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({
    summary: 'Listar roles',
    description: `
      Por defecto retorna únicamente registros activos.

      Filtros disponibles:

      GET ?active=true
      Retorna activos.

      GET ?active=false
      Retorna inactivos.

      GET ?includeInactive=true
      Retorna activos e inactivos.

      Utilizado para:
      - Soft Delete
      - Reactivación
      - Auditoría
      - Administración IAM
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Listado de roles',
    type: RoleResponseDto,
    isArray: true,
  })
  @ApiQuery({
    name: 'applicationId',
    required: false,
    format: 'uuid',
  })
  @ApiQuery({
    name: 'active',
    required: false,
    example: false,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    example: true,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    example: 'administrador',
  })
  findAll(
    @Query()
    query: RoleFilterDto
  ): Promise<RoleListDto> {
    return this.rolesService.findAll(query);
  }

  @Get('permission-matrix')
  @ApiOperation({
    summary: 'Obtener matriz RBAC',
    description: `
      Devuelve la matriz consolidada:

      Módulo
      ↓
      Recurso
      ↓
      Rol
      ↓
      Permisos

      Utilizado para auditoría y revisión de accesos.
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Matriz RBAC obtenida correctamente',
  })
  @ApiQuery({
    name: 'applicationId',
    required: false,
    format: 'uuid',
  })
  @Permissions('app_aim', 'resource_iam_roles', '444')
  permissionMatrix(
    @Query('applicationId', new ParseUUIDPipe({ optional: true })) applicationId?: string
  ) {
    return this.rolesService.getPermissionMatrix(applicationId);
  }

  @Get(':id/permission-matrix')
  @ApiOperation({
    summary: 'Obtener matriz RBAC de un rol específico',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @Permissions('app_aim', 'resource_iam_roles', '444')
  getRolePermissionMatrix(@Param('id', ParseUUIDPipe) id: string) {
    return this.rolesService.getRolePermissionMatrix(id);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener rol por ID',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
    format: 'uuid',
  })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiOkResponse({ description: 'Rol encontrado', type: RoleResponseDto })
  @ApiResponse({
    status: 404,
    description: 'Rol no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_roles', '444')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.rolesService.findOne(id);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Reemplazar datos del rol',
    description:
      'Actualiza los datos editables del rol. applicationId es inmutable; se conserva por compatibilidad el DTO parcial usado por PATCH.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Rol actualizado correctamente', type: RoleResponseDto })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  replace(@Param('id', ParseUUIDPipe) id: string, @Body() updateRoleDto: UpdateRoleDto) {
    return this.rolesService.update(id, updateRoleDto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar rol',
    description: `
      Permite modificar:

      - external_name
      - description

      No modifica permisos ni módulos.
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @ApiResponse({
    status: 200,
    description: 'Rol actualizado correctamente',
  })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() updateRoleDto: UpdateRoleDto) {
    return this.rolesService.update(id, updateRoleDto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Soft Delete de rol',
    description: `
      Realiza eliminación lógica mediante la columna active.

      No elimina registros físicamente.

      Proceso:

      Role
      ↓
      active = false
      ↓
      Audit Log
      ↓
      Permission Cache Rebuild
      ↓
      Usuarios afectados actualizados

      Compatibilidad:
      - 4A.16 Audit Log
      - 4A.17 Historial de Cambios
      - 4A.19 Auditoría de Accesos
      - 4A.20 Observabilidad

      Permiso requerido:

      IAM / ROLES / 777
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado correctamente',
  })
  @Permissions('app_aim', 'resource_iam_roles', '777')
  updateStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleStatusDto) {
    return this.rolesService.updateStatus(id, dto.active);
  }

  @Get(':id/permissions')
  @ApiOperation({
    summary: 'Consultar permisos del rol',
    description: `
      Obtiene los permisos efectivos asignados al rol.

      Tabla relacionada:

      public.role_permissions

      El campo id es la llave primaria de la asignación; permission_id identifica el permiso.
      resource_name, role_name y application_name corresponden a los nombres visibles
      del recurso, rol y aplicación vinculados a cada asignación.

      Filtros soportados:

      GET ?active=true
      Retorna relaciones activas.

      GET ?active=false
      Retorna relaciones inactivas.

      GET ?includeInactive=true
      Retorna activas e inactivas.

            `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @ApiResponse({
    status: 200,
    description: 'Permisos obtenidos correctamente',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          role_id: '550e8400-e29b-41d4-a716-446655440001',
          resource_id: '550e8400-e29b-41d4-a716-446655440002',
          permission_id: '550e8400-e29b-41d4-a716-446655440003',
          application_id: '550e8400-e29b-41d4-a716-446655440004',
          active: true,
          permission_code: '444',
          resource_name: 'Usuarios',
          role_name: 'Administrador',
          application_name: 'Gestión de accesos',
        },
      ],
    },
  })
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiQuery({
    name: 'active',
    required: false,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
  })
  getRolePermissions(@Param('id', ParseUUIDPipe) id: string, @Query() query: CatalogFilterDto) {
    return this.rolesService.getRolePermissions(id, query);
  }

  @Get(':id/permissions/:permissionId')
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({
    summary: 'Consultar una asignación rol-permiso',
    description:
      'Devuelve el registro de public.role_permissions del rol y permiso indicados, activo o inactivo. Si el permiso está asignado a varios recursos, use resourceId para desambiguar.',
  })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiParam({ name: 'permissionId', description: 'UUID del permiso', format: 'uuid' })
  @ApiQuery({ name: 'resourceId', required: false, format: 'uuid' })
  @ApiOkResponse({ description: 'Asignación rol-permiso obtenida correctamente.' })
  @ApiNotFoundResponse({ description: 'Rol o asignación no encontrada.' })
  getRolePermission(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('permissionId', ParseUUIDPipe) permissionId: string,
    @Query('resourceId', new ParseUUIDPipe({ optional: true })) resourceId?: string
  ) {
    return findRelationOrThrow({
      load: (query: CatalogFilterDto) => this.rolesService.getRolePermissions(id, query),
      match: (item) =>
        item.permission_id === permissionId && (!resourceId || item.resource_id === resourceId),
      label: 'RolePermission',
      ids: `${id}/${permissionId}`,
    });
  }

  @Get(':id/menus')
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({ summary: 'Consultar menús asignados al rol' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiQuery({ name: 'active', required: false })
  @ApiQuery({ name: 'includeInactive', required: false })
  @ApiOkResponse({
    description:
      'Asignaciones de menú del rol: id es la llave primaria de la asignación, menu_id identifica el menú; incluye role_name, menu_name y application_name.',
  })
  getRoleMenus(@Param('id', ParseUUIDPipe) id: string, @Query() query: CatalogFilterDto) {
    return this.rolesService.getRoleMenus(id, query);
  }

  @Get(':id/menus/:menuId')
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({ summary: 'Consultar una asignación rol-menú' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiParam({ name: 'menuId', description: 'UUID del menú', format: 'uuid' })
  @ApiOkResponse({ description: 'Asignación rol-menú obtenida correctamente.' })
  @ApiNotFoundResponse({ description: 'Rol o asignación no encontrada.' })
  getRoleMenu(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('menuId', ParseUUIDPipe) menuId: string
  ) {
    return findRelationOrThrow({
      load: (query: CatalogFilterDto) => this.rolesService.getRoleMenus(id, query),
      match: (item) => item.menu_id === menuId,
      label: 'RoleMenu',
      ids: `${id}/${menuId}`,
    });
  }

  @Post(':id/menus')
  @Permissions('app_aim', 'resource_iam_roles', '644')
  @ApiOperation({ summary: 'Asignar un menú al rol' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiBody({ type: AssignRoleMenuDto })
  @ApiCreatedResponse({ description: 'Menú asignado al rol.' })
  @ApiNotFoundResponse({ description: 'Rol o menú no encontrado o inactivo.' })
  assignRoleMenu(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignRoleMenuDto) {
    return this.rolesService.assignRoleMenu(id, dto);
  }

  @Put(':id/menus')
  @Permissions('app_aim', 'resource_iam_roles', '644')
  @ApiOperation({ summary: 'Reemplazar todos los menús asignados al rol' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiBody({ type: UpdateRoleMenusDto })
  @ApiOkResponse({ description: 'Asignaciones de menú reemplazadas.' })
  @ApiNotFoundResponse({ description: 'Rol o menú no encontrado o inactivo.' })
  updateRoleMenus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleMenusDto) {
    return this.rolesService.updateRoleMenus(id, dto);
  }

  @Patch(':id/menus/:menuId/status')
  @Permissions('app_aim', 'resource_iam_roles', '777')
  @ApiOperation({ summary: 'Activar o desactivar la asignación de menú del rol' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiParam({ name: 'menuId', description: 'UUID del menú', format: 'uuid' })
  @ApiBody({ type: UpdateRoleMenuStatusDto })
  @ApiOkResponse({ description: 'Estado de la asignación actualizado.' })
  @ApiNotFoundResponse({ description: 'Asignación, rol o menú no encontrado.' })
  updateRoleMenuStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('menuId', ParseUUIDPipe) menuId: string,
    @Body() dto: UpdateRoleMenuStatusDto
  ) {
    return this.rolesService.updateRoleMenuStatus(id, menuId, dto.active);
  }

  @Post(':id/permissions')
  @ApiOperation({
    summary: 'Asignar permiso al rol',
    description: `
  Agrega una relación individual Role Permission.

  Role
  ↓
  Role Permissions
  ↓
  Permission Cache Auto-Rebuild
  ↓
  Usuarios afectados actualizados

  Si la relación existe y está inactiva será reactivada.

  Permiso requerido:

  IAM / ROLES / 644
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @ApiResponse({
    status: 201,
    description: 'Permiso asignado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rol, recurso o permiso no encontrado',
  })
  @ApiConflictResponse({
    description:
      'Ya existe una relación activa para el recurso con otro permiso; use el reemplazo diferencial.',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  assignRolePermission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignRolePermissionDto
  ) {
    return this.rolesService.assignRolePermission(id, dto);
  }

  @Patch(':id/permissions/:resourceId/status')
  @ApiOperation({
    summary: 'Actualizar estado de asignación rol-permiso',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @ApiParam({
    name: 'resourceId',
    description: 'UUID del recurso',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateRolePermissionStatusDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado correctamente',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '777')
  updateRolePermissionStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @Body() dto: UpdateRolePermissionStatusDto
  ) {
    return this.rolesService.updateRolePermissionStatus(id, resourceId, dto.active);
  }

  @Put(':id/permissions')
  @ApiOperation({
    summary: 'Reemplazar matriz completa de permisos del rol',
    description: `
      La lista enviada sustituye completamente la matriz RBAC actual del rol.

      Comportamiento:

      Permisos actuales
      ↓
      Desactivar
      ↓
      Aplicar nueva matriz
      ↓
      Permission Cache Auto-Rebuild

      Los permisos no enviados serán desactivados.

      Tabla:

      public.role_permissions
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateRolePermissionsDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiResponse({
    status: 200,
    description: 'Matriz RBAC actualizada correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rol, recurso o permiso no encontrado',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  updateRolePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRolePermissionsDto
  ) {
    return this.rolesService.updateRolePermissions(id, dto);
  }

  @Get(':id/modules')
  @ApiOperation({
    summary: 'Consultar módulos del rol',
    description: `
      Obtiene todos los módulos asignados al rol.

      Tabla relacionada:

      public.role_modules

      Filtros soportados:

      GET ?active=true
      Retorna relaciones activas.

      GET ?active=false
      Retorna relaciones inactivas.

      GET ?includeInactive=true
      Retorna activas e inactivas.

      El campo id es la llave primaria de la asignación; module_id identifica el módulo.
      role_name, module_name y application_name corresponden a los nombres visibles
      del rol, módulo y aplicación vinculados a cada asignación.
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
    format: 'uuid',
  })
  @ApiBadRequestResponse({ description: 'El identificador no es válido.' })
  @ApiResponse({
    status: 200,
    description: 'Asignaciones de módulos obtenidas correctamente.',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          role_id: '550e8400-e29b-41d4-a716-446655440001',
          module_id: '550e8400-e29b-41d4-a716-446655440002',
          application_id: '550e8400-e29b-41d4-a716-446655440003',
          role_name: 'Administrador',
          module_name: 'Usuarios',
          application_name: 'Gestión de accesos',
          active: true,
        },
      ],
    },
  })
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiQuery({
    name: 'active',
    required: false,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
  })
  getRoleModules(@Param('id', ParseUUIDPipe) id: string, @Query() query: CatalogFilterDto) {
    return this.rolesService.getRoleModules(id, query);
  }

  @Get(':id/modules/:moduleId')
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({ summary: 'Consultar una asignación rol-módulo' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiParam({ name: 'moduleId', description: 'UUID del módulo', format: 'uuid' })
  @ApiOkResponse({ description: 'Asignación rol-módulo obtenida correctamente.' })
  @ApiNotFoundResponse({ description: 'Rol o asignación no encontrada.' })
  getRoleModule(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string
  ) {
    return findRelationOrThrow({
      load: (query: CatalogFilterDto) => this.rolesService.getRoleModules(id, query),
      match: (item) => item.module_id === moduleId,
      label: 'RoleModule',
      ids: `${id}/${moduleId}`,
    });
  }

  @Post(':id/modules')
  @ApiOperation({
    summary: 'Asignar módulo al rol',
    description: `
      Agrega una asignación individual entre rol y módulo.

      Role
      ↓
      Role Modules
      ↓
      Permission Cache Auto-Rebuild
      ↓
      Usuarios afectados actualizados

      Si la relación existe inactiva será reactivada.

      Permiso requerido:

      IAM / ROLES / 644
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @ApiResponse({
    status: 201,
    description: 'Módulo asignado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rol o módulo no encontrado',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  assignRoleModule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignRoleModuleDto) {
    return this.rolesService.assignRoleModule(id, dto);
  }

  @Patch(':id/modules/:moduleId/status')
  @ApiOperation({
    summary: 'Actualizar estado de asignación rol-módulo',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
  })
  @ApiParam({
    name: 'moduleId',
    description: 'UUID del módulo',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateRoleModuleStatusDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado correctamente',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '777')
  updateRoleModuleStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: UpdateRoleModuleStatusDto
  ) {
    return this.rolesService.updateRoleModuleStatus(id, moduleId, dto.active);
  }

  @Put(':id/modules')
  @ApiOperation({
    summary: 'Reemplazar módulos del rol',
    description: `
          La lista enviada sustituye completamente los módulos asociados al rol.

          Proceso:

          Role Modules
          ↓
          Actualización
          ↓
          Permission Cache Auto-Rebuild
          ↓
          Usuarios afectados actualizados

          Los módulos no enviados serán desactivados.

          Tabla:

          public.role_modules
          `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del rol',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateRoleModulesDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiResponse({
    status: 200,
    description: 'Módulos actualizados correctamente',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  updateRoleModules(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleModulesDto) {
    return this.rolesService.updateRoleModules(id, dto);
  }

  @Post(':id/permissions/impact')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Previsualizar el impacto de reemplazar permisos del rol',
    description: 'Calcula las diferencias sin modificar relaciones ni cachés.',
  })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiBody({ type: UpdateRolePermissionsDto })
  @ApiOkResponse({ description: 'Impacto calculado.', type: RelationshipImpactResponseDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiNotFoundResponse({ description: 'Rol, recurso o permiso no encontrado o inactivo.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  getRolePermissionsImpact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRolePermissionsDto
  ) {
    return this.rolesService.getRolePermissionsImpact(id, dto);
  }

  @Post(':id/modules/impact')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Previsualizar el impacto de reemplazar módulos del rol',
    description: 'Calcula las diferencias sin modificar relaciones ni cachés.',
  })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiBody({ type: UpdateRoleModulesDto })
  @ApiOkResponse({ description: 'Impacto calculado.', type: RelationshipImpactResponseDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiNotFoundResponse({ description: 'Rol o módulo no encontrado o inactivo.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_roles', '644')
  getRoleModulesImpact(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleModulesDto) {
    return this.rolesService.getRoleModulesImpact(id, dto);
  }

  @Get(':id/relations')
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({ summary: 'Consultar relaciones del rol' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Relaciones del rol obtenidas correctamente.',
    type: CatalogRelationsResponseDto,
    schema: { example: catalogRelationsExample('role') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Rol no encontrado.' })
  getRelations(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getRoleRelations(id, filters);
  }

  @Get(':id/users')
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({ summary: 'Consultar usuarios relacionados con el rol' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye usuarios y relaciones inactivos.',
  })
  @ApiOkResponse({
    description: 'Usuarios asignados al rol.',
    type: CatalogUsersResponseDto,
    schema: { example: catalogUsersExample('role') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Rol no encontrado.' })
  getRelatedUsers(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getRoleUsers(id, filters);
  }

  @Get(':id/diagram')
  @Permissions('app_aim', 'resource_iam_roles', '444')
  @ApiOperation({ summary: 'Obtener diagrama del rol' })
  @ApiParam({ name: 'id', description: 'UUID del rol', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Diagrama del rol obtenido correctamente.',
    type: DiagramResponseDto,
    schema: { example: diagramExample('role') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Rol no encontrado.' })
  getDiagram(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.diagramBuilderService.buildRoleDiagram(id, filters);
  }
}
