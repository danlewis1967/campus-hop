import { useEffect, useState, type FormEvent } from 'react';
import type { AppState } from '../types';
import { createVault, open, seal, type Sealed, type Vault } from '../crypto/vault';
import { loadSealed, saveSealed, wipe } from '../db/store';
import { emptyState } from '../logic/state';

export function LockScreen({ onOpen }: { onOpen: (v: Vault, s: AppState) => void }) {
  const [sealed, setSealed] = useState<Sealed | null | undefined>(undefined);
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { loadSealed().then((s) => setSealed(s ?? null), () => setError('This browser will not let the app store data. Try a normal (not private) window.')); }, []);

  if (sealed === undefined) return <main className="lock" id="main"><p role="status">{error || 'Loading…'}</p></main>;
  const isNew = sealed === null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (isNew && pass.length < 6) return setError('Use at least 6 characters.');
    if (isNew && pass !== again) return setError('The two entries do not match.');
    setBusy(true);
    try {
      if (isNew) {
        const vault = await createVault(pass);
        const state = emptyState();
        await saveSealed(await seal(vault, state));
        onOpen(vault, state);
      } else {
        const { vault, value } = await open<AppState>(pass, sealed!);
        onOpen(vault, value);
      }
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  async function erase() {
    if (!confirm('Erase everything this app has stored on this device? This cannot be undone.')) return;
    await wipe();
    setSealed(null); setPass(''); setError('');
  }

  return (
    <main className="lock" id="main">
      <form onSubmit={submit} className="card">
        <p className="logo" aria-hidden="true">🚌🎓</p>
        <h1>Campus Hop</h1>
        <p>{isNew
          ? 'Choose a passphrase. It encrypts your timetable and home address on this device. Nobody can recover it for you.'
          : 'Enter your passphrase to unlock your timetable.'}</p>
        <label>Passphrase or PIN
          <input type="password" autoFocus required value={pass} onChange={(e) => setPass(e.target.value)}
            autoComplete={isNew ? 'new-password' : 'current-password'} />
        </label>
        {isNew && (
          <label>Type it again
            <input type="password" required value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
          </label>
        )}
        {isNew && <p className="hint">A few random words is far safer than a short number.</p>}
        <p role="alert" className="error">{error}</p>
        <button className="primary" disabled={busy}>{busy ? 'Working…' : isNew ? 'Create my planner' : 'Unlock'}</button>
        {!isNew && <button type="button" className="link" onClick={erase}>Forgotten it? Erase and start again</button>}
      </form>
    </main>
  );
}
