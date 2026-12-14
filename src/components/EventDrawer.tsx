import { useState, type FormEvent } from 'react';
import type { AttendanceEvent, TravelSegment } from '../types';
import type { App } from '../useAppState';
import { Dialog } from './Dialog';
import { LegList } from './Cards';
import { nice } from '../logic/dates';

export function EventDrawer({ app, event, onClose }: { app: App; event: AttendanceEvent; onClose: () => void }) {
  const [date, setDate] = useState(event.date);
  const [start, setStart] = useState(event.start.slice(11));
  const [end, setEnd] = useState(event.end.slice(11));
  const [room, setRoom] = useState(event.room);
  const [note, setNote] = useState(event.note);
  const [cancelled, setCancelled] = useState(event.cancelled);
  const [error, setError] = useState('');

  function apply(override: object | null) {
    app.update((s) => {
      const overrides = { ...s.overrides };
      if (override) overrides[event.id] = override; else delete overrides[event.id];
      return { ...s, overrides };
    });
    // Both the old and new day may need new journeys; this also pushes to linked calendars.
    app.refreshTravel([event.date, date, event.id.split('@')[1]]);
    onClose();
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (end <= start) return setError('The class must end after it starts.');
    apply({ date, start, end, room, note, cancelled });
  }

  return (
    <Dialog title={`${event.code} ${event.kind}`} onClose={onClose}>
      <p>{event.title}</p>
      <p className="hint">These changes apply to this one date only.</p>
      <form onSubmit={save}>
        <label>Date<input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="pair">
          <label>Starts<input type="time" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>Ends<input type="time" required value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        <label>Room<input value={room} onChange={(e) => setRoom(e.target.value)} /></label>
        <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} />This class is cancelled</label>
        <p role="alert" className="error">{error}</p>
        <div className="row">
          <button className="primary">Save</button>
          {event.modified && <button type="button" onClick={() => apply(null)}>Back to normal</button>}
        </div>
      </form>
    </Dialog>
  );
}

export function TripDrawer({ app, trip, onClose }: { app: App; trip: TravelSegment; onClose: () => void }) {
  const [start, setStart] = useState(trip.start.slice(11));
  const [end, setEnd] = useState(trip.end.slice(11));
  const [error, setError] = useState('');
  const sample = trip.source === 'sample';

  function save(e: FormEvent) {
    e.preventDefault();
    if (end <= start) return setError('You must arrive after you leave.');
    const s2 = `${trip.date}T${start}`, e2 = `${trip.date}T${end}`;
    app.update((s) => ({ ...s, travel: { ...s.travel, [trip.id]: {
      ...trip, start: s2, end: e2, source: 'manual', note: 'Times set by you',
      legs: [{ mode: 'other', from: trip.from, to: trip.to, start: s2, end: e2 }],
    } } }));
    app.refreshTravel([trip.date]);
    onClose();
  }

  return (
    <Dialog title={trip.direction === 'out' ? 'Travel to campus' : 'Return home'} onClose={onClose}>
      <p>{nice(trip.date)}: {trip.from} to {trip.to}</p>
      {trip.note && <p className="hint">{trip.note}</p>}
      <LegList trip={trip} />
      <p className="hint">Includes {trip.bufferMinutes} minutes of spare time next to the class.</p>
      {sample ? <p className="hint">This is a made-up sample journey.</p> : (
        <form onSubmit={save}>
          <div className="pair">
            <label>Leave<input type="time" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label>Arrive<input type="time" required value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
          <p role="alert" className="error">{error}</p>
          <div className="row">
            <button className="primary">Save my times</button>
            <button type="button" onClick={() => {
              app.update((s) => { const travel = { ...s.travel }; delete travel[trip.id]; return { ...s, travel }; });
              app.refreshTravel([trip.date], true);
              onClose();
            }}>Look up again</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
