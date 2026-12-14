/** Pure two-way sync decisions, so they can be tested without a real calendar. */
import type { AppState, SyncRecord } from '../types';
import type { CalEntry } from '../logic/entries';
import { minutesBetween } from '../logic/dates';

export interface RemoteEvent {
  externalId: string;
  start: string;
  end: string;
  location: string;
  deleted: boolean;
}

export type Action =
  | { type: 'create'; entry: CalEntry }
  | { type: 'update'; entry: CalEntry; externalId: string }
  | { type: 'delete'; uid: string; externalId: string }
  | { type: 'pull'; uid: string; remote: RemoteEvent };

const same = (a: { start: string; end: string; location: string }, b: { start: string; end: string; location: string }) =>
  a.start === b.start && a.end === b.end && a.location === b.location;

/**
 * Rules: a change made here wins over a change made in the calendar;
 * a change made only in the calendar is brought back into the app.
 */
export function planSync(entries: CalEntry[], records: Record<string, SyncRecord>, remote: RemoteEvent[]): Action[] {
  const byId = new Map(remote.map((r) => [r.externalId, r]));
  const actions: Action[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    seen.add(entry.uid);
    const rec = records[entry.uid];
    if (!rec) { actions.push({ type: 'create', entry }); continue; }
    const there = byId.get(rec.externalId);
    if (!same(entry, rec)) actions.push({ type: 'update', entry, externalId: rec.externalId });
    else if (there && (there.deleted || !same(there, rec))) actions.push({ type: 'pull', uid: entry.uid, remote: there });
  }
  for (const [uid, rec] of Object.entries(records)) {
    if (!seen.has(uid)) actions.push({ type: 'delete', uid, externalId: rec.externalId });
  }
  return actions;
}

/** Apply a change made in the external calendar to the app's own data. */
export function applyRemote(state: AppState, uid: string, r: RemoteEvent): AppState {
  if (uid.startsWith('travel:')) {
    const t = state.travel[uid];
    if (!t || r.deleted) return state;
    return { ...state, travel: { ...state.travel, [uid]: {
      ...t, start: r.start, end: r.end, source: 'manual',
      legs: [{ mode: 'other', from: t.from, to: t.to, start: r.start, end: r.end }],
      note: `Changed in your calendar (${minutesBetween(r.start, r.end)} min)`,
    } } };
  }
  const o = { ...state.overrides[uid] };
  if (r.deleted) o.cancelled = true;
  else {
    o.date = r.start.slice(0, 10);
    o.start = r.start.slice(11);
    o.end = r.end.slice(11);
    const room = r.location.split(',')[0].trim();
    if (room) o.room = room;
  }
  return { ...state, overrides: { ...state.overrides, [uid]: o } };
}
