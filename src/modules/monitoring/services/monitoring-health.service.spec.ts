import { DataSource } from 'typeorm';
import { MonitoringAnalyticsQueryDto } from '../dto/monitoring-analytics-query.dto';
import { MonitoringHealthService } from './monitoring-health.service';

describe('MonitoringHealthService', () => {
  it('returns zero-result lists and preserves the user-session interval semantics', async () => {
    const query = jest
      .fn<Promise<unknown>, [string, unknown[]?]>()
      .mockResolvedValueOnce([{ total: 0, summary: [], by_application: [], items: [] }])
      .mockResolvedValueOnce([{ total: 0, items: [] }])
      .mockResolvedValueOnce([
        {
          total: 0,
          total_user: 0,
          without_roles: 0,
          inactive_users: 0,
          without_sessions: 0,
          items: [],
        },
      ]);
    const service = new MonitoringHealthService({ query } as unknown as DataSource);

    const result = await service.getHealth(new MonitoringAnalyticsQueryDto());

    expect(result).toMatchObject({
      catalogs_total: 0,
      catalogs_by_type: [],
      catalog_issues: [],
      relations_total: 0,
      inactive_relations: [],
      total_user: 0,
      users_without_roles_total: 0,
      users_without_sessions_total: 0,
      user_issues: [],
    });
    expect(query.mock.calls[2][1]?.[2]).toBeNull();
    expect(query.mock.calls[2][0]).toContain('user_session.login_at >= $1');
    expect(query.mock.calls[2][0]).toContain('user_session.login_at < $2');
  });

  it('returns catalog record totals independently of issues and applies the application filter', async () => {
    const applicationId = '10000000-0000-4000-8000-000000000001';
    const query = jest
      .fn<Promise<unknown>, [string, unknown[]?]>()
      .mockResolvedValueOnce([
        {
          total: 2,
          summary: [
            { type: 'menus', total: '1', inactive: '0', orphaned: '2' },
            { type: 'permissions', total: '3', inactive: '0', orphaned: '0' },
            { type: 'roles', total: '0', inactive: '0', orphaned: '0' },
          ],
          by_application: [],
          items: [],
        },
      ])
      .mockResolvedValueOnce([{ total: 0, items: [] }])
      .mockResolvedValueOnce([
        {
          total: 0,
          total_user: 0,
          without_roles: 0,
          inactive_users: 0,
          without_sessions: 0,
          items: [],
        },
      ]);
    const service = new MonitoringHealthService({ query } as unknown as DataSource);
    const params = new MonitoringAnalyticsQueryDto();
    params.application_id = applicationId;

    const result = await service.getHealth(params);

    expect(result.catalogs_by_type).toEqual([
      { type: 'menus', total: 1, inactive: 0, orphaned: 2 },
      { type: 'permissions', total: 3, inactive: 0, orphaned: 0 },
      { type: 'roles', total: 0, inactive: 0, orphaned: 0 },
    ]);
    expect(result.catalogs_total).toBe(2);
    expect(query.mock.calls[0][1]).toEqual([applicationId, 25, 0]);
    expect(query.mock.calls[0][0]).toMatch(
      /SELECT type, COUNT\(\*\)::int AS total\s+FROM catalog_records\s+WHERE \$1::uuid IS NULL OR application_id IS NULL OR application_id = \$1/
    );
  });

  it('counts unique users with roles in the selected application', async () => {
    const applicationId = '10000000-0000-4000-8000-000000000001';
    const query = jest
      .fn<Promise<unknown>, [string, unknown[]?]>()
      .mockResolvedValueOnce([{ total: 0, summary: [], by_application: [], items: [] }])
      .mockResolvedValueOnce([{ total: 0, items: [] }])
      .mockResolvedValueOnce([
        {
          total: 2,
          total_user: '2',
          without_roles: 0,
          inactive_users: '1',
          without_sessions: '1',
          items: [
            {
              user_id: '20000000-0000-4000-8000-000000000001',
              display_name: 'Usuario de ejemplo',
              type: 'INACTIVE_PROFILE',
              reason: 'Perfil inactivo',
              active: false,
            },
          ],
        },
      ]);
    const service = new MonitoringHealthService({ query } as unknown as DataSource);
    const params = new MonitoringAnalyticsQueryDto();
    params.application_id = applicationId;

    const result = await service.getHealth(params);

    expect(result.total_user).toBe(2);
    expect(result.inactive_users_total).toBe(1);
    expect(result.users_without_sessions_total).toBe(1);
    expect(result.user_issues).toHaveLength(1);
    expect(query.mock.calls[2][1]?.[2]).toBe(applicationId);
    expect(query.mock.calls[2][0]).toMatch(
      /FROM public\.user_profiles profile\s+WHERE EXISTS \(\s+SELECT 1\s+FROM public\.user_roles user_role\s+JOIN public\.roles role ON role\.id = user_role\.role_id\s+WHERE user_role\.user_id = profile\.id\s+AND \(\$3::uuid IS NULL OR role\.application_id = \$3\)/
    );
    expect(query.mock.calls[2][0]).toContain(
      '(SELECT COUNT(*)::int FROM scoped_users) AS total_user'
    );
    expect(query.mock.calls[2][0].match(/FROM scoped_users profile/g)).toHaveLength(3);
    expect(query.mock.calls[2][0]).toContain(
      '($3::uuid IS NULL OR user_session.application_id = $3)'
    );
  });
});
