import { useEffect, useState } from 'react';
import type { AppState, AttendanceEvent, TravelSegment } from './types';
import type { Vault } from './crypto/vault';
import { LockScreen } from './components/LockScreen';
import { useAppState } from './useAppState';
import { CoursesView, DayView, MonthView, span, TermView, WeekView, type View } from './components/Views';
import { EventDrawer, TripDrawer } from './components/EventDrawer';
import { CourseForm } from './components/CourseForm';
import { ImportPanel } from './components/ImportPanel';
import { SettingsPanel } from './components/Settings';
import { exportPdf } from './pdf/print';
import { addDays, nice, parse, today, toDate } from './logic/dates';
import { addSample, eraseSample, hasSample } from './logic/state';

const AUTO_LOCK_MS = 15 * 60 * 1000;

function useContrast() {
  const [high, setHigh] = useState(() => {
    try { const v = localStorage.getItem('contrast'); if (v) return v === 'high'; } catch { /* private mode */ }
    return matchMedia('(prefers-contrast: more)').matches;
  });
  useEffect(() => {
    document.documentElement.dataset.contrast = high ? 'high' : '';
    try { localStorage.setItem('contrast', high ? 'high' : 'normal'); } catch { /* private mode */ }
  }, [high]);
  return [high, () => setHigh((h) => !h)] as const;
}

export default function App() {
  const [session, setSession] = useState<{ vault: Vault; state: AppState } | null>(null);
  const [high, toggle] = useContrast();
  const contrast = (
    <button type="button" className="contrast noprint" aria-pressed={high} onClick={toggle}>
      <span aria-hidden="true">◐ </span>High contrast
    </button>
  );

  // Lock after a quiet spell.
  useEffect(() => {
    if (!session) return;
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const events = ['pointerdown', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, touch));
    const timer = setInterval(() => { if (Date.now() - last > AUTO_LOCK_MS) location.reload(); }, 20000);
    return () => { clearInterval(timer); events.forEach((e) => window.removeEventListener(e, touch)); };
  }, [session]);

  return session
    ? <Planner vault={session.vault} initial={session.state} contrast={contrast} />
    : <><div className="lockbar">{contrast}</div><LockScreen onOpen={(vault, state) => setSession({ vault, state })} /></>;
}

type Panel = { type: 'event'; event: AttendanceEvent } | { type: 'trip'; trip: TravelSegment }
  | { type: 'course'; id: string | null } | { type: 'import' } | { type: 'settings' } | null;

const VIEWS: [View, string][] = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['term', 'Term'], ['courses', 'Courses']];
const NO_OFFER = 'sample-declined';

function Planner({ vault, initial, contrast }: { vault: Vault; initial: AppState; contrast: React.ReactNode }) {
  const app = useAppState(vault, initial);
  const { state } = app;
  const [view, setView] = useState<View>('week');
  const [date, setDate] = useState(today());
  const [panel, setPanel] = useState<Panel>(null);
  const [declined, setDeclined] = useState(() => { try { return !!localStorage.getItem(NO_OFFER); } catch { return false; } });
  const [from, to] = span(view, date, state);
  const sample = hasSample(state);

  function step(dir: 1 | -1) {
    if (view === 'month') { const d = parse(date); return setDate(toDate(new Date(d.getFullYear(), d.getMonth() + dir, 1))); }
    setDate(addDays(date, dir * (view === 'week' ? 7 : 1)));
  }
  const heading = view === 'day' ? nice(date, { weekday: 'long', day: 'numeric', month: 'long' })
    : view === 'week' ? `Week of ${nice(from, { day: 'numeric', month: 'long' })}`
    : view === 'month' ? nice(date, { month: 'long', year: 'numeric' })
    : view === 'term' ? state.settings.term.name : 'Your courses';
  const close = () => setPanel(null);
  const props = {
    state, date,
    onEvent: (event: AttendanceEvent) => setPanel({ type: 'event', event }),
    onTrip: (trip: TravelSegment) => setPanel({ type: 'trip', trip }),
    onDay: (d: string) => { setDate(d); setView('day'); },
  };

  return (
    <>
      <a className="skip" href="#main">Skip to timetable</a>
      <header className="top noprint">
        <span className="brand"><span aria-hidden="true">🚌🎓 </span>Campus Hop</span>
        <nav aria-label="Views">
          {VIEWS.map(([v, label]) => (
            <button type="button" key={v} aria-current={view === v ? 'page' : undefined} onClick={() => setView(v)}>{label}</button>
          ))}
        </nav>
        <div className="tools">
          {contrast}
          <button type="button" onClick={() => setPanel({ type: 'settings' })}>⚙ Settings</button>
          <button type="button" onClick={() => location.reload()}>🔒 Lock</button>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        {sample && (
          <p className="banner noprint">You are looking at made-up sample data.{' '}
            <button type="button" onClick={() => confirm('Erase the sample data? Your own entries stay.') && app.update(eraseSample)}>Erase the sample data</button></p>
        )}
        {!state.courses.length && !declined && (
          <section className="card offer noprint" aria-labelledby="offer">
            <h2 id="offer">Have a look round first?</h2>
            <p>See how classes, journeys and printing work before typing anything of your own. The samples are made up, and one button erases them.</p>
            <div className="row">
              <button type="button" className="primary" onClick={() => app.update(addSample)}>Try it with sample data</button>
              <button type="button" onClick={() => { try { localStorage.setItem(NO_OFFER, '1'); } catch { /* ignore */ } setDeclined(true); }}>No thanks</button>
            </div>
          </section>
        )}
        {!sample && state.courses.length > 0 && (!state.settings.home || !state.settings.campuses.length) && (
          <p className="banner noprint">Add your home and campus to see journey times. <button type="button" onClick={() => setPanel({ type: 'settings' })}>Open settings</button></p>
        )}

        <div className="bar noprint">
          <button type="button" className="primary" onClick={() => { if (sample) app.update(eraseSample); setPanel({ type: 'course', id: null }); }}>+ Add course</button>
          <button type="button" onClick={() => setPanel({ type: 'import' })}>Import</button>
          <button type="button" disabled={app.busy} onClick={() => app.refreshTravel(undefined, true)}>Refresh journeys</button>
          <button type="button" onClick={() => exportPdf(`Campus Hop ${heading}`, view === 'month' || view === 'term')}>Save as PDF</button>
        </div>

        <div className="heading">
          {(view === 'day' || view === 'week' || view === 'month') && (
            <button type="button" className="noprint" onClick={() => step(-1)} aria-label={`Previous ${view}`}>‹</button>
          )}
          <h1>{heading}</h1>
          {(view === 'day' || view === 'week' || view === 'month') && (
            <>
              <button type="button" className="noprint" onClick={() => step(1)} aria-label={`Next ${view}`}>›</button>
              <button type="button" className="noprint" onClick={() => setDate(today())}>Today</button>
            </>
          )}
        </div>
        <p role="status" className="status noprint">{app.status}</p>

        {view === 'day' && <DayView {...props} />}
        {view === 'week' && <WeekView {...props} />}
        {view === 'month' && <MonthView {...props} />}
        {view === 'term' && <TermView {...props} />}
        {view === 'courses' && <CoursesView {...props} onEdit={(id) => setPanel({ type: 'course', id })} />}
        <p className="printfoot">Campus Hop, printed {nice(today())}. {from !== to ? `${nice(from)} to ${nice(to)}` : ''}</p>
      </main>

      {panel?.type === 'event' && <EventDrawer app={app} event={panel.event} onClose={close} />}
      {panel?.type === 'trip' && <TripDrawer app={app} trip={panel.trip} onClose={close} />}
      {panel?.type === 'course' && <CourseForm app={app} id={panel.id} onClose={close} />}
      {panel?.type === 'import' && <ImportPanel app={app} onClose={close} />}
      {panel?.type === 'settings' && <SettingsPanel app={app} onClose={close} />}
    </>
  );
}
