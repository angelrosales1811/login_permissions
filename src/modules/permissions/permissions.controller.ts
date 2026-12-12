import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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

import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';

import { catalogRelationsExample } from '../../common/dto/catalog-api-examples';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CatalogRelationsResponseDto } from '../../common/dto/catalog-relations-response.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/interfaces/auth-user.interface';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { EffectivePermissionsResponseDto } from './dto/effective-permissions-response.dto';
import { UpdatePermissionStatusDto } from './dto/update-permission-status.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';
import { PermissionsService } from './permissions.service';

@ApiTags('Permissions')
@ApiBearerAuth('JWT-auth')
@Controller('permissions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PermissionsController {
  constructor(
    private readonly permissionsService: PermissionsService,
    private readonly catalogRelationsService: CatalogRelationsService
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Crear permiso',
    description: `
      Crea un nuevo permiso dentro del catálogo IAM.

      Ejemplos:

      444 = Solo lectura
      644 = Lectura escritura
      755 = Avanzado
      777 = Administrador

      Requiere permiso:

      IAM / PERMISSIONS / 755
      `,
  })
  @ApiResponse({
    status: 201,
    description: 'Permiso creado correctamente',
  })
  @ApiResponse({
    status: 409,
    description: 'Ya existe un permiso con ese código',
  })
  @Permissions('app_aim', 'resource_iam_permissions', '755')
  create(@Body() createPermissionDto: CreatePermissionDto) {
    return this.permissionsService.create(createPermissionDto);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar permisos',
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
    description: 'Listado de permisos',
  })
  @Permissions('app_aim', 'resource_iam_permissions', '444')
  @ApiQuery({
    name: 'active',
    required: false,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
  })
  findAll(
    @Query()
    query: CatalogFilterDto
  ) {
    return this.permissionsService.findAll(query);
  }

  @Get('cache-health')
  @ApiOperation({
    summary: 'Health Check del Permission Cache',
    description: `
      Verifica la integridad general del permission cache.

      Indicadores:

      - totalUsers
      - usersWithCache
      - usersWithoutCache

      Utilizado para monitoreo RBAC.
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Estado general del cache',
    schema: {
      example: {
        totalUsers: 10,
        usersWithCache: 10,
        usersWithoutCache: 0,
      },
    },
  })
  @Permissions('app_aim', 'resource_iam_permissions', '444')
  cacheHealth() {
    return this.permissionsService.cacheHealth();
  }

  @Get('effective')
  @ApiOperation({
    summary: 'Obtener permisos efectivos',
    description: `
      Retorna todos los permisos RBAC efectivos
      calculados para el usuario autenticado.

      Utiliza security.permission_cache
      como fuente principal.

      Diseñado para:

      - Frontend SPA
      - Microservicios
      - IAM Centralizado
      - Token Introspection
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Permisos efectivos obtenidos correctamente',
    type: EffectivePermissionsResponseDto,
    schema: {
      example: {
        userId: 'uuid-user',
        roles: ['ADMIN'],
        permissions: [
          {
            resource: 'USERS',
            actions: ['444', '644', '777'],
          },
        ],
      },
    },
  })
  getEffectivePermissions(
    @CurrentUser()
    user: AuthUser
  ) {
    return this.permissionsService.getEffectivePermissions(user.id);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener permiso por ID',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del permiso',
  })
  @ApiResponse({
    status: 200,
    description:
      'Permiso encontrado. Incluye trazabilidad de auditoría: created_by, created_at, updated_by (null si nunca fue modificado), updated_at, ip_creation e ip_update.',
    schema: {
      example: {
        id: 'c4f1d417-6e45-467e-b022-8c113fa7bbc3',
        internal_name: 'iam_full_access',
        external_name: 'Acceso Total',
        permission_code: '777',
        description: 'rwx rwx rwx',
        active: true,
        created_by: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
        created_at: '2026-10-15T00:51:55.114Z',
        updated_by: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
        updated_at: '2026-10-15T00:51:55.114Z',
        ip_creation: null,
        ip_update: null,
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Permiso no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_permissions', '444')
  findOne(@Param('id') id: string) {
    return this.permissionsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar permiso',
    description: `
      Actualiza nombre, descripción o propiedades del permiso.

      No modifica asignaciones RBAC existentes.
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del permiso',
  })
  @ApiResponse({
    status: 200,
    description: 'Permiso actualizado',
  })
  @Permissions('app_aim', 'resource_iam_permissions', '644')
  update(@Param('id') id: string, @Body() updatePermissionDto: UpdatePermissionDto) {
    return this.permissionsService.update(id, updatePermissionDto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Activar o desactivar permiso',
    description: `
      Permite cambiar el estado lógico del permiso.

      Impacto:

      Permissions
      ↓
      Trigger DB
      ↓
      Invalidate Cache
      ↓
      Rebuild automático
      ↓
      JWT actualizado
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del permiso',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado',
  })
  @Permissions('app_aim', 'resource_iam_permissions', '777')
  updateStatus(@Param('id') id: string, @Body() dto: UpdatePermissionStatusDto) {
    return this.permissionsService.updateStatus(id, dto.active);
  }

  @Post('cache/rebuild-user/:userId')
  @ApiOperation({
    summary: 'Reconstruir cache RBAC de un usuario',
    description: `
      Reconstruye completamente el permission_cache de un usuario.

      Proceso:

      UserRoles
      ↓
      RolePermissions
      ↓
      Permission Cache
      ↓
      Rebuild

      Utilizado para:

      - Recuperación
      - Diagnóstico
      - Soporte IAM

      No requiere que el usuario vuelva a autenticarse.
    `,
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID del usuario',
  })
  @ApiResponse({
    status: 200,
    description: 'Cache reconstruido correctamente',
    schema: {
      example: {
        userId: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
        rebuilt: 2,
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Usuario no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_permissions', '777')
  rebuildUserCache(
    @Param('userId')
    userId: string
  ) {
    return this.permissionsService.rebuildUserCache(userId);
  }

  @Post('cache/rebuild-all')
  @ApiOperation({
    summary: 'Reconstruir masivamente el permission cache',
    description: `
      Reconstruye el permission_cache de todos los usuarios activos.

      El proceso vuelve a calcular sus asignaciones a partir de:

      - Roles asignados al usuario
      - Roles asignados a módulos
      - Permisos asignados a roles
      - Estado activo de los registros relacionados

      Casos de uso:

      - Recuperación después de cambios masivos de RBAC
      - Diagnóstico y reparación del cache
      - Sincronización posterior a despliegues

      Puede tardar según la cantidad de usuarios activos.
      No modifica roles, permisos ni relaciones RBAC existentes.

      Permiso requerido:
      IAM / PERMISSIONS / 777
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Reconstrucción masiva del permission cache completada',
    schema: {
      example: {
        processed: 125,
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @Permissions('app_aim', 'resource_iam_permissions', '777')
  rebuildAllCaches() {
    return this.permissionsService.rebuildAllCaches();
  }

  @Get(':id/relations')
  @Permissions('app_aim', 'resource_iam_permissions', '444')
  @ApiOperation({ summary: 'Consultar relaciones del permiso' })
  @ApiParam({ name: 'id', description: 'UUID del permiso', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Relaciones del permiso obtenidas correctamente.',
    type: CatalogRelationsResponseDto,
    schema: { example: catalogRelationsExample('permission') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Permiso no encontrado.' })
  getRelations(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getPermissionRelations(id, filters);
  }
}
