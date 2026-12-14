import { describe, expect, it } from 'vitest';
import { createVault, open, seal } from '../src/crypto/vault';
import { expand } from '../src/logic/schedule';
import { reconcileTravel, tripRequests, type Router } from '../src/logic/travel';
import { fold, toIcs } from '../src/logic/ics';
import { mergeRows, parseCsv, parseJson, parseSyllabus } from '../src/logic/import';
import { addSample, emptyState, eraseSample } from '../src/logic/state';
import { calendarEntries } from '../src/logic/entries';
import { applyRemote, planSync } from '../src/sync/plan';
import { syncCalendar, type CalendarClient } from '../src/sync/sync';
import { fromTfl, fromTransitous } from '../src/providers/routing';
import { addDays, today, toMoment } from '../src/logic/dates';

const course = {
  id: 'c', code: 'AB101', name: 'Test', instructor: '', colour: 0, from: '2027-01-04', to: '2027-03-26',
  meetings: [
    { id: 'm1', day: 0 as const, start: '09:00', end: '10:00', room: 'R1', campus: 'Main', kind: 'Lecture' },
    { id: 'm2', day: 0 as const, start: '15:00', end: '17:00', room: 'R2', campus: 'Main', kind: 'Lab' },
  ],
};
const settings = { ...emptyState().settings, home: { label: 'H', lat: 1, lon: 1 }, campuses: [{ label: 'Main', lat: 2, lon: 2 }] };
const router: Router = async (r) => {
  const start = r.direction === 'out' ? `${r.date}T08:00` : r.anchor;
  const end = r.direction === 'out' ? r.anchor : `${r.date}T18:30`;
  return { start, end, source: 'transitous', legs: [] };
};

describe('encryption', () => {
  it('round-trips and rejects a wrong passphrase or tampering', async () => {
    const v = await createVault('correct horse', 1000);
    const a = await seal(v, { secret: '1 Home Street' });
    const b = await seal(v, { secret: '1 Home Street' });
    expect(a.iv).not.toBe(b.iv);
    expect(JSON.stringify(a)).not.toContain('Home Street');
    expect((await open<{ secret: string }>('correct horse', a)).value.secret).toBe('1 Home Street');
    await expect(open('wrong', a)).rejects.toThrow('Wrong passphrase');
    await expect(open('correct horse', { ...a, data: 'A' + a.data.slice(1) === a.data ? 'B' + a.data.slice(1) : 'A' + a.data.slice(1) })).rejects.toThrow();
  });
});

describe('travel blocks', () => {
  const events = expand([course], {}, '2027-01-04', '2027-01-04');
  it('anchors to the first start and last end, with buffer', () => {
    const [out, back] = tripRequests(events, settings);
    expect(out.anchor).toBe('2027-01-04T08:45');
    expect(back.anchor).toBe('2027-01-04T17:15');
  });
  it('recalculates only what a class change affects, and drops trips for cancelled days', async () => {
    let calls = 0;
    const counted: Router = (r, s) => { calls++; return router(r, s); };
    const days = ['2027-01-04'];
    const first = await reconcileTravel({}, tripRequests(events, settings), days, settings, counted);
    expect(calls).toBe(2);
    const late = expand([course], { 'm2@2027-01-04': { end: '18:00' } }, days[0], days[0]);
    const second = await reconcileTravel(first.travel, tripRequests(late, settings), days, settings, counted);
    expect(second.changed).toEqual(['travel:return:2027-01-04']);
    expect(calls).toBe(3);
    const none = expand([course], { 'm1@2027-01-04': { cancelled: true }, 'm2@2027-01-04': { cancelled: true } }, days[0], days[0]);
    const third = await reconcileTravel(second.travel, tripRequests(none, settings), days, settings, counted);
    expect(Object.keys(third.travel)).toHaveLength(0);
  });
  it('falls back to a labelled guess, and keeps hand-edited times', async () => {
    const days = ['2027-01-04'];
    const r = await reconcileTravel({}, tripRequests(events, settings), days, settings, async () => { throw new Error('Offline'); });
    const out = r.travel['travel:out:2027-01-04'];
    expect([out.source, out.start, out.end]).toEqual(['estimate', '2027-01-04T08:00', '2027-01-04T08:45']);
    out.source = 'manual';
    const again = await reconcileTravel(r.travel, tripRequests(events, settings), days, settings, router, true);
    expect(again.travel[out.id].source).toBe('manual');
  });
});

describe('journey services', () => {
  const req = tripRequests(expand([course], {}, '2027-01-04', '2027-01-04'), settings)[0];
  it('reads a Transitous reply and picks the latest one that arrives in time', () => {
    const it = (start: string, end: string) => ({ startTime: start, endTime: end, legs: [
      { mode: 'BUS', displayName: '7', from: { name: 'START' }, to: { name: 'Stop' }, startTime: start, endTime: end }] });
    const r = fromTransitous({ itineraries: [it('2027-01-04T07:00:00Z', '2027-01-04T07:40:00Z'), it('2027-01-04T07:30:00Z', '2027-01-04T08:30:00Z'), it('2027-01-04T08:30:00Z', '2027-01-04T09:30:00Z')] }, req);
    expect(r.start).toBe('2027-01-04T07:30');
    expect(r.legs[0]).toMatchObject({ mode: 'bus', from: 'H', line: '7' });
  });
  it('reads a TfL reply', () => {
    const t = '2027-01-04T08:00:00';
    const r = fromTfl({ journeys: [{ startDateTime: t, arrivalDateTime: '2027-01-04T08:40:00', legs: [
      { mode: { id: 'tube' }, departureTime: t, arrivalTime: '2027-01-04T08:40:00', departurePoint: { commonName: 'A' }, arrivalPoint: { commonName: 'B' }, routeOptions: [{ name: 'Victoria' }] }] }] }, req);
    expect(r.legs[0]).toMatchObject({ mode: 'metro', line: 'Victoria', start: '2027-01-04T08:00' });
  });
});

describe('import', () => {
  it('reads CSV with quotes, and JSON', () => {
    expect(parseCsv('code,name,day,start,end\nA1,"Art, and design",Tue,9:00,10:30\n')[0]).toMatchObject({ name: 'Art, and design', day: 1, start: '09:00' });
    expect(parseJson('[{"code":"A1","day":"friday","start":"2pm","end":"3pm"}]')[0]).toMatchObject({ day: 4, start: '14:00' });
    expect(() => parseCsv('code,day,start,end\nA,Funday,1,2')).toThrow('Line 2');
  });
  it('reads syllabus text', () => {
    const { rows } = parseSyllabus('CS101 Intro to Computing\nLecture: Monday 9am-11am Room B12 Dr Patel\nLab Thu 2-4 Room L1\nMA202 Algebra Fri 1-3pm North Campus');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ code: 'CS101', name: 'Intro to Computing', start: '09:00', end: '11:00', room: 'B12', instructor: 'Dr Patel', kind: 'Lecture' });
    expect(rows[1]).toMatchObject({ start: '14:00', end: '16:00' });
    expect(rows[2]).toMatchObject({ code: 'MA202', start: '13:00', end: '15:00', campus: 'North Campus' });
    expect(mergeRows([], rows, { from: '2027-01-04', to: '2027-02-01' })).toHaveLength(2);
  });
});

describe('calendar file and sample data', () => {
  it('escapes and folds lines', () => {
    const ics = toIcs([{ uid: 'x', title: 'A, B; C', start: '2027-01-04T09:00', end: '2027-01-04T10:00', location: '', description: 'é'.repeat(100) }]);
    expect(ics).toContain('SUMMARY:A\\, B\\; C');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(fold('short')).toBe('short');
  });
  it('erases only sample entries', () => {
    const real = { ...emptyState(), courses: [course] };
    const both = addSample(real);
    expect(Object.keys(both.travel).length).toBeGreaterThan(20);
    expect(eraseSample(both)).toMatchObject({ courses: [course], travel: {} });
  });
});

describe('two-way sync', () => {
  const rec = { externalId: 'e1', start: '2027-01-04T09:00', end: '2027-01-04T10:00', location: 'R1, Main' };
  const entry = { uid: 'm1@2027-01-04', title: 't', description: '', start: rec.start, end: rec.end, location: rec.location };
  it('brings back a change made in the calendar, but a change made here wins', () => {
    const moved = { externalId: 'e1', start: '2027-01-04T11:00', end: '2027-01-04T12:00', location: 'R9, Main', deleted: false };
    expect(planSync([entry], { [entry.uid]: rec }, [moved])[0].type).toBe('pull');
    expect(planSync([{ ...entry, location: 'R5' }], { [entry.uid]: rec }, [moved])[0].type).toBe('update');
    expect(applyRemote(emptyState(), entry.uid, moved).overrides[entry.uid]).toMatchObject({ start: '11:00', room: 'R9' });
    expect(planSync([], { [entry.uid]: rec }, [])[0].type).toBe('delete');
  });
  it('syncs once, then has nothing more to do', async () => {
    const start = today(), made: string[] = [];
    const state = { ...emptyState(), courses: [{ ...course, from: start, to: addDays(start, 13) }] };
    const client: CalendarClient = {
      ensureCalendar: async () => 'cal', list: async () => [],
      create: async (_c, e) => { made.push(e.uid); return `x${made.length}`; },
      update: async () => {}, remove: async () => {},
    };
    const first = await syncCalendar(state, 'google', client);
    expect(made.length).toBe(calendarEntries(state, start, addDays(start, 56)).length);
    const second = await syncCalendar(first.state, 'google', client);
    expect(second.message).toBe('Synced: 0 sent, 0 brought back.');
    expect(toMoment(new Date(2027, 0, 4, 9, 0))).toBe('2027-01-04T09:00');
  });
});
