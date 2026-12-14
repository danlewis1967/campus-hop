/** Holds the unlocked data, saves it encrypted, and keeps travel and calendars up to date. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppState, OAuthToken } from './types';
import { seal, type Vault } from './crypto/vault';
import { saveSealed } from './db/store';
import { reconcileTravel, tripRequests } from './logic/travel';
import { eventsBetween } from './logic/schedule';
import { addDays, range, today } from './logic/dates';
import { hasSample, withoutSample } from './logic/state';
import { route } from './providers/routing';
import { syncCalendar, type Provider } from './sync/sync';
import { googleClient, connectGoogle } from './sync/google';

export function useAppState(vault: Vault, initial: AppState) {
  const [state, setState] = useState(initial);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef(initial);
  const queue = useRef(Promise.resolve());
  const jobs = useRef(Promise.resolve());

  /** Every change goes through here: update the screen, then encrypt and save in order. */
  const update = useCallback((fn: (s: AppState) => AppState) => {
    const next = fn(latest.current);
    latest.current = next;
    setState(next);
    queue.current = queue.current
      .then(async () => { await saveSealed(await seal(vault, latest.current)); })
      .catch(() => setStatus('Could not save on this device. Is storage full or private browsing on?'));
  }, [vault]);

  /** Run slow jobs one at a time so two syncs never overlap. */
  const job = useCallback((fn: () => Promise<void>) => {
    jobs.current = jobs.current.then(async () => {
      setBusy(true);
      try { await fn(); } catch (e) { setStatus((e as Error).message); }
      setBusy(false);
    });
    return jobs.current;
  }, []);

  /** Recalculate affected trips for the given dates (only days in the next fortnight are looked up). */
  const recalc = useCallback(async (dates?: string[], force = false) => {
    const s = latest.current;
    const horizon = addDays(today(), 13);
    const wanted = (dates ?? range(today(), horizon)).filter((d) => d >= today() && d <= horizon);
    const real = withoutSample(s);
    // Also runs when the last course has been deleted, so its journeys are cleared away.
    if (!wanted.length || !s.settings.home || (!real.courses.length && !Object.keys(real.travel).length)) return;
    const sorted = [...wanted].sort();
    const requests = tripRequests(eventsBetween(real, sorted[0], sorted[sorted.length - 1]), s.settings);
    setStatus('Working out journeys…');
    const { travel, changed } = await reconcileTravel(real.travel, requests, wanted, s.settings, route, force);
    update((now) => {
      const samples = Object.fromEntries(Object.entries(now.travel).filter(([k]) => k.startsWith('sample:')));
      return { ...now, travel: { ...travel, ...samples } };
    });
    setStatus(changed.length ? `${changed.length} journey${changed.length > 1 ? 's' : ''} updated.` : 'Journeys are up to date.');
  }, [update]);

  const push = useCallback(async (provider: Provider) => {
    // A second pass sends the new journeys if a class was changed in the calendar itself.
    for (let pass = 0; pass < 2; pass++) {
      const s = latest.current;
      const token: OAuthToken | undefined = s.tokens[provider];
      if (!token) return;
      if (token.expiresAt < Date.now()) {
        setStatus('Calendar sign-in has expired. Press Sync now in Settings to send your changes.');
        return;
      }
      const client = googleClient(token);
      const before = latest.current;
      const result = await syncCalendar(before, provider, client);
      // Keep anything the user changed while the sync was running.
      update((now) => ({
        ...result.state,
        courses: now.courses, settings: now.settings, tokens: now.tokens,
        overrides: now === before ? result.state.overrides : { ...result.state.overrides, ...now.overrides },
        travel: now === before ? result.state.travel : { ...result.state.travel, ...now.travel },
      }));
      const pulled = result.state.overrides !== before.overrides;
      if (pulled) await recalc();
      setStatus(result.message);
      if (!pulled) return;
    }
  }, [update, recalc]);

  const autoSync = useCallback(async () => {
    if (hasSample(latest.current)) return;
    for (const p of ['google'] as Provider[]) if (latest.current.tokens[p]) await push(p);
  }, [push]);

  const refreshTravel = useCallback((dates?: string[], force = false) => job(async () => {
    await recalc(dates, force);
    await autoSync();
  }), [job, recalc, autoSync]);

  const connect = useCallback(async (provider: Provider) => {
    try {
      const s = latest.current.settings;
      const token = await connectGoogle(s.googleClientId);
      update((x) => ({ ...x, tokens: { ...x.tokens, [provider]: token } }));
      await job(() => push(provider));
    } catch (e) { setStatus((e as Error).message); }
  }, [update, job, push]);

  const syncNow = useCallback((provider: Provider) => {
    const t = latest.current.tokens[provider];
    // Google needs a fresh sign-in (a tap) once its hour-long token runs out.
    if (!t || t.expiresAt < Date.now()) return connect(provider);
    return job(() => push(provider));
  }, [connect, job, push]);

  useEffect(() => { refreshTravel(); }, [refreshTravel]);
  useEffect(() => {
    const online = () => { refreshTravel(); };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [refreshTravel]);

  return { state, update, status, setStatus, busy, refreshTravel, connect, syncNow };
}

export type App = ReturnType<typeof useAppState>;
