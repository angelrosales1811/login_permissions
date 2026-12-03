const MEXICO_CITY_TIME_ZONE = 'America/Mexico_City';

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
