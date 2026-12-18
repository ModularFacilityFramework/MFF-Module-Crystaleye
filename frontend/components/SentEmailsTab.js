// The "Sent e-mails" page: the e-mails sent to plate owners when a new imaging
// of their plate was completed (the server's job, backend/services/inspectionMail.js).
// Read-only. Dates are real dates for core's sorter and shown day month year.
//
// The test address is changed in core's Dialog, opened by an Edit button.
//
// Kept per user: the search text, the table sorting and the open Dialog with its
// unsaved test address.
import React, { useEffect, useMemo, useState } from 'react';
import useCanWrite from './access';

const errorText = err => (err.response && err.response.data && err.response.data.error) || err.message;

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
const TABLE_BOX = { maxHeight: 460 };
const SEARCH_BOX = { maxWidth: 340, marginBottom: 8 };
const STATES = { sent: 'Sent', failed: 'Failed', sending: 'Sending' };

function SentEmailsTab({ coreApi }) {
  const { api } = coreApi;
  const { useSortedRows } = coreApi;
  const { SortHeader, Dialog } = coreApi.ui;
  const { formatDateTime } = coreApi.dates;
  const may = useCanWrite(coreApi, 'sent_emails');
  const [emails, setEmails] = useState(null);
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = coreApi.usePageState('crystaleye.sentEmails.search', '', v => typeof v === 'string');
  // The test address being typed in the open Dialog; null: the Dialog is closed.
  const [draft, setDraft, resetDraft] = coreApi.usePageState('crystaleye.sentEmails.testDraft', null, v => v === null || typeof v === 'string');

  useEffect(() => {
    let current = true;
    api.get('/crystaleye/mail-log')
      .then(res => { if (current) { setEmails(res.data.emails); setTest(res.data.test); } })
      .catch(err => { if (current) setError(errorText(err)); });
    return () => { current = false; };
  }, [api]);

  const wanted = search.trim().toLowerCase();
  const rows = useMemo(() => (emails || []).filter(e => wanted === ''
    || [e.plateName, e.barcode, e.owner, e.to, STATES[e.state] || e.state].some(v => String(v || '').toLowerCase().includes(wanted))),
  [emails, wanted]);
  const table = useSortedRows(rows, COLUMNS, { rememberAs: 'crystaleye.sentEmails.table', defaultSort: { column: 'attemptedAt', direction: 'desc' } });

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

  if (emails === null && !error) return <p className="mff-loading">Loading the e-mails...</p>;
  return (
    <div>
      <p className="mff-hint">
        E-mails sent to the owner of a plate when a new imaging of it was completed, newest first.
      </p>
      {error && <p className="mff-error">{error}</p>}
      {test && (
        <p>
          Send all imaging e-mails to (test): <strong>{test.address || 'none'}</strong>
          {' '}
          {may && (
            <button type="button" className="mff-btn mff-btn-small" onClick={() => setDraft(test.address)}>Edit</button>
          )}
          <span className="mff-hint">
            {' '}
            {test.address
              ? `Every e-mail goes only to ${test.address}${test.isDefault ? ' (the developer\'s address, until you change it)' : ''}, with "[TEST for ...]" in the subject.`
              : 'E-mails go to the plate owners.'}
          </span>
        </p>
      )}
      {emails !== null && (
        <>
          <input
            className="mff-input" style={SEARCH_BOX} type="search" placeholder="Search e-mails" value={search}
            aria-label="Search e-mails" onChange={e => setSearch(e.target.value)}
          />
          <div className="mff-table-wrap" style={TABLE_BOX}>
            <table className="mff-table mff-table-compact mff-table-sticky">
              <thead>
                <tr>
                  {HEADINGS.map(([column, label]) => (
                    <SortHeader key={column} table={table} column={column} label={label}>{label}</SortHeader>
                  ))}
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
          {table.rows.length === 0 && <p className="mff-empty">{emails.length === 0 ? 'No e-mails sent yet.' : 'No e-mails match.'}</p>}
        </>
      )}
      {may && test && draft !== null && (
        <Dialog
          title="Send all imaging e-mails to (test)"
          onClose={resetDraft}
          actions={(
            <>
              <button type="button" className="mff-btn" onClick={resetDraft}>Cancel</button>
              <button
                type="button" className="mff-btn mff-btn-primary" disabled={busy || draft.trim() === test.address}
                onClick={() => save(draft.trim())}
              >
                Save
              </button>
            </>
          )}
        >
          <div className="mff-field">
            <label className="mff-label">
              E-mail address
              <input
                type="email" className="mff-input mff-input-block" value={draft} maxLength={255} autoFocus
                placeholder="empty: send to the owners" onChange={e => setDraft(e.target.value)}
              />
            </label>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export default SentEmailsTab;
