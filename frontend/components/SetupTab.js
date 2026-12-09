// The "Setup" tab (staff): the connection to the Formulatrix (RockMaker)
// databases the imaging e-mails are read from, read-only. The password is sent to
// the server and kept by core, never shown back; leave it empty to keep the one
// set.
//
// Kept per user: the unsaved texts of the form (not the password).
import React, { useEffect, useState } from 'react';
import usePageState from '../hooks/usePageState';
import useCanWrite from './access';
import styles from '../styles/WindowWidgets.module.css';

const errorText = err => (err.response && err.response.data && err.response.data.error) || err.message;
const FIELDS = [
  ['host', 'Database server (address)', 'text'],
  ['port', 'Port', 'text'],
  ['user', 'User name', 'text'],
  ['rockmakerDb', 'RockMaker database', 'text'],
  ['imagerDb', 'RockImager database', 'text']
];
const isDraft = v => v === null || (typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(x => typeof x === 'string'));

function SetupTab({ coreApi }) {
  const { api } = coreApi;
  const may = useCanWrite(coreApi, 'setup');
  const formatDateTime = coreApi.dates ? coreApi.dates.formatDateTime : () => '';
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft, resetDraft] = usePageState(coreApi, 'crystaleye.setup.formulatrixDraft', null, isDraft);
  // Typed only here, never kept anywhere.
  const [password, setPassword] = useState('');

  useEffect(() => {
    let current = true;
    api.get('/crystaleye/formulatrix')
      .then(res => { if (current) setSaved(res.data); })
      .catch(err => { if (current) setError(errorText(err)); });
    return () => { current = false; };
  }, [api]);

  if (saved === null && !error) return <p className={styles.loading}>Loading the setup...</p>;
  if (saved === null) return <p className={styles.error}>{error}</p>;

  const valueOf = field => (draft && typeof draft[field] === 'string' ? draft[field] : saved[field]);
  const changed = password !== '' || FIELDS.some(([field]) => valueOf(field) !== saved[field]);

  async function save() {
    setBusy(true);
    setError('');
    try {
      const body = { password };
      FIELDS.forEach(([field]) => { body[field] = valueOf(field); });
      const res = await api.put('/crystaleye/formulatrix', body);
      setSaved(res.data);
      setPassword('');
      resetDraft();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const last = saved.lastRun;
  return (
    <div>
      <p className={styles.note}>
        The Formulatrix databases the imaging e-mails are read from. MFF only reads them: give it a login that can
        only select.
      </p>
      {!saved.secretsAvailable && <p className={styles.error}>Saving the password needs core 0.1.350 or later.</p>}
      {!may && <p className={styles.note}>You can see this page but not change it.</p>}
      {error && <p className={styles.error}>{error}</p>}
      <div>
        {FIELDS.map(([field, label, type]) => (
          <p key={field}>
            <label>
              {label}{' '}
              <input
                type={type} value={valueOf(field)} maxLength={200} disabled={!may || busy} aria-label={label}
                onChange={e => setDraft(d => ({ ...(d || {}), [field]: e.target.value }))}
              />
            </label>
          </p>
        ))}
        <p>
          <label>
            Password{' '}
            <input
              type="password" value={password} maxLength={8192} autoComplete="new-password" disabled={!may || busy}
              placeholder={saved.hasPassword ? 'set (type a new one to change it)' : 'not set'} aria-label="Password"
              onChange={e => setPassword(e.target.value)}
            />
          </label>
        </p>
        {may && <button type="button" disabled={busy || !changed} onClick={save}>Save</button>}
      </div>
      <p className={styles.note}>
        {last
          ? `Last check of the databases: ${formatDateTime(last.at)}, ${last.ok ? 'worked' : 'failed'}: ${last.message}`
          : 'The databases have not been checked yet (the first check is a minute after the server starts).'}
      </p>
    </div>
  );
}

export default SetupTab;
