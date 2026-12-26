import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { MonitoringAnalyticsQueryDto } from '../dto/monitoring-analytics-query.dto';
import { MonitoringSecurityService } from './monitoring-security.service';

describe('MonitoringSecurityService', () => {
  it('returns masked login groups and aggregate-only risk evidence', async () => {
    const query = jest
      .fn<Promise<unknown>, [string, unknown[]?]>()
      .mockResolvedValueOnce([
        {
          total: 1,
          items: [
            {
              local_date: '2026-12-01',
              severity: 'WARNING',
              event_type: 'JWT_EXPIRED',
              count: 3,
            },
          ],
        },
      ])
      .mockResolvedValueOnce([
        {
          total: 1,
          items: [
            {
              local_date: '2026-12-01',
              email: '***@example.com',
              failure_reason: 'INVALID_CREDENTIALS',
              count: 4,
            },
          ],
        },
      ])
      .mockResolvedValueOnce([
        {
          brute_force_windows: '1',
          max_brute_force_count: '5',
          brute_force_events: '1',
          stuffing_windows: '0',
          max_accounts_per_ip: '1',
          token_windows: '0',
          max_token_events: '0',
          known_token_events: '3',
          refresh_token_reuse_events: '1',
        },
      ]);
    const configService = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const service = new MonitoringSecurityService(
      { query } as unknown as DataSource,
      configService
    );

    const result = await service.getSecurity(
      Object.assign(new MonitoringAnalyticsQueryDto(), {
        startDate: '2026-12-01T06:00:00.000Z',
        endDate: '2026-12-02T06:00:00.000Z',
      })
    );

    expect(result.login_failures[0].email).toBe('***@example.com');
    expect(result.risk_indicators[0]).toMatchObject({
      indicator: 'BRUTE_FORCE_POTENTIAL',
      level: 'MEDIUM',
      count: 5,
      evidence: { qualifying_windows: 1, correlated_security_events: 1 },
    });
    expect(result.risk_indicators[2]).toMatchObject({
      indicator: 'ANOMALOUS_TOKEN_ACTIVITY_POTENTIAL',
      level: 'LOW',
      count: 1,
      evidence: { refresh_token_reuse_events: 1 },
    });
    expect(query.mock.calls[1][0]).toContain("'***@' || SPLIT_PART");
    expect(JSON.stringify(result)).not.toContain('203.0.113.4');
  });
});
