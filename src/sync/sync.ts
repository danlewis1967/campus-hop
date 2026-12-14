import type { AppState, SyncRecord } from '../types';
import type { CalEntry } from '../logic/entries';
import { calendarEntries } from '../logic/entries';
import { addDays, today } from '../logic/dates';
import { withoutSample } from '../logic/state';
import { applyRemote, planSync, type RemoteEvent } from './plan';

export interface CalendarClient {
  ensureCalendar(existing?: string): Promise<string>;
  list(calendarId: string, from: string, to: string): Promise<RemoteEvent[]>;
  create(calendarId: string, entry: CalEntry): Promise<string>;
  update(calendarId: string, externalId: string, entry: CalEntry): Promise<void>;
  remove(calendarId: string, externalId: string): Promise<void>;
}

export type Provider = 'google';

/** Sync the last week and the next eight weeks. Returns the new state and a short summary. */
export async function syncCalendar(state: AppState, provider: Provider, client: CalendarClient) {
  const from = addDays(today(), -7), to = addDays(today(), 56);
  const saved = state.sync[provider] ?? { records: {} };
  const calendarId = await client.ensureCalendar(saved.calendarId);
  // A brand-new calendar means the old record of what was sent no longer applies.
  const records: Record<string, SyncRecord> = calendarId === saved.calendarId ? { ...saved.records } : {};

  // Forget entries that have aged out of the window, so they are kept, not deleted.
  for (const [uid, r] of Object.entries(records)) {
    const d = r.start.slice(0, 10);
    if (d < from || d > to) delete records[uid];
  }
  let next = state;
  const actions = planSync(
    calendarEntries(withoutSample(state), from, to), records, await client.list(calendarId, from, to));

  let sent = 0, received = 0;
  let failure: Error | null = null;
  for (const a of actions) {
    try {
      if (a.type === 'create' || a.type === 'update') {
        const e = a.entry;
        let externalId: string;
        if (a.type === 'create') externalId = await client.create(calendarId, e);
        else { await client.update(calendarId, a.externalId, e); externalId = a.externalId; }
        records[e.uid] = { externalId, start: e.start, end: e.end, location: e.location };
        sent++;
      } else if (a.type === 'delete') {
        await client.remove(calendarId, a.externalId);
        delete records[a.uid];
        sent++;
      } else {
        next = applyRemote(next, a.uid, a.remote);
        const rec = records[a.uid];
        if (a.remote.deleted) delete records[a.uid];
        else records[a.uid] = { ...rec, start: a.remote.start, end: a.remote.end, location: a.remote.location };
        received++;
      }
    } catch (e) { failure = e as Error; break; } // keep what succeeded
  }
  next = { ...next, sync: { ...next.sync, [provider]: { calendarId, records } } };
  return {
    state: next,
    message: failure ? `Sync stopped: ${failure.message}. Try again.` : `Synced: ${sent} sent, ${received} brought back.`,
  };
}
