// The "Sent e-mails" page: the e-mails sent to plate owners when a new imaging
// of their plate was completed (the server's job, backend/services/inspectionMail.js).
// Read-only. Dates are real dates for core's sorter and shown day month year.
//
// Kept per user: the table sorting and an unsaved test address.
import React, { useEffect, useMemo, useState } from 'react';
import usePageState from '../hooks/usePageState';
import useCanWrite from './access';
import styles from '../styles/WindowWidgets.module.css';

const errorText = err => (err.response && err.response.data && err.response.data.error) || err.message;
const unsortedRows = rows => ({ rows });

const COLUMNS = {
  attemptedAt: { value: e => e.attemptedAt, type: 'date' },
  inspectedAt: { value: e => e.inspectedAt, type: 'date' },
  plate: { value: e => e.plateName || e.barcode, type: 'text' },
  barcode: { value: e => e.barcode, type: 'text' },
  images: { value: e => e.images, type: 'number' },
  owner: { value: e => e.owner, type: 'text' },
  to: { value: e => e.to, type: 'text' },
  state: { value: e => e.state, type: 'text' }
};
const HEADINGS = [
  ['attemptedAt', 'E-mailed'], ['inspectedAt', 'Imaged'], ['plate', 'Plate'], ['barcode', 'Barcode'],
  ['images', 'Images'], ['owner', 'Owner'], ['to', 'To'], ['state', 'State']
];
const STATES = { sent: 'Sent', failed: 'Failed', sending: 'Sending' };

function SentEmailsTab({ coreApi }) {
  const { api } = coreApi;
  const useRows = coreApi.useSortedRows || unsortedRows;
  const SortHeader = coreApi.ui && coreApi.ui.SortHeader;
  const formatDateTime = coreApi.dates ? coreApi.dates.formatDateTime : () => '';
  const may = useCanWrite(coreApi, 'sent_emails');
  const [emails, setEmails] = useState(null);
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A test address typed and not saved yet; null: none.
  const [draft, setDraft, resetDraft] = usePageState(coreApi, 'crystaleye.sentEmails.testDraft', null, v => v === null || typeof v === 'string');

  useEffect(() => {
    let current = true;
    api.get('/crystaleye/mail-log')
      .then(res => { if (current) { setEmails(res.data.emails); setTest(res.data.test); } })
      .catch(err => { if (current) setError(errorText(err)); });
    return () => { current = false; };
  }, [api]);

  const rows = useMemo(() => emails || [], [emails]);
  const table = useRows(rows, COLUMNS, { rememberAs: 'crystaleye.sentEmails.table', defaultSort: { column: 'attemptedAt', direction: 'desc' } });

  const typed = draft === null ? (test ? test.address : '') : draft;
  async function save(address) {
    setBusy(true);
    setError('');
    try {
      const res = await api.put('/crystaleye/mail-test', { address });
      setTest(res.data.test);
      resetDraft();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (emails === null && !error) return <p className={styles.loading}>Loading the e-mails...</p>;
  return (
    <div>
      <p className={styles.note}>
        E-mails sent to the owner of a plate when a new imaging of it was completed, newest first.
      </p>
      {error && <p className={styles.error}>{error}</p>}
      {test && (
        <p>
          <label>
            Send all imaging e-mails to (test){' '}
            <input
              type="email" value={typed} maxLength={255} disabled={!may || busy}
              placeholder="empty: send to the owners" aria-label="Send all imaging e-mails to (test)"
              onChange={e => setDraft(e.target.value)}
            />
          </label>
          {' '}
          {may && (
            <button type="button" disabled={busy || typed.trim() === test.address} onClick={() => save(typed.trim())}>Save</button>
          )}
          <span className={styles.note}>
            {' '}
            {test.address
              ? `Every e-mail goes only to ${test.address}${test.isDefault ? ' (the developer\'s address, until you change it)' : ''}, with "[TEST for ...]" in the subject.`
              : 'E-mails go to the plate owners.'}
          </span>
        </p>
      )}
      {emails !== null && (
        <>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {HEADINGS.map(([column, label]) => (SortHeader && table.toggle
                    ? <SortHeader key={column} table={table} column={column} label={label}>{label}</SortHeader>
                    : <th key={column}>{label}</th>))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map(e => (
                  <tr key={e.id}>
                    <td>{formatDateTime(e.attemptedAt)}</td>
                    <td>{formatDateTime(e.inspectedAt)}</td>
                    <td>{e.plateName}</td>
                    <td>{e.barcode}</td>
                    <td>{e.images}</td>
                    <td>{e.owner}</td>
                    <td>{e.to}</td>
                    <td title={e.error || undefined}>{STATES[e.state] || e.state}{e.error ? `: ${e.error}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.rows.length === 0 && <p className={styles.empty}>No e-mails sent yet.</p>}
        </>
      )}
    </div>
  );
}

export default SentEmailsTab;
