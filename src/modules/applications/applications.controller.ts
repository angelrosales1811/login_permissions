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

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';

import { Permissions } from '../auth/decorators/permission.decorator';

import { ApplicationsService } from './applications.service';

import {
  catalogRelationsExample,
  catalogUsersExample,
  diagramExample,
} from '../../common/dto/catalog-api-examples';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CatalogRelationsResponseDto } from '../../common/dto/catalog-relations-response.dto';
import { CatalogUsersResponseDto } from '../../common/dto/catalog-users-response.dto';
import { DiagramResponseDto } from '../../common/dto/diagram-response.dto';
import { UpdateStatusDto } from '../../common/dto/update-status.dto';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { UpdateApplicationDto } from './dto/update-application.dto';

@ApiTags('Applications')
@ApiBearerAuth('JWT-auth')
@Controller('applications')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ApplicationsController {
  constructor(
    private readonly applicationsService: ApplicationsService,
    private readonly catalogRelationsService: CatalogRelationsService,
    private readonly diagramBuilderService: DiagramBuilderService
  ) {}

  @Post()
  @Permissions('app_aim', 'resource_iam_applications', '755')
  @ApiOperation({
    summary: 'Crear aplicación',
    description: `
    Crea una nueva aplicación dentro de la plataforma.

    Ejemplos:

    IAM
    CRM
    PORTAL

    Las aplicaciones representan el nivel superior del modelo RBAC.

    Jerarquía:

    Application
    ↓
    Module
    ↓
    Resource
    ↓
    Permission
    ↓
    Role
    ↓
    JWT

    Permiso requerido:

    IAM / APPLICATIONS / 755
    `,
  })
  @ApiResponse({
    status: 201,
    description: 'Aplicación creada correctamente',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @ApiResponse({
    status: 409,
    description: 'La aplicación ya existe',
  })
  create(@Body() dto: CreateApplicationDto) {
    return this.applicationsService.create(dto);
  }

  @Get()
  @Permissions('app_aim', 'resource_iam_applications', '444')
  @ApiOperation({
    summary: 'Obtener aplicaciones',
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

      Permiso requerido:

      IAM / APPLICATIONS / 444
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Listado de aplicaciones obtenido correctamente',
  })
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
    return this.applicationsService.findAll(query);
  }

  @Get(':id')
  @Permissions('app_aim', 'resource_iam_applications', '444')
  @ApiOperation({
    summary: 'Obtener aplicación por ID',
    description: `
    Consulta el detalle de una aplicación específica.

    La información incluye:

    - Código
    - Nombre
    - Ruta
    - Estado
    - Datos de auditoría

    Permiso requerido:

    IAM / APPLICATIONS / 444
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID de la aplicación',
  })
  @ApiResponse({
    status: 200,
    description: 'Aplicación encontrada',
  })
  @ApiResponse({
    status: 404,
    description: 'Aplicación no encontrada',
  })
  findOne(@Param('id') id: string) {
    return this.applicationsService.findOne(id);
  }

  @Patch(':id')
  @Permissions('app_aim', 'resource_iam_applications', '644')
  @ApiOperation({
    summary: 'Actualizar aplicación',
    description: `
    Permite modificar la configuración funcional de una aplicación.

    Puede actualizar:

    - code
    - name
    - description
    - icon
    - route

    No modifica permisos ni asignaciones RBAC.

    Permiso requerido:

    IAM / APPLICATIONS / 644
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID de la aplicación',
  })
  @ApiResponse({
    status: 200,
    description: 'Aplicación actualizada correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Aplicación no encontrada',
  })
  update(@Param('id') id: string, @Body() dto: UpdateApplicationDto) {
    return this.applicationsService.update(id, dto);
  }

  @Patch(':id/status')
  @Permissions('app_aim', 'resource_iam_applications', '777')
  @ApiOperation({
    summary: 'Activar o desactivar aplicación',
    description: `
      Cambia el estado lógico de la aplicación mediante la columna active.
      Permite activar una aplicación desactivada o desactivar una aplicación activa.
      No elimina el registro físicamente.

      Al desactivar la aplicación, sus módulos, recursos y permisos asociados
      dejan de estar disponibles para las asignaciones RBAC efectivas.
      El cambio puede invalidar y reconstruir el permission cache de los usuarios afectados.

      Permiso requerido:
      IAM / APPLICATIONS / 777
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID de la aplicación',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado de la aplicación actualizado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Aplicación no encontrada',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  updateStatus(@Param('id') id: string, @Body() dto: UpdateStatusDto) {
    return this.applicationsService.updateStatus(id, dto.active);
  }

  @Get(':id/relations')
  @Permissions('app_aim', 'resource_iam_applications', '444')
  @ApiOperation({ summary: 'Consultar relaciones de la aplicación' })
  @ApiParam({ name: 'id', description: 'UUID de la aplicación', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Relaciones de la aplicación obtenidas correctamente.',
    type: CatalogRelationsResponseDto,
    schema: { example: catalogRelationsExample('application') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Aplicación no encontrada.' })
  getRelations(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getApplicationRelations(id, filters);
  }

  @Get(':id/users')
  @Permissions('app_aim', 'resource_iam_applications', '444')
  @ApiOperation({ summary: 'Consultar usuarios relacionados con la aplicación' })
  @ApiParam({ name: 'id', description: 'UUID de la aplicación', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye usuarios y relaciones inactivos.',
  })
  @ApiOkResponse({
    description: 'Usuarios relacionados con la aplicación.',
    type: CatalogUsersResponseDto,
    schema: { example: catalogUsersExample('application') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Aplicación no encontrada.' })
  getRelatedUsers(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getApplicationUsers(id, filters);
  }

  @Get(':id/diagram')
  @Permissions('app_aim', 'resource_iam_applications', '444')
  @ApiOperation({ summary: 'Obtener diagrama de la aplicación' })
  @ApiParam({ name: 'id', description: 'UUID de la aplicación', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Diagrama de la aplicación obtenido correctamente.',
    type: DiagramResponseDto,
    schema: { example: diagramExample('application') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Aplicación no encontrada.' })
  getDiagram(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.diagramBuilderService.buildApplicationDiagram(id, filters);
  }
}
