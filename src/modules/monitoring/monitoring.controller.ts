import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { MonitoringAnalyticsQueryDto } from './dto/monitoring-analytics-query.dto';
import {
  DiagnosticIssuesQueryDto,
  DiagnosticIssuesResponseDto,
  DiagnosticSummaryQueryDto,
  DiagnosticSummaryResponseDto,
} from './dto/monitoring-diagnostic.dto';
import {
  MonitoringActiveUsersQueryDto,
  MonitoringPageQueryDto,
  MonitoringPeriodLimitQueryDto,
  MonitoringPeriodPageQueryDto,
  MonitoringRecentQueryDto,
} from './dto/monitoring-query.dto';
import { MonitoringHealthResponseDto } from './dto/monitoring-health.dto';
import { MonitoringSecurityResponseDto } from './dto/monitoring-security.dto';
import { MonitoringUsageResponseDto } from './dto/monitoring-usage.dto';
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
import { MonitoringDiagnosticService } from './services/monitoring-diagnostic.service';
import { MonitoringOverviewService } from './services/monitoring-overview.service';
import { MonitoringUsersService } from './services/monitoring-users.service';
import { MonitoringHealthService } from './services/monitoring-health.service';
import { MonitoringSecurityService } from './services/monitoring-security.service';
import { MonitoringUsageService } from './services/monitoring-usage.service';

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
    private readonly catalogsService: MonitoringCatalogsService,
    private readonly diagnosticService: MonitoringDiagnosticService,
    private readonly healthService: MonitoringHealthService,
    private readonly usageService: MonitoringUsageService,
    private readonly securityService: MonitoringSecurityService
  ) {}

  @Get('health')
  @ApiOperation({
    summary: 'Consultar la salud de catálogos, relaciones RBAC y usuarios',
    description:
      'Lista catálogos inactivos/huérfanos, relaciones directamente inactivas y perfiles sin roles o sesiones. Perfil inactivo no equivale a bloqueo de Auth. Solo lectura.',
  })
  @ApiBadRequestResponse({ description: 'Fechas, período, filtros o paginación inválidos.' })
  @ApiResponse({ status: 200, type: MonitoringHealthResponseDto })
  getHealth(@Query() query: MonitoringAnalyticsQueryDto): Promise<MonitoringHealthResponseDto> {
    return this.healthService.getHealth(query);
  }

  @Get('usage')
  @ApiOperation({
    summary: 'Consultar uso, usuarios activos y tendencia de sesiones',
    description:
      'Incluye usuarios ordenados por sesiones, uso auditado de catálogos y serie horaria/diaria/semanal. IPs agregadas a prefijos de red. El uso de catálogos requiere el ID en la ruta auditada.',
  })
  @ApiBadRequestResponse({ description: 'Fechas, período, filtros o paginación inválidos.' })
  @ApiResponse({ status: 200, type: MonitoringUsageResponseDto })
  getUsage(@Query() query: MonitoringAnalyticsQueryDto): Promise<MonitoringUsageResponseDto> {
    return this.usageService.getUsage(query);
  }

  @Get('security')
  @ApiOperation({
    summary: 'Consultar eventos, fallos de inicio de sesión y señales de riesgo',
    description:
      'Agrupa eventos por día local y severidad/tipo, enmascara correos y reporta señales agregadas como sospechas, no ataques confirmados. Solo lectura.',
  })
  @ApiBadRequestResponse({ description: 'Fechas, período, filtros o paginación inválidos.' })
  @ApiResponse({ status: 200, type: MonitoringSecurityResponseDto })
  getSecurity(@Query() query: MonitoringAnalyticsQueryDto): Promise<MonitoringSecurityResponseDto> {
    return this.securityService.getSecurity(query);
  }

  @Get('diagnostics/summary')
  @ApiOperation({
    summary: 'Consultar el resumen del diagnóstico actual',
    description:
      'Evalúa las reglas de cobertura RBAC al momento de la consulta. healthy cuenta reglas sin hallazgos, no entidades sanas. Cada solicitud genera una evaluación independiente; no existe historial de incidencias.',
  })
  @ApiBadRequestResponse({ description: 'Filtros o paginación inválidos.' })
  @ApiNotFoundResponse({ description: 'La aplicación indicada no existe.' })
  @ApiResponse({ status: 200, type: DiagnosticSummaryResponseDto })
  getDiagnosticSummary(
    @Query() query: DiagnosticSummaryQueryDto
  ): Promise<DiagnosticSummaryResponseDto> {
    return this.diagnosticService.getSummary(query);
  }

  @Get('diagnostics/issues')
  @ApiOperation({
    summary: 'Consultar hallazgos del diagnóstico actual',
    description:
      'Devuelve hallazgos de cobertura RBAC paginados. OPEN significa detectado en esta evaluación y no representa un estado persistido. El filtro aplication excluye los hallazgos sin aplicación identificable.',
  })
  @ApiBadRequestResponse({ description: 'Filtros o paginación inválidos.' })
  @ApiNotFoundResponse({ description: 'La aplicación indicada no existe.' })
  @ApiResponse({ status: 200, type: DiagnosticIssuesResponseDto })
  getDiagnosticIssues(
    @Query() query: DiagnosticIssuesQueryDto
  ): Promise<DiagnosticIssuesResponseDto> {
    return this.diagnosticService.getIssues(query);
  }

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
      'Considera inicios de sesión y accesos API exitosos de perfiles activos; incluye user_email. startDate/endDate sustituyen days.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 25 })
  @ApiBadRequestResponse({ description: 'days, page o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringUsersResponseDto })
  getActiveUsers(
    @Query() query: MonitoringActiveUsersQueryDto
  ): Promise<MonitoringUsersResponseDto> {
    return this.usersService.getActiveUsers(query);
  }

  @Get('users/top')
  @ApiOperation({
    summary: 'Consultar usuarios más activos',
    description:
      'Ordena perfiles activos por sesiones; incluye user_email. startDate/endDate sustituyen days.',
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
      'Perfiles activos sin actividad durante el intervalo; incluye user_email. startDate/endDate sustituyen days.',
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
      'Cuenta accesos HTTP exitosos por categoría y ruta normalizada; startDate/endDate sustituyen days.',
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
      'Agrupa accesos por aplicación; startDate/endDate sustituyen days. No es telemetría de frontend.',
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
      'Incluye registros creados en la ventana; startDate/endDate sustituyen days. Omite registros sin created_at.',
  })
  @ApiQuery({ name: 'days', required: false, type: Number, example: 30 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 100 })
  @ApiBadRequestResponse({ description: 'days o limit fuera del rango permitido.' })
  @ApiResponse({ status: 200, type: MonitoringRecentCatalogResponseDto })
  getRecent(@Query() query: MonitoringRecentQueryDto): Promise<MonitoringRecentCatalogResponseDto> {
    return this.catalogsService.getRecent(query);
  }
}
