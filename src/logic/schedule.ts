import type { AppState, AttendanceEvent, Course, Override } from '../types';
import { addDays, weekday } from './dates';

/** Turn weekly meetings into dated classes between two dates, applying the user's changes. */
export function expand(courses: Course[], overrides: Record<string, Override>, from: string, to: string): AttendanceEvent[] {
  const out: AttendanceEvent[] = [];
  for (const c of courses) {
    for (const m of c.meetings) {
      // Look a little wider than asked, so a class moved into the range is still found.
      let d = addDays(from, -60);
      if (c.from > d) d = c.from;
      d = addDays(d, (m.day - weekday(d) + 7) % 7);
      const last = [c.to, addDays(to, 60)].sort()[0];
      for (; d <= last; d = addDays(d, 7)) {
        const id = `${m.id}@${d}`;
        const o = overrides[id] ?? {};
        const date = o.date ?? d;
        if (date < from || date > to) continue;
        out.push({
          id, courseId: c.id, meetingId: m.id, date,
          start: `${date}T${o.start ?? m.start}`,
          end: `${date}T${o.end ?? m.end}`,
          code: c.code, title: c.name, kind: m.kind,
          room: o.room ?? m.room, campus: m.campus,
          instructor: c.instructor, colour: c.colour,
          cancelled: !!o.cancelled, modified: Object.keys(o).length > 0, note: o.note ?? '',
        });
      }
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export const eventsBetween = (s: AppState, from: string, to: string) => expand(s.courses, s.overrides, from, to);

/** Pairs of classes on the same day that overlap. */
export function clashes(events: AttendanceEvent[]): Set<string> {
  const bad = new Set<string>();
  const live = events.filter((e) => !e.cancelled);
  live.forEach((a, i) => live.slice(i + 1).forEach((b) => {
    if (a.start < b.end && b.start < a.end) { bad.add(a.id); bad.add(b.id); }
  }));
  return bad;
}
