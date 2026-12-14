import { useState } from 'react';
import type { Place, Settings as S } from '../types';
import type { App } from '../useAppState';
import { Dialog } from './Dialog';
import { findPlaces } from '../providers/routing';
import { loadSealed, saveSealed } from '../db/store';
import { download, toIcs } from '../logic/ics';
import { calendarEntries } from '../logic/entries';
import { open } from '../crypto/vault';
import { eraseSample, hasSample, withoutSample } from '../logic/state';

function PlaceFinder({ label, onPick }: { label: string; onPick: (p: Place) => void }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Place[]>([]);
  const [note, setNote] = useState('');
  async function search() {
    if (!text.trim()) return;
    setNote('Searching…'); setFound([]);
    try { const r = await findPlaces(text); setFound(r); setNote(r.length ? 'Pick one:' : 'Nothing found.'); }
    catch (e) { setNote((e as Error).message); }
  }
  return (
    <div>
      <label>{label}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Postcode, station or place"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
      </label>
      <button type="button" onClick={search}>Search</button>
      <p role="status">{note}</p>
      {found.map((p) => (
        <button type="button" key={`${p.label}${p.lat}`} className="result" onClick={() => { onPick(p); setFound([]); setNote('Saved.'); setText(''); }}>{p.label}</button>
      ))}
    </div>
  );
}

export function SettingsPanel({ app, onClose }: { app: App; onClose: () => void }) {
  const s = app.state.settings;
  const set = (patch: Partial<S>) => app.update((x) => ({ ...x, settings: { ...x.settings, ...patch } }));
  const sample = hasSample(app.state);
  const done = () => { app.refreshTravel(); onClose(); };

  function exportIcs() {
    const real = withoutSample(app.state);
    download('campus-hop.ics', toIcs(calendarEntries(real, s.term.from, s.term.to)), 'text/calendar');
  }
  async function backup() {
    const sealed = await loadSealed();
    if (sealed) download('campus-hop-backup.json', JSON.stringify(sealed), 'application/json');
  }
  async function restore(file: File) {
    try {
      const sealed = JSON.parse(await file.text());
      const pass = prompt('Passphrase used when this backup was made');
      if (!pass) return;
      await open(pass, sealed);
      if (!confirm('Replace everything on this device with the backup?')) return;
      await saveSealed(sealed);
      location.reload();
    } catch (e) { app.setStatus((e as Error).message); alert((e as Error).message); }
  }

  return (
    <Dialog title="Settings" onClose={done}>
      <h3>Your journey</h3>
      <p className="hint">Your home and campus locations are sent to the journey planner (TfL or Transitous) to work out routes. They are stored encrypted here.</p>
      <p><strong>Home:</strong> {s.home?.label ?? 'not set'}</p>
      <PlaceFinder label="Find your home" onPick={(home) => set({ home })} />
      <p><strong>Campuses:</strong> {s.campuses.length ? '' : 'none yet'}</p>
      <ul>{s.campuses.map((c, i) => (
        <li key={c.label}>
          <label>Campus name (must match your classes)
            <input value={c.label} onChange={(e) => set({ campuses: s.campuses.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
          </label>
          <button type="button" onClick={() => set({ campuses: s.campuses.filter((_, j) => j !== i) })}>Remove {c.label}</button>
        </li>
      ))}</ul>
      <PlaceFinder label="Add a campus" onPick={(p) => set({ campuses: [...s.campuses, p] })} />
      <label>Spare minutes before and after classes
        <input type="number" min={0} max={90} value={s.bufferMinutes} onChange={(e) => set({ bufferMinutes: Number(e.target.value) })} />
      </label>
      <label>Guess for journey minutes if no route is found
        <input type="number" min={5} max={240} value={s.walkEstimateMinutes} onChange={(e) => set({ walkEstimateMinutes: Number(e.target.value) })} />
      </label>
      <fieldset>
        <legend>Transport I use</legend>
        {([['rail', 'Train'], ['metro', 'Underground, metro and tram'], ['bus', 'Bus']] as const).map(([k, name]) => (
          <label key={k} className="check"><input type="checkbox" checked={s.modes[k]} onChange={(e) => set({ modes: { ...s.modes, [k]: e.target.checked } })} />{name}</label>
        ))}
      </fieldset>

      <h3>Term dates</h3>
      <label>Term name<input value={s.term.name} onChange={(e) => set({ term: { ...s.term, name: e.target.value } })} /></label>
      <div className="pair">
        <label>Starts<input type="date" value={s.term.from} onChange={(e) => e.target.value && set({ term: { ...s.term, from: e.target.value } })} /></label>
        <label>Ends<input type="date" value={s.term.to} onChange={(e) => e.target.value && set({ term: { ...s.term, to: e.target.value } })} /></label>
      </div>

      <h3>Calendars</h3>
      <button type="button" disabled={sample} onClick={exportIcs}>Download calendar file (.ics)</button>
      {sample && <p className="hint">Erase the sample data before exporting or linking a calendar.</p>}
      {([['google', 'Google Calendar', 'googleClientId']] as const).map(([p, name, key]) => (
        <fieldset key={p}>
          <legend>{name}</legend>
          <label>{name} client ID (see the setup guide)
            <input value={s[key]} onChange={(e) => set({ [key]: e.target.value.trim() })} autoComplete="off" spellCheck={false} />
          </label>
          {app.state.tokens[p] ? (
            <div className="row">
              <button type="button" disabled={sample} onClick={() => app.syncNow(p)}>Sync now</button>
              <button type="button" onClick={() => app.update((x) => ({ ...x, tokens: { ...x.tokens, [p]: undefined } }))}>Disconnect</button>
            </div>
          ) : <button type="button" disabled={sample || !s[key]} onClick={() => app.connect(p)}>Connect {name}</button>}
        </fieldset>
      ))}

      <h3>Backup</h3>
      <p className="hint">Your data lives only on this device. Keep a backup. It is encrypted with your passphrase.</p>
      <button type="button" disabled={sample} onClick={backup}>Save a backup</button>
      <label>Restore a backup<input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} /></label>
      {sample && <button type="button" onClick={() => app.update(eraseSample)}>Erase the sample data</button>}

      <p className="hint">Journeys: <a href="https://transitous.org/sources/" target="_blank" rel="noreferrer">Transitous data sources</a>, map data ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, powered by TfL Open Data; postcodes from postcodes.io.
        Contact: admin@dansailab.org. Version 1.0.0.</p>
      <p role="status">{app.status}</p>
    </Dialog>
  );
}
