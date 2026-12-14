/** Turn JSON, CSV or pasted syllabus text into courses. */
import type { Course, Meeting, Weekday } from '../types';

export interface Row {
  code: string; name: string; day: Weekday; start: string; end: string;
  room: string; campus: string; instructor: string; kind: string;
  from?: string; to?: string;
}

export const uid = () => crypto.randomUUID().slice(0, 12);
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const dayIndex = (s: string): Weekday | null => {
  const i = DAYS.indexOf(s.trim().slice(0, 3).toLowerCase());
  return i < 0 ? null : (i as Weekday);
};
export const clock = (s: string): string | null => {
  const m = s.trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null;
};

export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

function toRow(r: Record<string, unknown>, where: string): Row {
  const get = (k: string) => String(r[k] ?? '').trim();
  const day = dayIndex(get('day'));
  const start = clock(get('start')), end = clock(get('end'));
  if (!get('code') && !get('name')) throw new Error(`${where}: needs a code or a name`);
  if (day === null) throw new Error(`${where}: "${get('day')}" is not a day`);
  if (!start || !end || end <= start) throw new Error(`${where}: check the start and end times`);
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(get(k)) ? get(k) : undefined);
  return {
    code: get('code') || get('name'), name: get('name') || get('code'), day, start, end,
    room: get('room'), campus: get('campus'), instructor: get('instructor'), kind: get('kind') || 'Class',
    from: date('from'), to: date('to'),
  };
}

export function parseCsv(text: string): Row[] {
  const [head, ...body] = splitCsv(text.replace(/^﻿/, ''));
  if (!head) throw new Error('The file is empty');
  const keys = head.map((h) => h.trim().toLowerCase());
  if (!keys.includes('day') || !keys.includes('start')) throw new Error('The first line must name the columns, including day, start and end');
  return body.map((cells, i) => toRow(Object.fromEntries(keys.map((k, j) => [k, cells[j] ?? ''])), `Line ${i + 2}`));
}

export function parseJson(text: string): Row[] {
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error('JSON must be a list [ … ] of classes');
  return data.map((r, i) => toRow(r, `Item ${i + 1}`));
}

/** Best-effort reading of lines like: "CS101 Intro to Computing Monday 9am-11am Room B12 Dr Patel". */
export function parseSyllabus(text: string): { rows: Row[]; skipped: string[] } {
  const rows: Row[] = [], skipped: string[] = [];
  const time = String.raw`\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?`;
  const re = new RegExp(String.raw`\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\b[,:]?\s+(${time})\s*(?:-|–|—|to)\s*(${time})`, 'i');
  let code = '', name = '';
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const found = line.match(/\b[A-Z]{2,5}[ -]?\d{3,5}[A-Z]?\b/);
    const m = line.match(re);
    if (found && !/^(room|rm)\b/i.test(found[0])) {
      code = found[0];
      name = (m ? line.slice(0, m.index) : line).replace(code, '').replace(/^[\s:–—|,-]+|[\s:–—|,-]+$/g, '');
    }
    if (!m) { if (!found) skipped.push(line); continue; }
    let start = clock(m[2]), end = clock(m[3]);
    // "1-3pm": the pm belongs to both ends. "2-4" with no am/pm means afternoon.
    if (/pm/i.test(m[3]) && !/[ap]m/i.test(m[2]) && start && Number(start.slice(0, 2)) + 12 < Number(end?.slice(0, 2))) start = clock(`${m[2]}pm`);
    if (!/[ap]m/i.test(m[2] + m[3]) && start && Number(start.slice(0, 2)) < 7) { start = clock(`${m[2]}pm`); end = clock(`${m[3]}pm`); }
    if (!code || !start || !end || end <= start) { skipped.push(line); continue; }
    const rest = line.slice(m.index! + m[0].length);
    rows.push({
      code, name: name || code, day: dayIndex(m[1])!, start, end,
      room: rest.match(/\b(?:room|rm)\.?\s*([\w./-]+)/i)?.[1] ?? '',
      campus: rest.match(/([A-Z][\w']*(?: [A-Z][\w']*)? Campus)/)?.[1] ?? '',
      instructor: rest.match(/\b(?:Dr|Prof|Mr|Mrs|Ms|Mx)\.? [A-Z][\w'-]+/)?.[0] ?? '',
      kind: line.match(/\b(lecture|seminar|lab|tutorial|workshop)\b/i)?.[1]?.replace(/^./, (c) => c.toUpperCase()) ?? 'Class',
    });
  }
  return { rows, skipped };
}

/** Group rows into courses, merging with ones already saved (matched by code). */
export function mergeRows(existing: Course[], rows: Row[], term: { from: string; to: string }): Course[] {
  const courses = existing.map((c) => ({ ...c, meetings: [...c.meetings] }));
  for (const r of rows) {
    let c = courses.find((x) => !x.sample && x.code.toLowerCase() === r.code.toLowerCase());
    if (!c) {
      c = {
        id: uid(), code: r.code, name: r.name, instructor: r.instructor, colour: courses.length % 6,
        from: r.from ?? term.from, to: r.to ?? term.to, meetings: [],
      };
      courses.push(c);
    }
    const m: Meeting = { id: uid(), day: r.day, start: r.start, end: r.end, room: r.room, campus: r.campus, kind: r.kind };
    if (!c.meetings.some((x) => x.day === m.day && x.start === m.start)) c.meetings.push(m);
  }
  return courses;
}
