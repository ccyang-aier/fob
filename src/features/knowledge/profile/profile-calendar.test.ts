import { expect, test } from 'bun:test';
import { activityStreak, calendarDays, profileDay } from './profile-calendar';

test('calendar aligns real weeks across month/year boundaries without future clickable days', () => {
  for (const today of ['2026-11-01','2027-01-01','2028-03-01']) {
    const days = calendarDays(today,new Map([[today,4]]));
    expect(days).toHaveLength(53 * 7);
    expect(days.filter(day => !day.outside && !day.future)).toHaveLength(365);
    expect(days.length % 7).toBe(0);
    expect(new Date(`${days[0].date}T12:00:00Z`).getUTCDay()).toBe(0);
    expect(days.filter(day => !day.future).at(-1)?.date).toBe(today);
    expect(days.find(day => day.date === today)?.count).toBe(4);
    expect(new Set(days.map(day => day.date)).size).toBe(days.length);
  }
  expect(profileDay('2026-10-31T16:01:00Z')).toBe('2026-11-01');
  expect(profileDay('2026-10-31T15:59:00Z')).toBe('2026-10-31');
});

test('the full-year calendar preserves real counts and excludes padding and future days', () => {
  const counts = new Map([['2026-01-01',5],['2026-10-31',2],['2026-11-01',3],['2026-11-02',90]]);
  const year = calendarDays('2026-11-01',counts);
  expect(year.reduce((sum,day) => sum+day.count,0)).toBe(10);
  expect(year.find(day => day.date === '2026-11-02')?.count).toBe(0);
  expect(year.at(-7)?.date).toBe('2026-11-01');
});

test('six-month windows clamp month ends and exclude counts beyond the visible range', () => {
  for (const [today, first] of [['2026-11-02','2026-05-03'],['2027-01-01','2026-07-02'],['2027-08-31','2027-03-01'],['2028-08-31','2028-03-01'],['2028-03-01','2027-09-02']]) {
    const days = calendarDays(today,new Map([[first,2],[today,3],['2026-01-01',90],['2030-01-01',90]]),6);
    const visible = days.filter(day => !day.outside && !day.future);
    expect(visible[0].date).toBe(first);
    expect(visible.at(-1)?.date).toBe(today);
    expect(visible.length).toBe(Math.round((Date.parse(today)-Date.parse(first))/86_400_000)+1);
    expect(days.reduce((sum,day) => sum+day.count,0)).toBe(5);
    expect(days.length % 7).toBe(0);
    expect(new Date(`${days[0].date}T12:00:00Z`).getUTCDay()).toBe(0);
    expect(new Set(days.map(day => day.date)).size).toBe(days.length);
  }
});

test('streak accepts an unfinished current day but ends on an actual missing day', () => {
  const calendar = ['2026-10-28','2026-10-30','2026-10-31'].map(date => ({ date,count: 1 }));
  expect(activityStreak(calendar,'2026-11-01')).toBe(2);
  expect(activityStreak(calendar,'2026-11-02')).toBe(0);
  expect(activityStreak([...calendar,{ date: '2026-11-01',count: 3 }],'2026-11-01')).toBe(3);
});
