/** One flat list of classes + trips, shared by the calendar file and live sync. */
import type { AppState } from '../types';
import { eventsBetween } from './schedule';

export interface CalEntry {
  uid: string;
  title: string;
  start: string;
  end: string;
  location: string;
  description: string;
}

export function calendarEntries(state: AppState, from: string, to: string): CalEntry[] {
  const classes = eventsBetween(state, from, to).filter((e) => !e.cancelled).map((e): CalEntry => ({
    uid: e.id,
    title: `${e.code} ${e.kind}`.trim(),
    start: e.start, end: e.end,
    location: [e.room, e.campus].filter(Boolean).join(', '),
    description: [e.title, e.instructor, e.note].filter(Boolean).join('\n'),
  }));
  const trips = Object.values(state.travel).filter((t) => t.date >= from && t.date <= to).map((t): CalEntry => ({
    uid: t.id,
    title: t.direction === 'out' ? 'Travel to campus' : 'Return home',
    start: t.start, end: t.end,
    // Home address is deliberately left out of the calendar.
    location: t.direction === 'out' ? t.to : '',
    description: t.legs.map((l) => `${l.start.slice(11)} ${l.mode}${l.line ? ` ${l.line}` : ''}`).join('\n'),
  }));
  return [...classes, ...trips].sort((a, b) => a.start.localeCompare(b.start));
}
