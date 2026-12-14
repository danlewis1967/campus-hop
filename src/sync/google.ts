/** Google Calendar. Scope is limited to calendars this app creates, so it cannot read your others. */
import type { OAuthToken } from '../types';
import type { CalEntry } from '../logic/entries';
import type { RemoteEvent } from './plan';
import type { CalendarClient } from './sync';
import { parse, toMoment } from '../logic/dates';

const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const API = 'https://www.googleapis.com/calendar/v3';
declare global { interface Window { google?: any } }

function loadScript(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => ok();
    s.onerror = () => no(new Error('Could not load Google sign-in'));
    document.head.append(s);
  });
}

export async function connectGoogle(clientId: string): Promise<OAuthToken> {
  await loadScript();
  return new Promise((ok, no) => {
    window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r: any) => r.error
        ? no(new Error(r.error_description ?? r.error))
        : ok({ accessToken: r.access_token, expiresAt: Date.now() + (r.expires_in - 60) * 1000 }),
      error_callback: (e: any) => no(new Error(e.message ?? 'Sign-in was closed')),
    }).requestAccessToken();
  });
}

/** Google accepts our own event ids, so a retry can never create a duplicate. */
async function eventId(uid: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uid));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

export function googleClient(token: OAuthToken): CalendarClient {
  const call = async (path: string, method = 'GET', body?: unknown, allow: number[] = []) => {
    const r = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${token.accessToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (allow.includes(r.status)) return { status: r.status };
    if (!r.ok) throw new Error(`Google Calendar answered ${r.status}`);
    return r.status === 204 ? {} : r.json();
  };
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const body = (e: CalEntry, id: string) => ({
    id, status: 'confirmed', summary: e.title, location: e.location, description: e.description,
    start: { dateTime: `${e.start}:00`, timeZone },
    end: { dateTime: `${e.end}:00`, timeZone },
  });
  const cal = (id: string) => `/calendars/${encodeURIComponent(id)}`;

  return {
    async ensureCalendar(existing) {
      if (existing && !(await call(cal(existing), 'GET', undefined, [404, 410])).status) return existing;
      return (await call('/calendars', 'POST', { summary: 'Campus Hop', timeZone })).id;
    },
    async list(calendarId, from, to) {
      const out: RemoteEvent[] = [];
      let page = '';
      do {
        const q = new URLSearchParams({
          timeMin: parse(from).toISOString(), timeMax: parse(`${to}T23:59`).toISOString(),
          singleEvents: 'true', showDeleted: 'true', maxResults: '2500', ...(page && { pageToken: page }),
        });
        const data = await call(`${cal(calendarId)}/events?${q}`);
        for (const e of data.items ?? []) {
          const deleted = e.status === 'cancelled';
          out.push({
            externalId: e.id, deleted, location: e.location ?? '',
            start: deleted || !e.start?.dateTime ? '' : toMoment(new Date(e.start.dateTime)),
            end: deleted || !e.end?.dateTime ? '' : toMoment(new Date(e.end.dateTime)),
          });
        }
        page = data.nextPageToken ?? '';
      } while (page);
      return out;
    },
    async create(calendarId, entry) {
      const id = await eventId(entry.uid);
      const r = await call(`${cal(calendarId)}/events`, 'POST', body(entry, id), [409]);
      if (r.status === 409) await call(`${cal(calendarId)}/events/${id}`, 'PUT', body(entry, id));
      return id;
    },
    async update(calendarId, id, entry) { await call(`${cal(calendarId)}/events/${id}`, 'PUT', body(entry, id)); },
    async remove(calendarId, id) { await call(`${cal(calendarId)}/events/${id}`, 'DELETE', undefined, [404, 410]); },
  };
}
