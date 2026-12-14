/**
 * Free journey planners (no keys, no billing):
 *  - TfL Unified API for trips inside London (includes the Underground).
 *  - Transitous (community-run) for the rest of Great Britain and beyond.
 */
import type { Leg, Place, Settings, TransitMode } from '../types';
import type { Route, Router, TripRequest } from '../logic/travel';
import { parse, toMoment } from '../logic/dates';

const inLondon = (p: Place) => p.lat > 51.28 && p.lat < 51.7 && p.lon > -0.52 && p.lon < 0.34;

async function getJson(url: string): Promise<any> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20000);
  try {
    const r = await fetch(url, { signal: stop.signal });
    if (!r.ok) throw new Error(`Journey service answered ${r.status}`);
    return await r.json();
  } catch (e) {
    throw (e as Error).message.startsWith('Journey') ? e : new Error('Could not reach the journey service');
  } finally { clearTimeout(timer); }
}

const MODE: Record<string, TransitMode> = {
  WALK: 'walk', walking: 'walk',
  BUS: 'bus', COACH: 'bus', bus: 'bus', coach: 'bus',
  SUBWAY: 'metro', METRO: 'metro', tube: 'metro', dlr: 'metro',
  TRAM: 'tram', tram: 'tram',
  RAIL: 'rail', HIGHSPEED_RAIL: 'rail', LONG_DISTANCE: 'rail', REGIONAL_RAIL: 'rail', REGIONAL_FAST_RAIL: 'rail',
  SUBURBAN: 'rail', NIGHT_RAIL: 'rail', 'national-rail': 'rail', overground: 'rail', 'elizabeth-line': 'rail',
};
const isoLocal = (s: string) => toMoment(new Date(s));
const named = (name: string, fallback: string) => (name === 'START' || name === 'END' || !name ? fallback : name);

/** Pick the trip that leaves latest (going) or arrives earliest (coming home). */
function best(routes: Route[], req: TripRequest): Route {
  const ok = routes.filter((r) => (req.direction === 'out' ? r.end <= req.anchor : r.start >= req.anchor));
  if (!ok.length) throw new Error('No suitable public transport journey was found');
  return ok.sort((a, b) =>
    req.direction === 'out' ? b.start.localeCompare(a.start) : a.end.localeCompare(b.end))[0];
}

export function fromTransitous(data: any, req: TripRequest): Route {
  const routes: Route[] = [...(data.itineraries ?? []), ...(data.direct ?? [])].map((it: any) => ({
    source: 'transitous' as const,
    start: isoLocal(it.startTime),
    end: isoLocal(it.endTime),
    legs: it.legs.map((l: any): Leg => ({
      mode: MODE[l.mode] ?? 'other',
      from: named(l.from.name, req.from.label),
      to: named(l.to.name, req.to.label),
      start: isoLocal(l.startTime),
      end: isoLocal(l.endTime),
      line: l.displayName || l.routeShortName || undefined,
    })),
  }));
  return best(routes, req);
}

export function fromTfl(data: any, req: TripRequest): Route {
  // TfL returns London clock time without a time zone, so read it as local time.
  const local = (s: string) => s.slice(0, 16);
  const routes: Route[] = (data.journeys ?? []).map((j: any) => ({
    source: 'tfl' as const,
    start: local(j.startDateTime),
    end: local(j.arrivalDateTime),
    legs: j.legs.map((l: any): Leg => ({
      mode: MODE[l.mode.id] ?? 'other',
      from: l.departurePoint?.commonName ?? req.from.label,
      to: l.arrivalPoint?.commonName ?? req.to.label,
      start: local(l.departureTime),
      end: local(l.arrivalTime),
      line: l.routeOptions?.[0]?.name || undefined,
    })),
  }));
  return best(routes, req);
}

async function transitous(req: TripRequest, s: Settings): Promise<Route> {
  const modes = [s.modes.bus && 'BUS,COACH', s.modes.rail && 'RAIL', s.modes.metro && 'SUBWAY,TRAM']
    .filter(Boolean).join(',');
  const q = new URLSearchParams({
    fromPlace: `${req.from.lat},${req.from.lon}`,
    toPlace: `${req.to.lat},${req.to.lon}`,
    time: parse(req.anchor).toISOString(),
    arriveBy: String(req.direction === 'out'),
    numItineraries: '4',
  });
  if (modes) q.set('transitModes', modes);
  return fromTransitous(await getJson(`https://api.transitous.org/api/v6/plan?${q}`), req);
}

async function tfl(req: TripRequest, s: Settings): Promise<Route> {
  const modes = [
    s.modes.bus && 'bus',
    s.modes.rail && 'national-rail,overground,elizabeth-line',
    s.modes.metro && 'tube,dlr,tram',
    'walking',
  ].filter(Boolean).join(',');
  const q = new URLSearchParams({
    date: req.anchor.slice(0, 10).replace(/-/g, ''),
    time: req.anchor.slice(11).replace(':', ''),
    timeIs: req.direction === 'out' ? 'Arriving' : 'Departing',
    mode: modes,
  });
  const path = `${req.from.lat},${req.from.lon}/to/${req.to.lat},${req.to.lon}`;
  return fromTfl(await getJson(`https://api.tfl.gov.uk/Journey/JourneyResults/${path}?${q}`), req);
}

export const route: Router = async (req, settings) => {
  if (inLondon(req.from) && inLondon(req.to)) {
    try { return await tfl(req, settings); } catch { /* fall back to Transitous */ }
  }
  return transitous(req, settings);
};

/** Find a home or campus: UK postcodes via postcodes.io, anything else via Transitous. */
export async function findPlaces(text: string): Promise<Place[]> {
  const t = text.trim();
  if (/^[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}$/i.test(t)) {
    const data = await getJson(`https://api.postcodes.io/postcodes/${encodeURIComponent(t)}`);
    return [{ label: data.result.postcode, lat: data.result.latitude, lon: data.result.longitude }];
  }
  const data = await getJson(`https://api.transitous.org/api/v1/geocode?${new URLSearchParams({ text: t, language: 'en' })}`);
  return data.slice(0, 6).map((m: any) => ({
    label: [m.name, m.areas?.find((a: any) => a.default)?.name].filter(Boolean).join(', '),
    lat: m.lat, lon: m.lon,
  }));
}
