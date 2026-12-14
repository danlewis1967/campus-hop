import type { AppState, Course, Leg, Settings, TravelSegment } from '../types';
import { addDays, addMinutes, mondayOf, today } from './dates';
import { eventsBetween } from './schedule';
import { tripRequests } from './travel';

export const defaultSettings = (): Settings => ({
  home: null,
  campuses: [],
  bufferMinutes: 15,
  walkEstimateMinutes: 45,
  modes: { rail: true, metro: true, bus: true },
  term: { name: 'This term', from: mondayOf(today()), to: addDays(mondayOf(today()), 12 * 7 - 1) },
  googleClientId: '',
});

export const emptyState = (): AppState => ({
  version: 1, courses: [], overrides: {}, travel: {}, settings: defaultSettings(), tokens: {}, sync: {},
});

export const hasSample = (s: AppState) => s.courses.some((c) => c.sample);

/* ---------- Sample data: obviously made up, flagged, erasable, never synced or exported ---------- */

const SAMPLE_HOME = { label: 'Example Home (made up)', lat: 0, lon: 0 };
const SAMPLE_CAMPUS = { label: 'Pretend Campus', lat: 0.01, lon: 0.01 };

export function addSample(state: AppState): AppState {
  const from = addDays(mondayOf(today()), -14);
  const to = addDays(from, 10 * 7 - 1);
  const mk = (n: number, code: string, name: string, instructor: string, meetings: [number, string, string, string, string][]): Course => ({
    id: `sample${n}`, code, name, instructor, colour: n, from, to, sample: true,
    meetings: meetings.map(([day, start, end, room, kind], i) => ({
      id: `sample${n}m${i}`, day: day as Course['meetings'][0]['day'], start, end, room, kind, campus: SAMPLE_CAMPUS.label,
    })),
  });
  const courses = [
    mk(0, 'MADE101', 'Introduction to Imaginary Computing', 'Dr Sample', [[0, '10:00', '12:00', 'A1', 'Lecture'], [2, '14:00', '16:00', 'Lab 3', 'Lab']]),
    mk(1, 'DEMO202', 'History of Pretend Places', 'Prof Placeholder', [[1, '09:00', '10:30', 'H12', 'Lecture'], [3, '11:00', '12:00', 'H2', 'Seminar']]),
    mk(2, 'TRY303', 'Practical Make-Believe', 'Ms Example', [[0, '13:00', '14:00', 'C4', 'Tutorial'], [4, '10:00', '13:00', 'Studio B', 'Workshop']]),
  ];
  const next: AppState = { ...state, courses: [...state.courses, ...courses] };
  // Sample trips are built here so nothing is ever sent to a website.
  const settings = { ...state.settings, home: SAMPLE_HOME, campuses: [SAMPLE_CAMPUS] };
  const travel: Record<string, TravelSegment> = {};
  for (const req of tripRequests(eventsBetween({ ...next, courses }, from, to), settings)) {
    const start = req.direction === 'out' ? addMinutes(req.anchor, -42) : req.anchor;
    const stops = req.direction === 'out'
      ? ['Home', 'Example Road bus stop', 'Sampleton Station', 'Pretend Parkway', 'Campus']
      : ['Campus', 'Pretend Parkway', 'Sampleton Station', 'Example Road bus stop', 'Home'];
    const plan: [Leg['mode'], number, string?][] = req.direction === 'out'
      ? [['walk', 6], ['bus', 12, '00'], ['rail', 18, 'Example Line'], ['walk', 6]]
      : [['walk', 6], ['rail', 18, 'Example Line'], ['bus', 12, '00'], ['walk', 6]];
    let t = start;
    const legs = plan.map(([mode, mins, line], i) => {
      const leg: Leg = { mode, line, from: stops[i], to: stops[i + 1], start: t, end: addMinutes(t, mins) };
      t = leg.end;
      return leg;
    });
    travel[`sample:${req.id}`] = {
      id: `sample:${req.id}`, date: req.date, direction: req.direction, start, end: t, legs,
      from: req.from.label, to: req.to.label, bufferMinutes: settings.bufferMinutes,
      source: 'sample', signature: 'sample',
    };
  }
  return { ...next, travel: { ...state.travel, ...travel } };
}

export function eraseSample(state: AppState): AppState {
  return {
    ...state,
    courses: state.courses.filter((c) => !c.sample),
    travel: Object.fromEntries(Object.entries(state.travel).filter(([k]) => !k.startsWith('sample:'))),
    overrides: Object.fromEntries(Object.entries(state.overrides).filter(([k]) => !k.startsWith('sample'))),
  };
}

/** What may leave the app: calendar files, sync and backups. */
export const withoutSample = eraseSample;
