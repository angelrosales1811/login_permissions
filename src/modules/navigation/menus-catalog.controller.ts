import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import { findRelationOrThrow } from '../../common/utils/relation-lookup.util';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { CatalogRelationsService } from '../catalog-insights/catalog-relations.service';
import { DiagramBuilderService } from '../catalog-insights/diagram-builder.service';
import { MenuItemFilterDto } from './dto/menu-item-filter.dto';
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

  @Get(':id/menuItems/:menuItemId')
  @Permissions('app_aim', 'resource_iam_navigation', '444')
  @ApiOperation({ summary: 'Consultar una relación menú-menu item' })
  @ApiParam({ name: 'id', description: 'UUID del menú', format: 'uuid' })
  @ApiParam({ name: 'menuItemId', description: 'UUID del menu item', format: 'uuid' })
  @ApiOkResponse({ description: 'Relación menú-menu item obtenida correctamente.' })
  @ApiBadRequestResponse({ description: 'Un identificador no es un UUID válido.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @ApiNotFoundResponse({ description: 'Menú o relación no encontrada.' })
  getMenuItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('menuItemId', ParseUUIDPipe) menuItemId: string
  ) {
    return findRelationOrThrow({
      load: (query: MenuItemFilterDto) => this.navigationService.findMenuItems(id, query),
      match: (item) => item.menu_item_id === menuItemId,
      label: 'MenuMenuItem',
      ids: `${id}/${menuItemId}`,
    });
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
}
