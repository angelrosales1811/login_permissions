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
      users_without_roles_total: 0,
      users_without_sessions_total: 0,
      user_issues: [],
    });
    expect(query.mock.calls[2][0]).toContain('user_session.login_at >= $1');
    expect(query.mock.calls[2][0]).toContain('user_session.login_at < $2');
  });
});
