import { formatMonitoringDate } from './monitoring-date.util';

describe('formatMonitoringDate', () => {
  it('formats timestamps using Mexico City time and the Monitoring display format', () => {
    expect(formatMonitoringDate('2026-12-03T20:51:00.000Z')).toBe(
      '3 de diciembre de 2026 a las 14:51 horas'
    );
  });

  it('uses the Mexico City calendar date when conversion crosses midnight', () => {
    expect(formatMonitoringDate('2026-12-03T05:30:00.000Z')).toBe(
      '2 de diciembre de 2026 a las 23:30 horas'
    );
  });
});
