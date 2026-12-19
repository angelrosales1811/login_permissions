import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditService } from './audit.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { PermissionsGuard } from '../auth/guards/permission.guard';

import { UseGuards } from '@nestjs/common';

import { Permissions } from '../auth/decorators/permission.decorator';

import { AuditHistoryQueryDto } from './dto/audit-history-query.dto';

import { AuditHistoryResponseDto } from './dto/audit-history-response.dto';

import { AuditPaginationResponseDto } from './dto/audit-pagination-response.dto';
import { AuditResponseDto } from './dto/audit-response.dto';
import { GetAuditQueryDto } from './dto/get-audit-query.dto';
import { UserAccessHistoryQueryDto } from './dto/user-access-history-query.dto';
import { UserDateRangeQueryDto } from '../../common/dto/user-date-range-query.dto';

@ApiTags('Audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Permissions('app_aim', 'resource_iam_audit', '444')
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('rbac')
  @ApiOperation({
    summary: 'Consultar auditoría RBAC',
    description: `Consulta security.audit_log con paginación y filtros opcionales.

Filtros: page, limit (máximo 100), entity, action, userId, from, to y applicationId.
Opcionalmente startDate/endDate filtran fechas o instantes UTC y no se pueden
combinar con from/to. Cada evento incluye user_email.
Las fechas usan formato ISO-8601. Acciones RBAC: CREATE, UPDATE, ACTIVATE,
DEACTIVATE, ASSIGN_ROLE, REMOVE_ROLE, ASSIGN_MODULE, REMOVE_MODULE,
ASSIGN_RESOURCE, REMOVE_RESOURCE, ASSIGN_PERMISSION, REMOVE_PERMISSION,
ASSIGN_MENU y REMOVE_MENU.
La fuente única es security.audit_log; no existe una tabla dedicada RBAC.
Autorización: IAM / módulo AUDIT / recurso AUDIT / 444 (READ_ONLY), usando el
PermissionGuard existente.

Ejemplo: GET /audit/rbac?page=1&limit=25&entity=roles&action=UPDATE`,
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 25, description: '1–100' })
  @ApiQuery({ name: 'entity', required: false, type: String, example: 'roles' })
  @ApiQuery({ name: 'action', required: false, type: String, example: 'UPDATE' })
  @ApiQuery({
    name: 'userId',
    required: false,
    type: String,
    example: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    type: String,
    example: '2026-11-01T00:00:00.000Z',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    type: String,
    example: '2026-11-30T23:59:59.999Z',
  })
  @ApiQuery({
    name: 'applicationId',
    required: false,
    type: String,
    example: '30aa6643-de90-4dee-845c-687a31dc781f',
  })
  @ApiResponse({
    status: 200,
    type: AuditPaginationResponseDto,
    example: {
      total: 1,
      page: 1,
      limit: 25,
      items: [
        {
          id: '4102',
          entityName: 'roles',
          recordId: '9bf51a27-180b-4f91-93ba-08623b0470af',
          action: 'UPDATE',
          success: true,
        },
      ],
    },
  })
  @ApiResponse({ status: 400, description: 'Filtros inválidos' })
  @ApiResponse({ status: 401, description: 'No autenticado' })
  @ApiResponse({
    status: 403,
    description: 'Se requiere el permiso READ_ONLY (444) para el recurso AUDIT.',
  })
  getRbacHistory(@Query() query: GetAuditQueryDto): Promise<AuditPaginationResponseDto> {
    return this.auditService.getRbacHistory(query);
  }

  @Get('rbac/entity/:entity/:id')
  @ApiOperation({
    summary: 'Consultar historial completo de un registro RBAC',
    description:
      'Devuelve eventos con user_email; startDate/endDate filtran created_at por fechas o instantes UTC.',
  })
  @ApiParam({ name: 'entity', example: 'roles', description: 'Entidad RBAC en snake_case.' })
  @ApiParam({
    name: 'id',
    example: '9bf51a27-180b-4f91-93ba-08623b0470af',
    description: 'UUID del registro.',
  })
  @ApiResponse({
    status: 200,
    type: AuditResponseDto,
    isArray: true,
    example: [
      {
        id: '4102',
        entityName: 'roles',
        recordId: '9bf51a27-180b-4f91-93ba-08623b0470af',
        action: 'UPDATE',
        oldValues: { external_name: 'Operator' },
        newValues: { external_name: 'Administrator' },
        success: true,
      },
    ],
  })
  @ApiResponse({ status: 400, description: 'El id no es un UUID válido' })
  @ApiResponse({ status: 401, description: 'No autenticado' })
  @ApiResponse({
    status: 403,
    description: 'Se requiere el permiso READ_ONLY (444) para el recurso AUDIT.',
  })
  getRbacRecordHistory(
    @Param('entity') entity: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() filters: UserDateRangeQueryDto
  ): Promise<AuditResponseDto[]> {
    return this.auditService.getRbacRecordHistory(entity, id, filters);
  }

  @Get('rbac/entity/:entity')
  @ApiOperation({
    summary: 'Consultar historial completo de una entidad RBAC',
    description:
      'Devuelve eventos con user_email; startDate/endDate filtran created_at por fechas o instantes UTC.',
  })
  @ApiParam({ name: 'entity', example: 'roles', description: 'Entidad RBAC en snake_case.' })
  @ApiResponse({
    status: 200,
    type: AuditResponseDto,
    isArray: true,
    example: [
      {
        id: '4102',
        entityName: 'roles',
        recordId: '9bf51a27-180b-4f91-93ba-08623b0470af',
        action: 'UPDATE',
        oldValues: { external_name: 'Operator' },
        newValues: { external_name: 'Administrator' },
        success: true,
      },
    ],
  })
  @ApiResponse({ status: 401, description: 'No autenticado' })
  @ApiResponse({
    status: 403,
    description: 'Se requiere el permiso READ_ONLY (444) para el recurso AUDIT.',
  })
  getRbacEntityHistory(
    @Param('entity') entity: string,
    @Query() filters: UserDateRangeQueryDto
  ): Promise<AuditResponseDto[]> {
    return this.auditService.getRbacEntityHistory(entity, filters);
  }

  @Get('history')
  @ApiOperation({
    summary: 'Consultar historial global de auditoría',
    description:
      'Incluye user_email y filtros startDate/endDate sobre created_at por fechas o instantes UTC.',
  })
  @ApiResponse({
    status: 200,
    type: AuditHistoryResponseDto,
    isArray: true,
  })
  @ApiQuery({
    name: 'entity',
    required: false,
  })
  @ApiQuery({
    name: 'action',
    required: false,
  })
  @ApiQuery({
    name: 'userId',
    required: false,
  })
  @ApiQuery({
    name: 'fromDate',
    required: false,
  })
  @ApiQuery({
    name: 'toDate',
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
  findHistory(
    @Query()
    query: AuditHistoryQueryDto
  ) {
    return this.auditService.getHistory(query);
  }

  @Get('access-history')
  @ApiOperation({
    summary: 'Consultar historial de accesos',
    description: `
Consulta los accesos registrados en security.user_access_log.
Incluye user_email y filtra created_at por fechas o instantes UTC.

Fase:
4A.19 Auditoría de Accesos

Base para:
4A.20 Observabilidad y Métricas.
`,
  })
  @ApiResponse({
    status: 200,
    description: 'Historial de accesos obtenido correctamente',
  })
  getAccessHistory(
    @Query()
    query: UserAccessHistoryQueryDto
  ) {
    return this.auditService.getAccessHistory(query);
  }

  @Get('rbac-metrics')
  @ApiOperation({
    summary: 'Métricas RBAC',
    description: `
      Observabilidad del sistema RBAC.

      Incluye:

      - CACHE HIT
      - CACHE MISS
      - CACHE RECOVERED
      - PERMISSION DENIED
      - INVALID SESSION
      - REFRESH TOKEN REUSE
      `,
  })
  @ApiResponse({
    status: 200,
    description: 'Métricas RBAC obtenidas correctamente',
  })
  getRbacMetrics(@Query() filters: UserDateRangeQueryDto) {
    return this.auditService.getRbacMetrics(filters);
  }

  @Get('entities')
  @ApiOperation({
    summary: 'Obtener catálogo de entidades auditadas',
  })
  @ApiResponse({
    status: 200,
  })
  findEntities() {
    return this.auditService.findEntities();
  }

  @Get('entity/:entity/:id')
  @ApiOperation({
    summary: 'Consultar historial por entidad',
  })
  @ApiParam({
    name: 'entity',
    example: 'ROLES',
  })
  @ApiParam({
    name: 'id',
    example: '9bf51a27-180b-4f91-93ba-08623b0470af',
  })
  findEntityHistory(
    @Param('entity')
    entity: string,

    @Param('id')
    id: string
  ) {
    return this.auditService.getEntityHistory(entity, id);
  }

  @Get()
  findAll(@Query() filters: AuditHistoryQueryDto) {
    return this.auditService.getHistory(filters);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.auditService.findOne(+id);
  }
}
