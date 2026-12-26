import { BadRequestException } from '@nestjs/common';
import { MonitoringAnalyticsQueryDto } from './dto/monitoring-analytics-query.dto';
import { getMonitoringAnalyticsRange } from './monitoring-analytics.util';

describe('getMonitoringAnalyticsRange', () => {
  it('interprets date-only bounds as local Mexico City days with an exclusive end', () => {
    const range = getMonitoringAnalyticsRange(
      Object.assign(new MonitoringAnalyticsQueryDto(), {
        startDate: '2026-12-01',
        endDate: '2026-12-01',
      })
    );

    expect(range.start.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(range.endExclusive.toISOString()).toBe('2026-12-02T06:00:00.000Z');
  });

  it('uses historical Mexico City DST offsets for local calendar boundaries', () => {
    const range = getMonitoringAnalyticsRange(
      Object.assign(new MonitoringAnalyticsQueryDto(), {
        startDate: '2022-10-30',
        endDate: '2022-10-30',
      })
    );

    expect(range.start.toISOString()).toBe('2022-10-30T05:00:00.000Z');
    expect(range.endExclusive.toISOString()).toBe('2022-10-31T06:00:00.000Z');
  });

  it('rejects an empty or overlong interval', () => {
    expect(() =>
      getMonitoringAnalyticsRange(
        Object.assign(new MonitoringAnalyticsQueryDto(), {
          startDate: '2026-12-01T06:00:00.000Z',
          endDate: '2026-12-01T06:00:00.000Z',
        })
      )
    ).toThrow(BadRequestException);

    expect(() =>
      getMonitoringAnalyticsRange(
        Object.assign(new MonitoringAnalyticsQueryDto(), {
          startDate: '2025-01-01',
          endDate: '2026-01-10',
        })
      )
    ).toThrow(BadRequestException);
  });
});
