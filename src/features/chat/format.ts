/** Times as messengers show them. Hermes has no relative time formatting. */
import { appLocale } from '@/i18n/format';
import type { i18n } from '@/i18n/instance';

type Translate = typeof i18n.t;

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);

/** Whole days between two moments, by the calendar. */
const daysAgo = (at: number, now: number) =>
  Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);

const format = (at: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(appLocale(), options).format(at);

export const clockTime = (at: number) => (at ? format(at, { hour: '2-digit', minute: '2-digit' }) : '');

const dayMonth = (at: number, now: number, month: 'short' | 'long') =>
  format(at, {
    day: 'numeric',
    month,
    ...(new Date(at).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }),
  });

/** For the list: a time today, a weekday this week, otherwise the date. */
export function listTime(at: number, t: Translate, now = Date.now()): string {
  if (!at) return '';
  const days = daysAgo(at, now);
  if (days <= 0) return clockTime(at);
  if (days === 1) return t('app.chat.yesterday');
  if (days < 7) return format(at, { weekday: 'short' });
  return dayMonth(at, now, 'short');
}

/** Between the messages of different days. */
export function dayLabel(at: number, t: Translate, now = Date.now()): string {
  const days = daysAgo(at, now);
  if (days === 0) return t('app.chat.today');
  if (days === 1) return t('app.chat.yesterday');
  const date = dayMonth(at, now, 'long');
  return days > 1 && days < 7 ? `${format(at, { weekday: 'long' })} ${date}` : date;
}

export const fullTime = (at: number) =>
  at ? `${dayMonth(at, Date.now(), 'long')} ${clockTime(at)}` : '';
