import { DataSource } from 'typeorm';
import {
  DiagnosticIssuesQueryDto,
  DiagnosticSummaryQueryDto,
} from '../dto/monitoring-diagnostic.dto';
import { MonitoringDiagnosticService } from './monitoring-diagnostic.service';

describe('MonitoringDiagnosticService', () => {
  const query = jest.fn<Promise<unknown>, [string, unknown[]?]>();
  const service = new MonitoringDiagnosticService({ query } as unknown as DataSource);
  const evaluatedAt = new Date('2026-12-22T21:13:00.000Z');
  const counts = [
    { type: 'rolesWithoutPermissions', total: 1 },
    { type: 'modulesWithoutResources', total: 1 },
    { type: 'menusWithoutItems', total: 1 },
    { type: 'menusWithoutRoles', total: 1 },
    { type: 'resourcesWithoutPermissions', total: 1 },
    { type: 'usersWithoutRoles', total: 1 },
  ];

  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue([
      {
        evaluated_at: evaluatedAt,
        application_found: true,
        counts,
        issues: counts.map(({ type }, index) => ({
          type,
          entity_id: `entity-${index}`,
          application_id: index === 5 ? null : 'app-1',
          entity_name: 'SHOULD NOT BE EXPOSED',
          email: 'secret@example.test',
        })),
      },
    ]);
  });

  it('maps all six checks to stable, sanitized issues and approved severities', async () => {
    const result = await service.getIssues(new DiagnosticIssuesQueryDto());
    expect(result.total).toBe(6);
    expect(result.items.map((item) => item.severity)).toEqual([
      'WARNING',
      'WARNING',
      'WARNING',
      'WARNING',
      'WARNING',
      'INFO',
    ]);
    expect(new Set(result.items.map((item) => item.code)).size).toBe(6);
    expect(result.items[0]).toMatchObject({
      id: 'RBAC_ROLE_WITHOUT_PERMISSIONS_V1:entity-0',
      status: 'OPEN',
      observedAt: result.lastEvaluation,
    });
    expect(result.items[5].applicationId).toBeNull();
    expect(JSON.stringify(result)).not.toContain('secret@example.test');
    expect(JSON.stringify(result)).not.toContain('SHOULD NOT BE EXPOSED');
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
  });

  it('computes totals and healthy checks from the same evaluation', async () => {
    query.mockResolvedValueOnce([
      {
        evaluated_at: evaluatedAt,
        application_found: true,
        counts: counts.map((count, index) => ({ ...count, total: index < 2 ? 0 : count.total })),
        issues: [],
      },
    ]);
    const result = await service.getSummary(new DiagnosticSummaryQueryDto());
    expect(result).toMatchObject({
      critical: 0,
      warnings: 3,
      info: 1,
      totalIssues: 4,
      healthy: 2,
      evaluatedChecks: 6,
      topIssues: [],
    });
    expect(result.categories).toEqual(
      expect.arrayContaining([
        { category: 'RBAC', total: 1 },
        { category: 'NAVIGATION', total: 2 },
        { category: 'COVERAGE', total: 1 },
      ])
    );
  });

  it('passes filters and pagination as query parameters', async () => {
    await service.getIssues(
      Object.assign(new DiagnosticIssuesQueryDto(), {
        aplication: '123e4567-e89b-42d3-a456-426614174000',
        page: 3,
        limit: 10,
      })
    );
    expect(query.mock.calls[0][1]?.slice(0, 6)).toEqual([
      '123e4567-e89b-42d3-a456-426614174000',
      null,
      null,
      null,
      10,
      20,
    ]);
  });
});
