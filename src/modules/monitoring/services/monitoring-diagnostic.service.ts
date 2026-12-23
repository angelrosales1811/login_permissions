import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  DiagnosticCategory,
  DiagnosticEntityType,
  DiagnosticFilterDto,
  DiagnosticIssueDto,
  DiagnosticIssuesQueryDto,
  DiagnosticIssuesResponseDto,
  DiagnosticSeverity,
  DiagnosticSummaryQueryDto,
  DiagnosticSummaryResponseDto,
} from '../dto/monitoring-diagnostic.dto';
import { MonitoringOrphanSummaryDto } from '../dto/monitoring-response.dto';
import { formatMonitoringDate } from '../monitoring-date.util';
import { ORPHAN_ROWS_CTE } from './monitoring-catalogs.service';

type OrphanType = keyof MonitoringOrphanSummaryDto;

interface DiagnosticRule {
  type: OrphanType;
  code: string;
  category: DiagnosticCategory;
  severity: DiagnosticSeverity;
  entityType: DiagnosticEntityType;
  scoped: boolean;
  description: string;
  evidence: string;
  recommendation: string;
}

const RULES: DiagnosticRule[] = [
  {
    type: 'rolesWithoutPermissions',
    code: 'RBAC_ROLE_WITHOUT_PERMISSIONS_V1',
    category: DiagnosticCategory.RBAC,
    severity: DiagnosticSeverity.WARNING,
    entityType: DiagnosticEntityType.ROLE,
    scoped: true,
    description: 'Rol activo sin permisos relacionados efectivos.',
    evidence: 'No existe una asignación activa con recurso, permiso y aplicación activos.',
    recommendation: 'Revisar si el rol requiere permisos antes de modificar su configuración.',
  },
  {
    type: 'modulesWithoutResources',
    code: 'RBAC_MODULE_WITHOUT_RESOURCES_V1',
    category: DiagnosticCategory.RBAC,
    severity: DiagnosticSeverity.WARNING,
    entityType: DiagnosticEntityType.MODULE,
    scoped: true,
    description: 'Módulo activo sin recursos relacionados efectivos.',
    evidence: 'No existe una relación activa con un recurso activo de la misma aplicación.',
    recommendation: 'Confirmar si el módulo requiere recursos para su aplicación.',
  },
  {
    type: 'menusWithoutItems',
    code: 'NAVIGATION_MENU_WITHOUT_ITEMS_V1',
    category: DiagnosticCategory.NAVIGATION,
    severity: DiagnosticSeverity.WARNING,
    entityType: DiagnosticEntityType.MENU,
    scoped: true,
    description: 'Menú activo sin elementos activos asociados.',
    evidence: 'No existe una asociación activa con un elemento activo de la misma aplicación.',
    recommendation: 'Confirmar si el menú debe contener elementos.',
  },
  {
    type: 'menusWithoutRoles',
    code: 'NAVIGATION_MENU_WITHOUT_ROLES_V1',
    category: DiagnosticCategory.NAVIGATION,
    severity: DiagnosticSeverity.WARNING,
    entityType: DiagnosticEntityType.MENU,
    scoped: true,
    description: 'Menú activo sin roles activos asociados.',
    evidence: 'No existe una asignación activa a un rol y aplicación activos.',
    recommendation: 'Confirmar si el menú debe estar asignado a algún rol.',
  },
  {
    type: 'resourcesWithoutPermissions',
    code: 'RBAC_RESOURCE_WITHOUT_PERMISSIONS_V1',
    category: DiagnosticCategory.RBAC,
    severity: DiagnosticSeverity.WARNING,
    entityType: DiagnosticEntityType.RESOURCE,
    scoped: true,
    description: 'Recurso activo sin permisos relacionados efectivos.',
    evidence: 'No existe una asignación activa con rol, permiso y aplicación activos.',
    recommendation: 'Confirmar si el recurso requiere una asignación de permisos.',
  },
  {
    type: 'usersWithoutRoles',
    code: 'COVERAGE_USER_WITHOUT_ROLES_V1',
    category: DiagnosticCategory.COVERAGE,
    severity: DiagnosticSeverity.INFO,
    entityType: DiagnosticEntityType.USER,
    scoped: false,
    description: 'Usuario activo sin roles activos asignados.',
    evidence: 'No existe una asignación activa a un rol activo.',
    recommendation: 'Revisar la cobertura de roles del usuario según su aprovisionamiento.',
  },
];

const RULES_BY_TYPE = new Map(RULES.map((rule) => [rule.type, rule]));

interface RuleCountRaw {
  type: OrphanType;
  total: number;
}

interface IssueRaw {
  type: OrphanType;
  entity_id: string;
  application_id: string | null;
}

interface EvaluationRaw {
  evaluated_at: Date | string;
  application_found: boolean;
  counts: RuleCountRaw[];
  issues: IssueRaw[];
}

interface Evaluation {
  lastEvaluation: string;
  counts: RuleCountRaw[];
  issues: DiagnosticIssueDto[];
}

@Injectable()
export class MonitoringDiagnosticService {
  constructor(private readonly dataSource: DataSource) {}

  async getSummary(query: DiagnosticSummaryQueryDto): Promise<DiagnosticSummaryResponseDto> {
    const evaluation = await this.evaluate(query, query.topPage, query.topLimit);
    const totals = { critical: 0, warnings: 0, info: 0 };
    const categories = new Map<DiagnosticCategory, number>();
    let healthy = 0;
    for (const count of evaluation.counts) {
      const rule = this.getRule(count.type);
      const total = Number(count.total);
      if (total === 0) healthy++;
      if (rule.severity === DiagnosticSeverity.CRITICAL) totals.critical += total;
      if (rule.severity === DiagnosticSeverity.WARNING) totals.warnings += total;
      if (rule.severity === DiagnosticSeverity.INFO) totals.info += total;
      categories.set(rule.category, (categories.get(rule.category) ?? 0) + total);
    }

    return {
      ...totals,
      healthy,
      evaluatedChecks: evaluation.counts.length,
      totalIssues: totals.critical + totals.warnings + totals.info,
      lastEvaluation: evaluation.lastEvaluation,
      categories: [...categories].map(([category, total]) => ({ category, total })),
      topIssues: evaluation.issues,
      topPage: query.topPage,
      topLimit: query.topLimit,
    };
  }

  async getIssues(query: DiagnosticIssuesQueryDto): Promise<DiagnosticIssuesResponseDto> {
    const evaluation = await this.evaluate(query, query.page, query.limit);
    return {
      total: evaluation.counts.reduce((sum, count) => sum + Number(count.total), 0),
      page: query.page,
      limit: query.limit,
      lastEvaluation: evaluation.lastEvaluation,
      items: evaluation.issues,
    };
  }

  private async evaluate(
    filters: DiagnosticFilterDto,
    page: number,
    limit: number
  ): Promise<Evaluation> {
    const rules = RULES.map(({ type, code, category, severity, entityType, scoped }) => ({
      type,
      code,
      category,
      severity,
      entity_type: entityType,
      scoped,
    }));
    const [row] = await this.dataSource.query<EvaluationRaw[]>(
      `${ORPHAN_ROWS_CTE},
      rules AS (
        SELECT * FROM jsonb_to_recordset($7::jsonb) AS rule(
          type text, code text, category text, severity text, entity_type text, scoped boolean
        )
        WHERE ($1::uuid IS NULL OR scoped IS TRUE)
          AND ($2::text IS NULL OR category = $2)
          AND ($3::text IS NULL OR severity = $3)
          AND ($4::text IS NULL OR entity_type = $4)
      ),
      filtered_issues AS (
        SELECT orphan.type, orphan.entity_id, orphan.application_id, rule.severity
        FROM orphan_rows orphan
        INNER JOIN rules rule ON rule.type = orphan.type
        WHERE ($1::uuid IS NULL OR orphan.application_id = $1)
      ),
      rule_counts AS (
        SELECT rules.type, COUNT(filtered_issues.entity_id)::int AS total
        FROM rules
        LEFT JOIN filtered_issues ON filtered_issues.type = rules.type
        GROUP BY rules.type
      ),
      page_rows AS (
        SELECT type, entity_id, application_id, severity
        FROM filtered_issues
        ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END,
          type, entity_id
        LIMIT $5 OFFSET $6
      )
      SELECT CURRENT_TIMESTAMP AS evaluated_at,
        ($1::uuid IS NULL OR EXISTS (
          SELECT 1 FROM public.applications WHERE id = $1
        )) AS application_found,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('type', type, 'total', total)
          ORDER BY type) FROM rule_counts), '[]'::jsonb) AS counts,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('type', type, 'entity_id', entity_id,
          'application_id', application_id)
          ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END,
          type, entity_id) FROM page_rows), '[]'::jsonb) AS issues`,
      [
        filters.aplication ?? null,
        filters.category ?? null,
        filters.severity ?? null,
        filters.entityType ?? null,
        limit,
        (page - 1) * limit,
        JSON.stringify(rules),
      ]
    );
    if (!row.application_found) {
      throw new NotFoundException('La aplicación indicada no existe');
    }
    const lastEvaluation = formatMonitoringDate(row.evaluated_at);
    return {
      lastEvaluation,
      counts: row.counts,
      issues: row.issues.map((issue) => {
        const rule = this.getRule(issue.type);
        return {
          id: `${rule.code}:${issue.entity_id}`,
          category: rule.category,
          severity: rule.severity,
          code: rule.code,
          description: rule.description,
          entityType: rule.entityType,
          entityId: issue.entity_id,
          applicationId: issue.application_id,
          observedAt: lastEvaluation,
          status: 'OPEN',
          evidence: rule.evidence,
          recommendation: rule.recommendation,
        };
      }),
    };
  }

  private getRule(type: OrphanType): DiagnosticRule {
    const rule = RULES_BY_TYPE.get(type);
    if (!rule) throw new Error(`Regla de diagnóstico desconocida: ${type}`);
    return rule;
  }
}
