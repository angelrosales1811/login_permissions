import { DateRangeQueryDto } from '../../common/dto/date-range-query.dto';
import { getDateRange } from '../../common/utils/date-range.util';

const MEXICO_CITY_TIME_ZONE = 'America/Mexico_City';

export function getMonitoringRange(filters: DateRangeQueryDto, days: number) {
  const explicit = !!(filters.startDate || filters.endDate);
  const range = getDateRange(filters);
  return {
    explicit,
    start: explicit ? (range.start ?? null) : new Date(Date.now() - days * 86400000),
    endExclusive: range.endExclusive ?? null,
  };
}

const monitoringDateFormatter = new Intl.DateTimeFormat('es-MX', {
  timeZone: MEXICO_CITY_TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatMonitoringDate(value: Date | string): string {
  const parts = monitoringDateFormatter.formatToParts(new Date(value));
  const getPart = (type: string): string => {
    const part = parts.find((item) => item.type === type);
    if (!part) {
      throw new Error(`No se pudo obtener el componente de fecha: ${type}`);
    }
    return part.value;
  };

  return [
    `${getPart('day')} de ${getPart('month')} de ${getPart('year')}`,
    `a las ${getPart('hour')}:${getPart('minute')} horas`,
  ].join(' ');
}
