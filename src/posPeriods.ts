export const posPeriods = {
  day: { label: 'Dag', title: 'Dagtotaal' },
  week: { label: 'Week', title: 'Weektotaal' },
  month: { label: 'Maand', title: 'Maandtotaal' },
  quarter: { label: 'Kwartaal', title: 'Kwartaaltotaal' },
  year: { label: 'Jaar', title: 'Jaartotaal' },
  all: { label: 'Alles', title: 'Totaal over alle tijd' },
} as const;

export type PosPeriod = keyof typeof posPeriods;

export function isPosPeriod(value: string): value is PosPeriod {
  return Object.hasOwn(posPeriods, value);
}

export function posSalesWindow(day: string, period: Exclude<PosPeriod, 'all'>) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2000-01-01') return null;
  const start = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== day) return null;

  if (period === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  if (period === 'month') start.setUTCDate(1);
  if (period === 'quarter') start.setUTCMonth(Math.floor(start.getUTCMonth() / 3) * 3, 1);
  if (period === 'year') start.setUTCMonth(0, 1);

  const end = new Date(start);
  if (period === 'day' || period === 'week') end.setUTCDate(end.getUTCDate() + (period === 'day' ? 1 : 7));
  else end.setUTCMonth(end.getUTCMonth() + (period === 'month' ? 1 : period === 'quarter' ? 3 : 12));

  return { start, end };
}
