import type { AttendanceEvent, TransitMode, TravelSegment } from '../types';
import { minutesBetween } from '../logic/dates';

export const MODE_LABEL: Record<TransitMode, [string, string]> = {
  walk: ['🚶', 'Walk'], rail: ['🚆', 'Train'], metro: ['🚇', 'Metro'],
  bus: ['🚌', 'Bus'], tram: ['🚊', 'Tram'], other: ['➡️', 'Journey'],
};

export const ModeBadge = ({ mode, line }: { mode: TransitMode; line?: string }) => (
  <span className={`badge mode-${mode}`}>
    <span aria-hidden="true">{MODE_LABEL[mode][0]} </span>{MODE_LABEL[mode][1]}{line ? ` ${line}` : ''}
  </span>
);

export const LegList = ({ trip }: { trip: TravelSegment }) => (
  <ol className="legs">
    {trip.legs.map((l, i) => (
      <li key={i}>
        <time>{l.start.slice(11)}</time>
        <ModeBadge mode={l.mode} line={l.line} />
        <span>{l.from} to {l.to} ({minutesBetween(l.start, l.end)} min)</span>
      </li>
    ))}
  </ol>
);

export function ClassCard({ e, clash, onClick }: { e: AttendanceEvent; clash?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`item class c${e.colour} ${e.cancelled ? 'cancelled' : ''}`} onClick={onClick}>
      <span className="time">{e.start.slice(11)}–{e.end.slice(11)}</span>
      <span className="what"><strong>{e.code}</strong> {e.kind}</span>
      <span className="where">{[e.room, e.campus].filter(Boolean).join(', ')}</span>
      {e.cancelled && <span className="flag">Cancelled</span>}
      {!e.cancelled && e.modified && <span className="flag">Changed</span>}
      {clash && <span className="flag warn">Clash</span>}
    </button>
  );
}

export function TripCard({ t, onClick }: { t: TravelSegment; onClick: () => void }) {
  const modes = [...new Set(t.legs.map((l) => l.mode))];
  return (
    <button type="button" className="item trip" onClick={onClick}>
      <span className="time">{t.start.slice(11)}–{t.end.slice(11)}</span>
      <span className="what"><strong>{t.direction === 'out' ? 'Travel to campus' : 'Return home'}</strong> {minutesBetween(t.start, t.end)} min</span>
      <span className="badges">{modes.map((m) => <ModeBadge key={m} mode={m} />)}</span>
      {t.source === 'estimate' && <span className="flag warn">Rough guess</span>}
      {t.source === 'manual' && <span className="flag">Your times</span>}
    </button>
  );
}
