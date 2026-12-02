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

import { catalogRelationsExample, diagramExample } from '../../common/dto/catalog-api-examples';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CatalogRelationsResponseDto } from '../../common/dto/catalog-relations-response.dto';
import { DiagramResponseDto } from '../../common/dto/diagram-response.dto';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { CreateResourceDto } from './dto/create-resource.dto';
import { UpdateResourceStatusDto } from './dto/update-resource-status.dto';
import { UpdateResourceDto } from './dto/update-resource.dto';
import { ResourcesService } from './resources.service';

@ApiTags('Resources')
@ApiBearerAuth('JWT-auth')
@Controller('resources')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ResourcesController {
  constructor(
    private readonly resourcesService: ResourcesService,
    private readonly catalogRelationsService: CatalogRelationsService,
    private readonly diagramBuilderService: DiagramBuilderService
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Crear recurso',
    description: `
    Crea un nuevo recurso dentro de una aplicación.

    Los recursos representan entidades protegidas por RBAC.

    Ejemplos:

    APPLICATIONS
    MODULES
    RESOURCES
    PERMISSIONS
    ROLES
    USERS

    Flujo RBAC:

    Application
    ↓
    Module
    ↓
    Resource
    ↓
    Role Permission
    ↓
    Permission Cache
    ↓
    JWT

    Permiso requerido:

    IAM / RESOURCES / 755
    `,
  })
  @ApiResponse({
    status: 201,
    description: 'Recurso creado correctamente',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @ApiResponse({
    status: 409,
    description: 'El recurso ya existe',
  })
  @Permissions('app_aim', 'resource_iam_resources', '755')
  create(@Body() createResourceDto: CreateResourceDto) {
    return this.resourcesService.create(createResourceDto);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar recursos',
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

      IAM / RESOURCES / 444
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Listado de recursos obtenido correctamente',
  })
  @Permissions('app_aim', 'resource_iam_resources', '444')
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
    return this.resourcesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener recurso por ID',
    description: `
    Consulta el detalle de un recurso específico.

    Incluye:

    - Datos principales
    - Aplicación asociada
    - Estado
    - Auditoría

    Permiso requerido:

    IAM / RESOURCES / 444
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del recurso',
  })
  @ApiResponse({
    status: 200,
    description: 'Recurso encontrado',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurso no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_resources', '444')
  findOne(@Param('id') id: string) {
    return this.resourcesService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar recurso',
    description: `
    Permite modificar la configuración del recurso.

    Puede actualizar:

    - internal_name
    - external_name
    - description
    - application_id

    No modifica permisos asignados.

    Permiso requerido:

    IAM / RESOURCES / 644
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del recurso',
  })
  @ApiResponse({
    status: 200,
    description: 'Recurso actualizado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurso no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_resources', '644')
  update(@Param('id') id: string, @Body() updateResourceDto: UpdateResourceDto) {
    return this.resourcesService.update(id, updateResourceDto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Activar o desactivar recurso',
    description: `
      Cambia el estado lógico del recurso mediante la columna active.
      Permite activar un recurso desactivado o desactivar un recurso activo.
      No elimina el registro físicamente.

      Al desactivar el recurso, sus relaciones y permisos asociados dejan
      de ser efectivos para las operaciones RBAC. El cambio invalida y
      reconstruye el permission cache antes de actualizar el acceso siguiente.

      Permiso requerido:
      IAM / RESOURCES / 777
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del recurso',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado del recurso actualizado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Recurso no encontrado',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @Permissions('app_aim', 'resource_iam_resources', '777')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateResourceStatusDto) {
    return this.resourcesService.updateStatus(id, dto.active);
  }

  @Get(':id/relations')
  @Permissions('app_aim', 'resource_iam_resources', '444')
  @ApiOperation({ summary: 'Consultar relaciones del recurso' })
  @ApiParam({ name: 'id', description: 'UUID del recurso', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Relaciones del recurso obtenidas correctamente.',
    type: CatalogRelationsResponseDto,
    schema: { example: catalogRelationsExample('resource') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Recurso no encontrado.' })
  getRelations(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getResourceRelations(id, filters);
  }

  @Get(':id/diagram')
  @Permissions('app_aim', 'resource_iam_resources', '444')
  @ApiOperation({ summary: 'Obtener diagrama del recurso' })
  @ApiParam({ name: 'id', description: 'UUID del recurso', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Diagrama del recurso obtenido correctamente.',
    type: DiagramResponseDto,
    schema: { example: diagramExample('resource') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Recurso no encontrado.' })
  getDiagram(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.diagramBuilderService.buildResourceDiagram(id, filters);
  }
}
