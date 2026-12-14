/** Transit-block generator: one "Travel to campus" and one "Return home" per day with classes. */
import type { AttendanceEvent, Leg, Place, Settings, TravelSegment, TravelSource } from '../types';
import { addMinutes, minutesBetween } from './dates';

export interface TripRequest {
  id: string;
  date: string;
  direction: 'out' | 'return';
  from: Place;
  to: Place;
  /** Outbound: latest arrival. Return: earliest departure. */
  anchor: string;
  signature: string;
}

export interface Route { legs: Leg[]; start: string; end: string; source: TravelSource; note?: string }
export type Router = (req: TripRequest, settings: Settings) => Promise<Route>;

const findCampus = (s: Settings, label: string) =>
  s.campuses.find((c) => c.label.toLowerCase() === label.toLowerCase()) ?? (s.campuses.length === 1 ? s.campuses[0] : null);

/** Work out which trips each day needs. Pure: no network. */
export function tripRequests(events: AttendanceEvent[], settings: Settings): TripRequest[] {
  if (!settings.home) return [];
  const byDate = new Map<string, AttendanceEvent[]>();
  for (const e of events) {
    if (e.cancelled) continue;
    byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  }
  const out: TripRequest[] = [];
  const modes = Object.entries(settings.modes).filter(([, on]) => on).map(([k]) => k).join(',');
  for (const [date, list] of [...byDate].sort()) {
    const first = list.reduce((a, b) => (b.start < a.start ? b : a));
    const last = list.reduce((a, b) => (b.end > a.end ? b : a));
    for (const [direction, event] of [['out', first], ['return', last]] as const) {
      const campus = findCampus(settings, event.campus);
      if (!campus) continue;
      const from = direction === 'out' ? settings.home : campus;
      const to = direction === 'out' ? campus : settings.home;
      const anchor = direction === 'out'
        ? addMinutes(event.start, -settings.bufferMinutes)
        : addMinutes(event.end, settings.bufferMinutes);
      out.push({
        id: `travel:${direction}:${date}`, date, direction, from, to, anchor,
        signature: [from.lat, from.lon, to.lat, to.lon, anchor, settings.bufferMinutes, modes].join('|'),
      });
    }
  }
  return out;
}

/** A clearly labelled guess for when no journey service is available. */
export function estimate(req: TripRequest, minutes: number): Route {
  const start = req.direction === 'out' ? addMinutes(req.anchor, -minutes) : req.anchor;
  const end = addMinutes(start, minutes);
  return {
    start, end, source: 'estimate',
    note: 'A rough guess, not a timetable. Tap refresh when you have a signal.',
    legs: [{ mode: 'other', from: req.from.label, to: req.to.label, start, end }],
  };
}

export const toSegment = (req: TripRequest, route: Route, settings: Settings): TravelSegment => ({
  id: req.id, date: req.date, direction: req.direction,
  from: req.from.label, to: req.to.label,
  bufferMinutes: settings.bufferMinutes, signature: req.signature, ...route,
});

/**
 * Bring stored trips into line with the timetable.
 * Unchanged trips (including hand-edited ones) are kept; changed ones are recalculated;
 * trips for days that no longer have classes are removed. Only `dates` are touched.
 */
export async function reconcileTravel(
  stored: Record<string, TravelSegment>,
  requests: TripRequest[],
  dates: string[],
  settings: Settings,
  router: Router,
  force = false,
): Promise<{ travel: Record<string, TravelSegment>; changed: string[] }> {
  const travel = { ...stored };
  const changed: string[] = [];
  const wanted = new Map(requests.filter((r) => dates.includes(r.date)).map((r) => [r.id, r]));
  for (const seg of Object.values(stored)) {
    if (dates.includes(seg.date) && !wanted.has(seg.id)) { delete travel[seg.id]; changed.push(seg.id); }
  }
  for (const req of wanted.values()) {
    const old = travel[req.id];
    const same = old?.signature === req.signature;
    if (same && !force && old.source !== 'estimate') continue;
    if (same && old.source === 'manual') continue;
    let route: Route;
    try { route = await router(req, settings); }
    catch (err) {
      if (same) continue;
      route = estimate(req, settings.walkEstimateMinutes);
      route.note = `${(err as Error).message}. ${route.note}`;
    }
    travel[req.id] = toSegment(req, route, settings);
    changed.push(req.id);
  }
  return { travel, changed };
}

export const tripMinutes = (t: TravelSegment) => minutesBetween(t.start, t.end);
