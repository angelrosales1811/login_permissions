import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import {
  MonitoringPageQueryDto,
  MonitoringPeriodLimitQueryDto,
  MonitoringPeriodPageQueryDto,
  MonitoringRecentQueryDto,
} from './dto/monitoring-query.dto';
import {
  MonitoringApplicationsCatalogResponseDto,
  MonitoringApplicationsUsageResponseDto,
  MonitoringDashboardDto,
  MonitoringInactiveUsersResponseDto,
  MonitoringOrphansResponseDto,
  MonitoringRecentCatalogResponseDto,
  MonitoringTopUsedResponseDto,
  MonitoringTopUsersResponseDto,
  MonitoringUsersResponseDto,
} from './dto/monitoring-response.dto';
import { MonitoringCatalogsService } from './services/monitoring-catalogs.service';
import { MonitoringOverviewService } from './services/monitoring-overview.service';
import { MonitoringUsersService } from './services/monitoring-users.service';

@ApiTags('Monitoring')
@ApiBearerAuth('JWT-auth')
@ApiUnauthorizedResponse({ description: 'JWT ausente, inválido o expirado.' })
@ApiForbiddenResponse({ description: 'Se requiere IAM / MONITORING / READ_ONLY (444).' })
@Controller('monitoring')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Permissions('app_aim', 'resource_monitoring', '444')
export class MonitoringController {
  constructor(
    private readonly overviewService: MonitoringOverviewService,
    private readonly usersService: MonitoringUsersService,
    private readonly catalogsService: MonitoringCatalogsService
  ) {}

  @Get('dashboard')
  @ApiOperation({
    summary: 'Consultar el resumen operativo RBAC',
    description:
      'Retorna conteos total/activo/inactivo de catálogos, relaciones RBAC y sesiones activas.',
  })
  @ApiResponse({ status: 200, type: MonitoringDashboardDto })
  getDashboard(): Promise<MonitoringDashboardDto> {
    return this.overviewService.getDashboard();
  }

  @Get('users/active')
  @ApiOperation({
    summary: 'Consultar usuarios con actividad reciente',
    description:
      'Considera inicios de sesión y accesos API exitosos de perfiles activos; excluye los accesos a Monitoring.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 25 })
  @ApiBadRequestResponse({ description: 'days, page o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringUsersResponseDto })
  getActiveUsers(
    @Query() query: MonitoringPeriodPageQueryDto
  ): Promise<MonitoringUsersResponseDto> {
    return this.usersService.getActiveUsers(query);
  }

  @Get('users/top')
  @ApiOperation({
    summary: 'Consultar usuarios más activos',
    description: 'Ordena perfiles activos por sesiones iniciadas durante el intervalo.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiBadRequestResponse({ description: 'days, page o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringTopUsersResponseDto })
  getTopUsers(
    @Query() query: MonitoringPeriodPageQueryDto
  ): Promise<MonitoringTopUsersResponseDto> {
    return this.usersService.getTopUsers(query);
  }

  @Get('users/inactive')
  @ApiOperation({
    summary: 'Consultar usuarios activos sin actividad reciente',
    description:
      'Excluye perfiles desactivados. Si nunca hubo actividad, lastAccess es null y la edad se calcula desde created_at cuando existe.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 25 })
  @ApiBadRequestResponse({ description: 'days, page o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringInactiveUsersResponseDto })
  getInactiveUsers(
    @Query() query: MonitoringPeriodPageQueryDto
  ): Promise<MonitoringInactiveUsersResponseDto> {
    return this.usersService.getInactiveUsers(query);
  }

  @Get('catalogs/by-application')
  @ApiOperation({
    summary: 'Contar catálogos y relaciones por aplicación',
    description:
      'Las relaciones de roles y usuarios se cuentan una sola vez por aplicación, evitando multiplicación por joins.',
  })
  @ApiResponse({ status: 200, type: MonitoringApplicationsCatalogResponseDto })
  getCatalogsByApplication(): Promise<MonitoringApplicationsCatalogResponseDto> {
    return this.catalogsService.getByApplication();
  }

  @Get('catalogs/orphans')
  @ApiOperation({
    summary: 'Detectar catálogos sin relaciones activas efectivas',
    description:
      'Devuelve resumen y detalles paginados. No expone emails; usuarios sin rol se reportan como cobertura.',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 50 })
  @ApiBadRequestResponse({ description: 'page o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringOrphansResponseDto })
  getOrphans(@Query() query: MonitoringPageQueryDto): Promise<MonitoringOrphansResponseDto> {
    return this.catalogsService.getOrphans(query);
  }

  @Get('catalogs/top-used')
  @ApiOperation({
    summary: 'Consultar categorías y rutas API más utilizadas',
    description:
      'Cuenta accesos HTTP exitosos por categoría y ruta normalizada; no mide lecturas individuales de registros.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiBadRequestResponse({ description: 'days o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringTopUsedResponseDto })
  getTopUsed(@Query() query: MonitoringPeriodLimitQueryDto): Promise<MonitoringTopUsedResponseDto> {
    return this.catalogsService.getTopUsed(query);
  }

  @Get('applications/top-used')
  @ApiOperation({
    summary: 'Consultar aplicaciones con más actividad API',
    description:
      'Agrupa accesos registrados por aplicación. El resultado representa tráfico de esta API, no telemetría de frontend.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiBadRequestResponse({ description: 'days o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringApplicationsUsageResponseDto })
  getTopUsedApplications(
    @Query() query: MonitoringPeriodLimitQueryDto
  ): Promise<MonitoringApplicationsUsageResponseDto> {
    return this.catalogsService.getTopUsedApplications(query);
  }

  @Get('catalogs/recent')
  @ApiOperation({
    summary: 'Consultar catálogos creados recientemente',
    description:
      'Incluye registros activos e inactivos creados dentro de la ventana; omite registros sin created_at.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 100 })
  @ApiBadRequestResponse({ description: 'days o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringRecentCatalogResponseDto })
  getRecent(@Query() query: MonitoringRecentQueryDto): Promise<MonitoringRecentCatalogResponseDto> {
    return this.catalogsService.getRecent(query);
  }
}
