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

import { ModulesService } from './modules.service';

import { catalogRelationsExample, diagramExample } from '../../common/dto/catalog-api-examples';
import { CatalogFilterDto } from '../../common/dto/catalog-filter.dto';
import { CatalogRelationsResponseDto } from '../../common/dto/catalog-relations-response.dto';
import { DiagramResponseDto } from '../../common/dto/diagram-response.dto';
import { RelationshipImpactResponseDto } from '../../common/dto/relationship-impact.dto';
import { UpdateStatusDto } from '../../common/dto/update-status.dto';
import { findRelationOrThrow } from '../../common/utils/relation-lookup.util';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { AssignModuleResourceDto } from './dto/assign-module-resource.dto';
import { CreateModuleDto } from './dto/create-module.dto';
import { UpdateModuleResourceStatusDto } from './dto/update-module-resource-status.dto';
import { UpdateModuleResourcesDto } from './dto/update-module-resources.dto';
import { UpdateModuleDto } from './dto/update-module.dto';

@ApiTags('Modules')
@ApiBearerAuth('JWT-auth')
@Controller('modules')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ModulesController {
  constructor(
    private readonly modulesService: ModulesService,
    private readonly catalogRelationsService: CatalogRelationsService,
    private readonly diagramBuilderService: DiagramBuilderService
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Crear módulo',
    description: `
    Crea un nuevo módulo funcional dentro de una aplicación.

    Ejemplos:

    IAM
    USERS
    ROLES
    PERMISSIONS
    AUDIT

    Los módulos son utilizados para:

    - Menú dinámico
    - Matriz RBAC
    - Organización funcional
    - Control de acceso

    Permiso requerido:

    IAM / MODULES / 755
    `,
  })
  @ApiResponse({
    status: 201,
    description: 'Módulo creado correctamente',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @ApiResponse({
    status: 409,
    description: 'El módulo ya existe',
  })
  @Permissions('app_aim', 'resource_iam_modules', '755')
  create(@Body() dto: CreateModuleDto) {
    return this.modulesService.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Obtener módulos',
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

      IAM / MODULES / 444
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Listado de módulos obtenido correctamente',
  })
  @Permissions('app_aim', 'resource_iam_modules', '444')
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
    return this.modulesService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener módulo por ID',
    description: `
    Consulta el detalle de un módulo específico.

    La información incluye:

    - Identificador
    - Aplicación asociada
    - Estado
    - Auditoría

    Permiso requerido:

    IAM / MODULES / 444
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del módulo',
  })
  @ApiResponse({
    status: 200,
    description: 'Módulo encontrado',
  })
  @ApiResponse({
    status: 404,
    description: 'Módulo no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_modules', '444')
  findOne(@Param('id') id: string) {
    return this.modulesService.findOne(id);
  }

  @Get(':id/resources')
  @ApiOperation({
    summary: 'Consultar recursos del módulo',
    description: `
  Obtiene todos los recursos asociados al módulo.

  Tabla relacionada:

  public.module_resources

  El campo id es la llave primaria de la asignación; resource_id identifica el recurso.
  module_name y resource_name contienen los nombres visibles del módulo y recurso.

  Filtros soportados:

  GET ?active=true

  GET ?active=false

  GET ?includeInactive=true
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del módulo',
  })
  @ApiQuery({
    name: 'active',
    required: false,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
  })
  @ApiResponse({
    status: 200,
    description: 'Asignaciones de recursos obtenidas correctamente.',
    schema: {
      example: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          module_id: '550e8400-e29b-41d4-a716-446655440001',
          resource_id: '550e8400-e29b-41d4-a716-446655440002',
          module_name: 'Administración',
          resource_name: 'Usuarios',
          active: true,
        },
      ],
    },
  })
  @Permissions('app_aim', 'resource_iam_modules', '444')
  getModuleResources(@Param('id') id: string, @Query() query: CatalogFilterDto) {
    return this.modulesService.getModuleResources(id, query);
  }

  @Get(':id/resources/:resourceId')
  @Permissions('app_aim', 'resource_iam_modules', '444')
  @ApiOperation({ summary: 'Consultar una asignación módulo-recurso' })
  @ApiParam({ name: 'id', description: 'UUID del módulo', format: 'uuid' })
  @ApiParam({ name: 'resourceId', description: 'UUID del recurso', format: 'uuid' })
  @ApiOkResponse({ description: 'Asignación módulo-recurso obtenida correctamente.' })
  @ApiNotFoundResponse({ description: 'Módulo o asignación no encontrada.' })
  getModuleResource(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('resourceId', ParseUUIDPipe) resourceId: string
  ) {
    return findRelationOrThrow({
      load: (query: CatalogFilterDto) => this.modulesService.getModuleResources(id, query),
      match: (item) => item.resource_id === resourceId,
      label: 'ModuleResource',
      ids: `${id}/${resourceId}`,
    });
  }

  @Post(':id/resources')
  @ApiOperation({
    summary: 'Asignar recurso al módulo',
  })
  @ApiParam({ name: 'id', description: 'UUID del módulo', format: 'uuid' })
  @ApiBody({ type: AssignModuleResourceDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiNotFoundResponse({ description: 'Módulo o recurso no encontrado o inactivo.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_modules', '644')
  assignModuleResource(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignModuleResourceDto
  ) {
    return this.modulesService.assignModuleResource(id, dto);
  }

  @Patch(':id/resources/:resourceId/status')
  @ApiOperation({
    summary: 'Actualizar estado de asignación módulo-recurso',
  })
  @ApiParam({ name: 'id', description: 'UUID del módulo', format: 'uuid' })
  @ApiParam({ name: 'resourceId', description: 'UUID del recurso', format: 'uuid' })
  @ApiBody({ type: UpdateModuleResourceStatusDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiNotFoundResponse({ description: 'La relación o una entidad relacionada no existe.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_modules', '777')
  updateModuleResourceStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('resourceId', ParseUUIDPipe) resourceId: string,
    @Body() dto: UpdateModuleResourceStatusDto
  ) {
    return this.modulesService.updateModuleResourceStatus(id, resourceId, dto.active);
  }

  @Put(':id/resources')
  @ApiOperation({
    summary: 'Reemplazar recursos del módulo',
  })
  @ApiParam({ name: 'id', description: 'UUID del módulo', format: 'uuid' })
  @ApiBody({ type: UpdateModuleResourcesDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiNotFoundResponse({ description: 'Módulo o recurso no encontrado o inactivo.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_modules', '644')
  updateModuleResources(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateModuleResourcesDto
  ) {
    return this.modulesService.updateModuleResources(id, dto);
  }

  @Post(':id/resources/impact')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Previsualizar el impacto de reemplazar recursos del módulo',
    description: 'Calcula las diferencias sin modificar relaciones ni cachés.',
  })
  @ApiParam({ name: 'id', description: 'UUID del módulo', format: 'uuid' })
  @ApiBody({ type: UpdateModuleResourcesDto })
  @ApiOkResponse({ description: 'Impacto calculado.', type: RelationshipImpactResponseDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiNotFoundResponse({ description: 'Módulo o recurso no encontrado o inactivo.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_modules', '644')
  getModuleResourcesImpact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateModuleResourcesDto
  ) {
    return this.modulesService.getModuleResourcesImpact(id, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar módulo',
    description: `
    Permite modificar la configuración del módulo.

    Puede actualizar:

    - Nombre interno
    - Nombre externo
    - Descripción
    - Configuración funcional

    No modifica permisos ni asignaciones RBAC.

    Permiso requerido:

    IAM / MODULES / 644
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del módulo',
  })
  @ApiResponse({
    status: 200,
    description: 'Módulo actualizado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Módulo no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_modules', '644')
  update(@Param('id') id: string, @Body() dto: UpdateModuleDto) {
    return this.modulesService.update(id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Activar o desactivar módulo',
    description: `
      Cambia el estado lógico del módulo mediante la columna active.
      Permite activar un módulo desactivado o desactivar un módulo activo.
      No elimina el registro físicamente.

      Al desactivar el módulo, deja de estar disponible en las asignaciones
      rol-módulo, en la navegación dinámica y en el acceso efectivo.
      El cambio provoca la reconstrucción automática del permission cache.

      Permiso requerido:
      IAM / MODULES / 777
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del módulo',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado del módulo actualizado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Módulo no encontrado',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @Permissions('app_aim', 'resource_iam_modules', '777')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateStatusDto) {
    return this.modulesService.updateStatus(id, dto.active);
  }

  @Get(':id/relations')
  @Permissions('app_aim', 'resource_iam_modules', '444')
  @ApiOperation({ summary: 'Consultar relaciones del módulo' })
  @ApiParam({ name: 'id', description: 'UUID del módulo', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Relaciones del módulo obtenidas correctamente.',
    type: CatalogRelationsResponseDto,
    schema: { example: catalogRelationsExample('module') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Módulo no encontrado.' })
  getRelations(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getModuleRelations(id, filters);
  }

  @Get(':id/diagram')
  @Permissions('app_aim', 'resource_iam_modules', '444')
  @ApiOperation({ summary: 'Obtener diagrama del módulo' })
  @ApiParam({ name: 'id', description: 'UUID del módulo', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Diagrama del módulo obtenido correctamente.',
    type: DiagramResponseDto,
    schema: { example: diagramExample('module') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Módulo no encontrado.' })
  getDiagram(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.diagramBuilderService.buildModuleDiagram(id, filters);
  }
}
