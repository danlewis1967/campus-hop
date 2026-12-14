import type { AppState, AttendanceEvent, TravelSegment } from '../types';
import { ClassCard, TripCard } from './Cards';
import { clashes, eventsBetween } from '../logic/schedule';
import { addDays, DAY_NAMES, mondayOf, nice, parse, range, today, toDate } from '../logic/dates';
import { tripMinutes } from '../logic/travel';

export type View = 'day' | 'week' | 'month' | 'term' | 'courses';
export interface ViewProps {
  state: AppState;
  date: string;
  onEvent: (e: AttendanceEvent) => void;
  onTrip: (t: TravelSegment) => void;
  onDay: (d: string) => void;
}

/** First and last date each view shows. */
export function span(view: View, date: string, s: AppState): [string, string] {
  if (view === 'day') return [date, date];
  if (view === 'week') return [mondayOf(date), addDays(mondayOf(date), 6)];
  if (view === 'month') {
    const d = parse(date);
    return [toDate(new Date(d.getFullYear(), d.getMonth(), 1)), toDate(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  }
  return [s.settings.term.from, s.settings.term.to];
}

const tripsOn = (s: AppState, date: string) => Object.values(s.travel).filter((t) => t.date === date);

function Agenda({ state, date, events, clash, onEvent, onTrip }: ViewProps & { events: AttendanceEvent[]; clash: Set<string> }) {
  const rows = [
    ...events.filter((e) => e.date === date).map((e) => ({ at: e.start, node: <ClassCard key={e.id} e={e} clash={clash.has(e.id)} onClick={() => onEvent(e)} /> })),
    ...tripsOn(state, date).map((t) => ({ at: t.start, node: <TripCard key={t.id} t={t} onClick={() => onTrip(t)} /> })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return rows.length ? <ul className="agenda">{rows.map((r) => <li key={r.node.key}>{r.node}</li>)}</ul> : <p className="empty">Nothing planned. Enjoy it!</p>;
}

export function DayView(p: ViewProps) {
  const events = eventsBetween(p.state, p.date, p.date);
  return <Agenda {...p} events={events} clash={clashes(events)} />;
}

export function WeekView(p: ViewProps) {
  const [from, to] = span('week', p.date, p.state);
  const events = eventsBetween(p.state, from, to);
  const clash = clashes(events);
  return (
    <div className="week">
      {range(from, to).map((d) => (
        <section key={d} className={d === today() ? 'today' : ''}>
          <h2><button type="button" className="link" onClick={() => p.onDay(d)}>{nice(d)}</button></h2>
          <Agenda {...p} date={d} events={events} clash={clash} />
        </section>
      ))}
    </div>
  );
}

export function MonthView(p: ViewProps) {
  const [from, to] = span('month', p.date, p.state);
  const events = eventsBetween(p.state, from, to);
  const blanks = range(mondayOf(from), addDays(from, -1)).length;
  return (
    <div className="month">
      {DAY_NAMES.map((n) => <div key={n} className="dow" aria-hidden="true">{n.slice(0, 3)}</div>)}
      {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} />)}
      {range(from, to).map((d) => {
        const list = events.filter((e) => e.date === d && !e.cancelled);
        return (
          <button type="button" key={d} className={`cell ${d === today() ? 'today' : ''}`} onClick={() => p.onDay(d)}
            >
            <span className="num" aria-hidden="true">{Number(d.slice(8))}</span>
            <span className="sr">{nice(d, { weekday: 'long', day: 'numeric', month: 'long' })}, {list.length || 'no'} classes: </span>
            {list.map((e) => <span key={e.id} className={`chip c${e.colour}`}>{e.start.slice(11)} <span className="code">{e.code}</span></span>)}
          </button>
        );
      })}
    </div>
  );
}

export function TermView(p: ViewProps) {
  const { from, to, name } = p.state.settings.term;
  const events = eventsBetween(p.state, from, to).filter((e) => !e.cancelled);
  const weeks = range(mondayOf(from), to).filter((_, i) => i % 7 === 0);
  return (
    <>
      <p>{name}: {nice(from)} to {nice(to)}. {events.length} classes.</p>
      <table>
        <caption className="sr">Classes in each week of term</caption>
        <thead><tr><th scope="col">Week</th>{DAY_NAMES.slice(0, 5).map((d) => <th scope="col" key={d}>{d.slice(0, 3)}</th>)}<th scope="col">Sat/Sun</th></tr></thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={w}>
              <th scope="row">{i + 1}<small>{nice(w, { day: 'numeric', month: 'short' })}</small></th>
              {[[0], [1], [2], [3], [4], [5, 6]].map((offsets) => {
                const list = events.filter((e) => offsets.some((o) => e.date === addDays(w, o)));
                return (
                  <td key={offsets[0]}>
                    {list.map((e) => (
                      <button type="button" key={e.id} className={`chip c${e.colour}`} onClick={() => p.onDay(e.date)}
                        aria-label={`${e.code} ${nice(e.date)} ${e.start.slice(11)}`}>{e.code}</button>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function CoursesView({ state, onEvent, onTrip: _t, onEdit }: ViewProps & { onEdit: (id: string) => void }) {
  const { from, to } = state.settings.term;
  const events = eventsBetween(state, from, to);
  const travel = Object.values(state.travel).reduce((n, t) => n + (t.date >= from && t.date <= to ? tripMinutes(t) : 0), 0);
  if (!state.courses.length) return <p className="empty">No courses yet.</p>;
  return (
    <>
      {travel > 0 && <p>Planned travel so far this term: {Math.round(travel / 60)} hours.</p>}
      {state.courses.map((c) => {
        const mine = events.filter((e) => e.courseId === c.id);
        return (
          <section key={c.id} className={`card course c${c.colour}`}>
            <h2><span className="badge">{c.code}</span> {c.name}{c.sample ? ' (sample)' : ''}</h2>
            <p>{c.instructor}</p>
            <ul>{c.meetings.map((m) => <li key={m.id}>{DAY_NAMES[m.day]} {m.start}–{m.end} {m.kind}, {[m.room, m.campus].filter(Boolean).join(', ')}</li>)}</ul>
            <details>
              <summary>All {mine.length} sessions this term</summary>
              <ul className="sessions">{mine.map((e) => (
                <li key={e.id}><button type="button" className="link" onClick={() => onEvent(e)}>{nice(e.date)} {e.start.slice(11)}{e.cancelled ? ' (cancelled)' : ''}</button></li>
              ))}</ul>
            </details>
            <button type="button" className="noprint" onClick={() => onEdit(c.id)}>Edit {c.code}</button>
          </section>
        );
      })}
    </>
  );
}
