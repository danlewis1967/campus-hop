import { useState } from 'react';
import type { App } from '../useAppState';
import { Dialog } from './Dialog';
import { mergeRows, parseCsv, parseJson, parseSyllabus, type Row } from '../logic/import';
import { download } from '../logic/ics';
import { DAY_NAMES } from '../logic/dates';
import { eraseSample } from '../logic/state';

const TEMPLATE = 'code,name,day,start,end,room,campus,instructor,kind\nABC101,Example module,Monday,09:00,11:00,Room 1,Main Campus,Dr Name,Lecture\n';

export function ImportPanel({ app, onClose }: { app: App; onClose: () => void }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [note, setNote] = useState('');

  function read(input: string) {
    setText(input);
    try {
      const t = input.trim();
      if (!t) { setRows([]); setNote(''); return; }
      let found: Row[], skipped: string[] = [];
      if (t.startsWith('[')) found = parseJson(t);
      else if (/^﻿?[^\n]*\bday\b[^\n]*,|^﻿?[^\n]*,[^\n]*\bday\b/i.test(t.split('\n')[0])) found = parseCsv(t);
      else ({ rows: found, skipped } = parseSyllabus(t));
      setRows(found);
      setNote(`${found.length} classes found.${skipped.length ? ` ${skipped.length} lines skipped.` : ''}`);
    } catch (e) { setRows([]); setNote((e as Error).message); }
  }

  return (
    <Dialog title="Import a timetable" onClose={onClose}>
      <p>Choose a CSV or JSON file, or paste text from a syllabus or course handbook.</p>
      <label>File<input type="file" accept=".csv,.json,.txt,text/csv,application/json,text/plain"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) read(await f.text()); }} /></label>
      <label>Or paste here
        <textarea rows={6} value={text} onChange={(e) => read(e.target.value)}
          placeholder="ABC101 Example module Monday 9am-11am Room 1 Dr Name" />
      </label>
      <button type="button" className="link" onClick={() => download('campus-hop-template.csv', TEMPLATE, 'text/csv')}>Download a blank CSV to fill in</button>
      <p role="status">{note}</p>
      {rows.length > 0 && (
        <>
          <p className="hint">Check these before adding. Text reading is a best guess.</p>
          <ul>{rows.map((r, i) => <li key={i}>{r.code} {r.name}: {DAY_NAMES[r.day]} {r.start}–{r.end} {r.room} {r.campus}</li>)}</ul>
          <button type="button" className="primary" onClick={() => {
            app.update((s) => { const clean = eraseSample(s); return { ...clean, courses: mergeRows(clean.courses, rows, s.settings.term) }; });
            app.refreshTravel();
            onClose();
          }}>Add {rows.length} classes</button>
        </>
      )}
    </Dialog>
  );
}
