import type { PersonalProfile } from '@fob/shared/knowledge/contracts';
export { profileDay, profileTimeZone } from './profile-time';


/** Calendar arithmetic uses UTC noon so host time zone and DST cannot shift a day. */
export function calendarDays(today: string, counts: ReadonlyMap<string, number>, months: 6 | 12 = 12) {
  const end = new Date(`${today}T12:00:00Z`);
  const start = new Date(end);
  if (months === 6) {
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - 6);
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    start.setUTCDate(Math.min(end.getUTCDate(), lastDay) + 1);
  } else start.setUTCDate(start.getUTCDate() - 364);
  const firstDate = start.toISOString().slice(0,10);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const days: { date: string; count: number; future: boolean; outside: boolean }[] = [];
  const cursor = new Date(start);
  do {
    const date = cursor.toISOString().slice(0, 10);
    const outside = date < firstDate;
    days.push({ date, count: outside || date > today ? 0 : counts.get(date) ?? 0, future: date > today, outside });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  } while (cursor <= end || days.length % 7 !== 0);
  return days;
}

export function activityStreak(calendar: readonly Pick<PersonalProfile['calendar'][number], 'date' | 'count'>[], today: string) {
  const days = new Set(calendar.filter(day => day.count > 0).map(day => day.date));
  const cursor = new Date(`${today}T12:00:00Z`);
  if (!days.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (days.has(cursor.toISOString().slice(0, 10))) { streak++; cursor.setUTCDate(cursor.getUTCDate() - 1); }
  return streak;
}
