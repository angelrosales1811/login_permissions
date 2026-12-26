import { BadRequestException } from '@nestjs/common';
import { MonitoringAnalyticsQueryDto } from './dto/monitoring-analytics-query.dto';

const TIME_ZONE = 'America/Mexico_City';
const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
const localDateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function localMidnightToUtc(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day);
  let candidate = target;

  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = localDateTimeFormatter.formatToParts(new Date(candidate));
    const read = (type: Intl.DateTimeFormatPartTypes): number => {
      const part = parts.find((item) => item.type === type);
      if (!part) throw new Error(`No se pudo resolver la zona horaria: ${type}`);
      return Number(part.value);
    };
    const represented = Date.UTC(
      read('year'),
      read('month') - 1,
      read('day'),
      read('hour'),
      read('minute'),
      read('second')
    );
    const adjustment = target - represented;
    candidate += adjustment;
    if (adjustment === 0) break;
  }

  return new Date(candidate);
}

function addLocalCalendarDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function parseBound(value: string, isEnd: boolean): Date {
  if (value.length === 10) {
    return localMidnightToUtc(isEnd ? addLocalCalendarDay(value) : value);
  }
  return new Date(value);
}

export function getMonitoringAnalyticsRange(
  query: MonitoringAnalyticsQueryDto,
  now = new Date()
): { start: Date; endExclusive: Date } {
  const explicitEnd = query.endDate ? parseBound(query.endDate, true) : now;
  const start = query.startDate
    ? parseBound(query.startDate, false)
    : new Date(explicitEnd.getTime() - query.days * 24 * 60 * 60 * 1000);

  if (!Number.isFinite(start.getTime()) || !Number.isFinite(explicitEnd.getTime())) {
    throw new BadRequestException('Fechas de monitoreo inválidas');
  }
  if (start >= explicitEnd) {
    throw new BadRequestException('startDate debe ser anterior al límite superior exclusivo');
  }
  if (explicitEnd.getTime() - start.getTime() > MAX_RANGE_MS) {
    throw new BadRequestException('El período de consulta no puede exceder 366 días');
  }

  return { start, endExclusive: explicitEnd };
}

export function getMonitoringLocalDuration(start: Date, endExclusive: Date): number {
  const asLocalClock = (value: Date): number => {
    const parts = localDateTimeFormatter.formatToParts(value);
    const read = (type: Intl.DateTimeFormatPartTypes): number => {
      const part = parts.find((item) => item.type === type);
      if (!part) throw new Error(`No se pudo resolver la zona horaria: ${type}`);
      return Number(part.value);
    };
    return (
      Date.UTC(
        read('year'),
        read('month') - 1,
        read('day'),
        read('hour'),
        read('minute'),
        read('second')
      ) + value.getUTCMilliseconds()
    );
  };

  return Math.max(0, asLocalClock(endExclusive) - asLocalClock(start));
}
