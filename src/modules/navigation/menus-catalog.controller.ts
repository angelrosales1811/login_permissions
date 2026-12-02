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
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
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
import { UpdateStatusDto } from '../../common/dto/update-status.dto';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { AssignMenuPermissionToMenuDto } from './dto/assign-menu-permission-to-menu.dto';
import { MenuPermissionAssignmentResponseDto } from './dto/menu-permission-assignment-response.dto';
import { UpdateMenuPermissionsToMenuDto } from './dto/update-menu-permissions-to-menu.dto';
import { NavigationService } from './navigation.service';

@ApiTags('Menus')
@ApiBearerAuth('JWT-auth')
@Controller('menus')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MenusCatalogController {
  constructor(
    private readonly catalogRelationsService: CatalogRelationsService,
    private readonly diagramBuilderService: DiagramBuilderService,
    private readonly navigationService: NavigationService
  ) {}

  @Get(':id/relations')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({ summary: 'Consultar relaciones del menú' })
  @ApiParam({ name: 'id', description: 'UUID del menú', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Relaciones del menú obtenidas correctamente.',
    type: CatalogRelationsResponseDto,
    schema: { example: catalogRelationsExample('menu') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Menú no encontrado.' })
  getRelations(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getMenuRelations(id, filters);
  }

  @Get(':id/users')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({ summary: 'Consultar usuarios con visibilidad efectiva del menú' })
  @ApiParam({ name: 'id', description: 'UUID del menú', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye usuarios y relaciones inactivos.',
  })
  @ApiOkResponse({
    description: 'Usuarios relacionados con el menú.',
    type: CatalogUsersResponseDto,
    schema: { example: catalogUsersExample('menu') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Menú no encontrado.' })
  getUsers(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.catalogRelationsService.getMenuUsers(id, filters);
  }

  @Get(':id/diagram')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({ summary: 'Obtener diagrama del menú' })
  @ApiParam({ name: 'id', description: 'UUID del menú', format: 'uuid' })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluye entidades y relaciones inactivas.',
  })
  @ApiOkResponse({
    description: 'Diagrama del menú obtenido correctamente.',
    type: DiagramResponseDto,
    schema: { example: diagramExample('menu') },
  })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Menú no encontrado.' })
  getDiagram(@Param('id', ParseUUIDPipe) id: string, @Query() filters: CatalogFilterDto) {
    return this.diagramBuilderService.buildMenuDiagram(id, filters);
  }

  @Post(':id/permissions')
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({
    summary: 'Asignar permiso a todos los MenuItems activos del menú',
    description:
      'Crea o reactiva las asociaciones MenuPermission para los MenuItems activos. Una asociación ya activa se conserva sin duplicarse.',
  })
  @ApiParam({ name: 'id', description: 'UUID del menú', format: 'uuid' })
  @ApiBody({ type: AssignMenuPermissionToMenuDto })
  @ApiCreatedResponse({
    description: 'Asociaciones de permiso creadas o reactivadas.',
    type: MenuPermissionAssignmentResponseDto,
    isArray: true,
  })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Menú o permiso no encontrado o inactivo.' })
  assignPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignMenuPermissionToMenuDto
  ) {
    return this.navigationService.assignMenuPermissionsToMenu(id, dto);
  }

  @Patch(':id/permissions/:permissionId/status')
  @Permissions('app_aim', 'resource_iam_navigation', '777')
  @ApiOperation({
    summary: 'Activar o desactivar el permiso en todos los MenuItems activos del menú',
  })
  @ApiParam({ name: 'id', description: 'UUID del menú', format: 'uuid' })
  @ApiParam({ name: 'permissionId', description: 'UUID del permiso', format: 'uuid' })
  @ApiBody({ type: UpdateStatusDto })
  @ApiOkResponse({
    description: 'Estado de las asociaciones actualizado.',
    type: MenuPermissionAssignmentResponseDto,
    isArray: true,
  })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Menú, permiso o asociación no encontrada.' })
  updatePermissionStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('permissionId', ParseUUIDPipe) permissionId: string,
    @Body() dto: UpdateStatusDto
  ) {
    return this.navigationService.updateMenuPermissionStatusForMenu(id, permissionId, dto.active);
  }

  @Post(':id/permissions/impact')
  @HttpCode(HttpStatus.OK)
  @Permissions('app_aim', 'resource_iam_navigation', '644')
  @ApiOperation({ summary: 'Previsualizar el impacto de reemplazar permisos del menú' })
  @ApiParam({ name: 'id', description: 'UUID del menú', format: 'uuid' })
  @ApiBody({ type: UpdateMenuPermissionsToMenuDto })
  @ApiOkResponse({
    description: 'Impacto calculado sin modificar datos.',
    type: RelationshipImpactResponseDto,
  })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Menú o permiso no encontrado o inactivo.' })
  getPermissionImpact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMenuPermissionsToMenuDto
  ) {
    return this.navigationService.getMenuPermissionsImpact(id, dto);
  }
}
