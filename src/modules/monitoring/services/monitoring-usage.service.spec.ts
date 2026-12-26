import { DataSource } from 'typeorm';
import { MonitoringAnalyticsQueryDto } from '../dto/monitoring-analytics-query.dto';
import { MonitoringUsageService } from './monitoring-usage.service';

describe('MonitoringUsageService', () => {
  it('aggregates IPs to masked networks and returns the session denominator', async () => {
    const query = jest.fn<Promise<unknown>, [string, unknown[]?]>().mockResolvedValue([
      {
        total_sessions_period: '5',
        total_users: '1',
        items: [
          {
            user_id: 'user-1',
            display_name: 'User One',
            session_count: '5',
            ips: [
              { ip: '203.0.113.4', session_count: '3' },
              { ip: '203.0.113.5', session_count: '2' },
            ],
          },
        ],
      },
    ]);
    const service = new MonitoringUsageService({ query } as unknown as DataSource);

    const response = await service.getTopUsers(new MonitoringAnalyticsQueryDto());

    expect(response.total_sessions_period).toBe(5);
    expect(response.items[0].ips).toEqual([{ ip: '203.0.113.0/24', session_count: 5 }]);
    expect(JSON.stringify(response)).not.toContain('203.0.113.4');
  });

  it('keeps an empty local-hour interval as a zero-valued point', async () => {
    const query = jest.fn<Promise<unknown>, [string, unknown[]?]>().mockResolvedValue([
      {
        period_start: new Date('2026-12-01T06:00:00.000Z'),
        period_end: new Date('2026-12-01T07:00:00.000Z'),
        session_count: '0',
      },
    ]);
    const service = new MonitoringUsageService({ query } as unknown as DataSource);
    const range = Object.assign(new MonitoringAnalyticsQueryDto(), {
      startDate: '2026-12-01T06:00:00.000Z',
      endDate: '2026-12-02T06:00:00.000Z',
    });

    const response = await service.getSessionSeries(range);

    expect(response.granularity).toBe('hour');
    expect(response.items[0]).toMatchObject({
      period_start: '2026-12-01T06:00:00.000Z',
      period_end: '2026-12-01T07:00:00.000Z',
      session_count: 0,
    });
    expect(query.mock.calls[0][0]).toContain("'America/Mexico_City'");
    expect(query.mock.calls[0][1]?.[2]).toBe('hour');
  });

  it('keeps a full local day hourly across the historical autumn clock change', async () => {
    const query = jest.fn<Promise<unknown>, [string, unknown[]?]>().mockResolvedValue([]);
    const service = new MonitoringUsageService({ query } as unknown as DataSource);

    const response = await service.getSessionSeries(
      Object.assign(new MonitoringAnalyticsQueryDto(), {
        startDate: '2022-10-30',
        endDate: '2022-10-30',
      })
    );

    expect(response.granularity).toBe('hour');
    expect(query.mock.calls[0][1]?.[2]).toBe('hour');
  });
});
