// The "RockMaker users" page: which RockMaker
// (Formulatrix) user an MFF user is, for the people whose two names differ. A
// person is matched by user name first; a name typed here is used only when no
// RockMaker user has the MFF user name. CrystalEye's tools read the mapping, so
// a person sees only their own plates; no match means no plates.
//
// A name is changed in core's Dialog, opened by the row's Edit button.
//
// Kept per user: the search text, the table sorting and the open Dialog with its
// unsaved text (until saved or cancelled).
import React, { useEffect, useMemo, useState } from 'react';
import manifest from '../../module.manifest.json';
import useCanWrite from './access';

const errorText = err => (err.response && err.response.data && err.response.data.error) || err.message;

// The time a name was set arrives as storage text (UTC, from the database, with
// or without a zone mark or a "T"). The column sorts and shows it as a real
// Date; text without a zone is UTC. Nothing or unreadable: null (sorts last).
function asDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const text = value.trim().replace(' ', 'T');
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(text) || !text.includes('T') ? text : `${text}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

const COLUMNS = {
  user: { value: u => u.label, type: 'text' },
  rockmaker: { value: u => u.rockmakerUser, type: 'text' },
  setAt: { value: u => asDate(u.setAt), type: 'date' }
};
const TABLE_BOX = { maxHeight: 460 };
const SEARCH_BOX = { maxWidth: 340, marginBottom: 8 };
const HEADINGS = [['user', 'MFF user'], ['rockmaker', 'RockMaker user'], ['setAt', 'Set']];

// The open Dialog: whose name is being changed and the text typed so far.
const isEdit = value => value === null
  || (typeof value === 'object' && !Array.isArray(value) && typeof value.username === 'string' && typeof value.text === 'string');

// "First Last (username)", as core's lists do.
const labelOf = u => (u.name ? `${u.name} (${u.username})` : u.username);

function UserMapTab({ coreApi }) {
  const { api } = coreApi;
  const may = useCanWrite(coreApi, 'rockmaker_users');
  const { useSortedRows } = coreApi;
  const { SortHeader, HelpTip, Dialog } = coreApi.ui;
  const { formatDateTime } = coreApi.dates;
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // the username being saved
  const [search, setSearch] = coreApi.usePageState('crystaleye.setup.userMap.search', '', v => typeof v === 'string');
  const [edit, setEdit, resetEdit] = coreApi.usePageState('crystaleye.setup.userMap.edit', null, isEdit);

  useEffect(() => {
    let current = true;
    api.get('/crystaleye/user-map')
      .then(res => { if (current) setUsers(res.data.users); })
      .catch(err => { if (current) setError(errorText(err)); });
    return () => { current = false; };
  }, [api]);

  const rows = useMemo(() => (users || []).map(u => ({ ...u, label: labelOf(u) })), [users]);
  const wanted = search.trim().toLowerCase();
  const shown = useMemo(() => rows.filter(u => wanted === ''
    || u.label.toLowerCase().includes(wanted) || u.rockmakerUser.toLowerCase().includes(wanted)), [rows, wanted]);
  const table = useSortedRows(shown, COLUMNS, { rememberAs: 'crystaleye.setup.userMap.table', defaultSort: { column: 'user', direction: 'asc' } });

  // The Dialog is open for a user who still exists; a saved one for someone gone is ignored.
  const editing = may && edit && users ? rows.find(u => u.username === edit.username) : null;

  async function save(u, text) {
    setBusy(u.username);
    setError('');
    try {
      const res = await api.put('/crystaleye/user-map', { username: u.username, rockmakerUser: text });
      setUsers(list => list.map(x => (x.username === u.username
        ? { ...x, rockmakerUser: res.data.rockmakerUser, setBy: res.data.setBy, setAt: res.data.setAt } : x)));
      resetEdit();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  const head = (column, label) => (column === 'rockmaker'
    ? <HelpTip module={manifest.id} tab="rockmaker_users" tipKey="rockmaker-user" anchor="rockmaker-users">{label}</HelpTip> : label);
  const heading = ([column, label]) => (
    <SortHeader key={column} table={table} column={column} label={label}>{head(column, label)}</SortHeader>
  );

  if (users === null && !error) return <p className="mff-loading">Loading the users...</p>;
  return (
    <div>
      <p className="mff-hint">
        A person is matched to their RockMaker user by user name first. Fill in a RockMaker user only when the
        two names differ; a person with no match sees no plates.
      </p>
      {!may && <p className="mff-hint">You can see this page but not change it.</p>}
      {error && <p className="mff-error">{error}</p>}
      {users !== null && (
        <>
          <input
            className="mff-input" style={SEARCH_BOX} type="search" placeholder="Search users" value={search}
            aria-label="Search users" onChange={e => setSearch(e.target.value)}
          />
          <div className="mff-table-wrap" style={TABLE_BOX}>
            <table className="mff-table mff-table-compact mff-table-sticky">
              <thead>
                <tr>{HEADINGS.map(heading)}{may && <th />}</tr>
              </thead>
              <tbody>
                {table.rows.map(u => (
                  <tr key={u.username}>
                    <td>{u.label}</td>
                    <td>{u.rockmakerUser}</td>
                    <td>{asDate(u.setAt) ? `${formatDateTime(asDate(u.setAt))} ${u.setBy}` : ''}</td>
                    {may && (
                      <td>
                        <button
                          type="button" className="mff-btn mff-btn-small" aria-label={`Edit the RockMaker user of ${u.label}`}
                          onClick={() => setEdit({ username: u.username, text: u.rockmakerUser })}
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.rows.length === 0 && <p className="mff-empty">No users.</p>}
          {editing && (
            <Dialog
              title={`RockMaker user of ${editing.label}`}
              onClose={resetEdit}
              actions={(
                <>
                  <button type="button" className="mff-btn" onClick={resetEdit}>Cancel</button>
                  <button
                    type="button" className="mff-btn mff-btn-primary"
                    disabled={busy !== null || edit.text.trim() === editing.rockmakerUser}
                    onClick={() => save(editing, edit.text.trim())}
                  >
                    Save
                  </button>
                </>
              )}
            >
              <div className="mff-field">
                <label className="mff-label">
                  RockMaker user
                  <input
                    type="text" className="mff-input mff-input-block" value={edit.text} maxLength={255}
                    placeholder={editing.username} autoFocus
                    onChange={e => setEdit({ username: editing.username, text: e.target.value })}
                  />
                </label>
              </div>
              <p className="mff-hint">Leave it empty to take the link away; the MFF user name is then used.</p>
            </Dialog>
          )}
        </>
      )}
    </div>
  );
}

export default UserMapTab;
