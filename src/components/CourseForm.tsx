import { useState, type FormEvent } from 'react';
import type { Course, Meeting, Weekday } from '../types';
import type { App } from '../useAppState';
import { Dialog } from './Dialog';
import { uid } from '../logic/import';
import { DAY_NAMES } from '../logic/dates';

export function CourseForm({ app, id, onClose }: { app: App; id: string | null; onClose: () => void }) {
  const { settings, courses } = app.state;
  const newMeeting = (): Meeting => ({ id: uid(), day: 0, start: '09:00', end: '10:00', room: '', campus: settings.campuses[0]?.label ?? '', kind: 'Lecture' });
  const [c, setC] = useState<Course>(() => courses.find((x) => x.id === id) ?? {
    id: uid(), code: '', name: '', instructor: '', colour: courses.length % 6,
    from: settings.term.from, to: settings.term.to, meetings: [newMeeting()],
  });
  const [error, setError] = useState('');
  const set = (patch: Partial<Course>) => setC((x) => ({ ...x, ...patch }));
  const setM = (i: number, patch: Partial<Meeting>) => set({ meetings: c.meetings.map((m, j) => (j === i ? { ...m, ...patch } : m)) });

  function done() { app.refreshTravel(); onClose(); }
  function save(e: FormEvent) {
    e.preventDefault();
    if (c.to < c.from) return setError('The last date is before the first date.');
    if (c.meetings.some((m) => m.end <= m.start)) return setError('Each class must end after it starts.');
    app.update((s) => ({ ...s, courses: s.courses.some((x) => x.id === c.id) ? s.courses.map((x) => (x.id === c.id ? c : x)) : [...s.courses, c] }));
    done();
  }

  return (
    <Dialog title={id ? `Edit ${c.code}` : 'Add a course'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="pair">
          <label>Module code<input required value={c.code} onChange={(e) => set({ code: e.target.value })} /></label>
          <label>Instructor<input value={c.instructor} onChange={(e) => set({ instructor: e.target.value })} /></label>
        </div>
        <label>Course name<input required value={c.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <div className="pair">
          <label>First date<input type="date" required value={c.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label>Last date<input type="date" required value={c.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
        {c.meetings.map((m, i) => (
          <fieldset key={m.id}>
            <legend>Weekly class {i + 1}</legend>
            <div className="pair">
              <label>Day<select value={m.day} onChange={(e) => setM(i, { day: Number(e.target.value) as Weekday })}>
                {DAY_NAMES.map((d, n) => <option key={d} value={n}>{d}</option>)}
              </select></label>
              <label>Type<input value={m.kind} onChange={(e) => setM(i, { kind: e.target.value })} /></label>
              <label>Starts<input type="time" required value={m.start} onChange={(e) => setM(i, { start: e.target.value })} /></label>
              <label>Ends<input type="time" required value={m.end} onChange={(e) => setM(i, { end: e.target.value })} /></label>
              <label>Room<input value={m.room} onChange={(e) => setM(i, { room: e.target.value })} /></label>
              <label>Campus<input list="campus-names" value={m.campus} onChange={(e) => setM(i, { campus: e.target.value })} /></label>
            </div>
            {c.meetings.length > 1 && <button type="button" onClick={() => set({ meetings: c.meetings.filter((_, j) => j !== i) })}>Remove class {i + 1}</button>}
          </fieldset>
        ))}
        <datalist id="campus-names">{settings.campuses.map((x) => <option key={x.label} value={x.label} />)}</datalist>
        <button type="button" onClick={() => set({ meetings: [...c.meetings, newMeeting()] })}>+ Another weekly class</button>
        <p role="alert" className="error">{error}</p>
        <div className="row">
          <button className="primary">Save course</button>
          {id && <button type="button" className="danger" onClick={() => {
            if (!confirm(`Delete ${c.code} and all its classes?`)) return;
            app.update((s) => ({ ...s, courses: s.courses.filter((x) => x.id !== c.id) }));
            done();
          }}>Delete course</button>}
        </div>
      </form>
    </Dialog>
  );
}
