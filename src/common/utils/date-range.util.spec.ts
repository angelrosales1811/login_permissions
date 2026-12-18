import { BadRequestException } from '@nestjs/common';
import { getDateRange } from './date-range.util';

describe('getDateRange', () => {
  it('preserves date-only UTC day bounds', () => {
    expect(getDateRange({ startDate: '2026-12-01', endDate: '2026-12-01' })).toEqual({
      start: new Date('2026-12-01T00:00:00.000Z'),
      endExclusive: new Date('2026-12-02T00:00:00.000Z'),
    });
  });

  it('supports mixing date-only and exact UTC instant bounds', () => {
    expect(getDateRange({ startDate: '2026-12-01T06:00:00.123Z', endDate: '2026-12-01' })).toEqual({
      start: new Date('2026-12-01T06:00:00.123Z'),
      endExclusive: new Date('2026-12-02T00:00:00.000Z'),
    });
    expect(getDateRange({ startDate: '2026-12-01', endDate: '2026-12-01T06:00:00Z' })).toEqual({
      start: new Date('2026-12-01T00:00:00.000Z'),
      endExclusive: new Date('2026-12-01T06:00:00Z'),
    });
  });

  it.each([
    { startDate: '2026-12-01T06:00:00Z', endDate: '2026-12-01T06:00:00Z' },
    { startDate: '2026-12-02', endDate: '2026-12-01' },
  ])('rejects empty or reversed bounds', (range) => {
    expect(() => getDateRange(range)).toThrow(BadRequestException);
  });
});
