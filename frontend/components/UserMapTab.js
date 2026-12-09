// The "RockMaker users" page: which RockMaker
// (Formulatrix) user an MFF user is, for the people whose two names differ. A
// person is matched by user name first; a name typed here is used only when no
// RockMaker user has the MFF user name. CrystalEye's tools read the mapping, so
// a person sees only their own plates; no match means no plates.
//
// Kept per user: the search text, the table sorting and the unsaved texts (a
// draft, until saved or cleared).
import React, { useEffect, useMemo, useState } from 'react';
import usePageState from '../hooks/usePageState';
import { Tip } from './help';
import styles from '../styles/WindowWidgets.module.css';
import useCanWrite from './access';

const errorText = err => (err.response && err.response.data && err.response.data.error) || err.message;

// The time a name was set arrives as storage text (UTC, from the database, with
// or without a zone mark or a "T"). The column sorts and shows it as a real
// Date; text without a zone is UTC. Nothing or unreadable: null (sorts last).
export function asDate(value) {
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
const HEADINGS = [['user', 'MFF user'], ['rockmaker', 'RockMaker user'], ['setAt', 'Set']];

const isDraft = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.values(value).every(v => typeof v === 'string');
const unsortedRows = rows => ({ rows });

// "First Last (username)", as core's lists do.
const labelOf = u => (u.name ? `${u.name} (${u.username})` : u.username);

function UserMapTab({ coreApi }) {
  const { api } = coreApi;
  const may = useCanWrite(coreApi, 'rockmaker_users');
  const useRows = coreApi.useSortedRows || unsortedRows;
  const SortHeader = coreApi.ui && coreApi.ui.SortHeader;
  const formatDateTime = coreApi.dates ? coreApi.dates.formatDateTime : () => '';
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // the username being saved
  const [search, setSearch] = usePageState(coreApi, 'crystaleye.setup.userMap.search', '', v => typeof v === 'string');
  const [draft, setDraft, resetDraft] = usePageState(coreApi, 'crystaleye.setup.userMap.draft', {}, isDraft);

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
  const table = useRows(shown, COLUMNS, { rememberAs: 'crystaleye.setup.userMap.table', defaultSort: { column: 'user', direction: 'asc' } });

  // A text typed and not saved wins over the saved one; a draft for a user who
  // no longer exists is ignored.
  const textOf = u => (may && typeof draft[u.username] === 'string' ? draft[u.username] : u.rockmakerUser);
  const changed = u => textOf(u).trim() !== u.rockmakerUser;
  const edit = (u, text) => setDraft(d => {
    const next = { ...d };
    if (text.trim() === u.rockmakerUser) delete next[u.username]; else next[u.username] = text;
    return next;
  });

  async function save(u) {
    setBusy(u.username);
    setError('');
    try {
      const res = await api.put('/crystaleye/user-map', { username: u.username, rockmakerUser: textOf(u) });
      setUsers(list => list.map(x => (x.username === u.username
        ? { ...x, rockmakerUser: res.data.rockmakerUser, setBy: res.data.setBy, setAt: res.data.setAt } : x)));
      const next = { ...draft };
      delete next[u.username];
      if (Object.keys(next).length === 0) resetDraft(); else setDraft(next);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  const head = (column, label) => (column === 'rockmaker'
    ? <Tip coreApi={coreApi} tab="rockmaker_users" tipKey="rockmaker-user" anchor="rockmaker-users">{label}</Tip> : label);
  const heading = ([column, label]) => (SortHeader && table.toggle
    ? <SortHeader key={column} table={table} column={column} label={label}>{head(column, label)}</SortHeader>
    : <th key={column}>{head(column, label)}</th>);

  if (users === null && !error) return <p className={styles.loading}>Loading the users...</p>;
  return (
    <div>
      <p className={styles.note}>
        A person is matched to their RockMaker user by user name first. Fill in a RockMaker user only when the
        two names differ; a person with no match sees no plates.
      </p>
      {!may && <p className={styles.note}>You can see this page but not change it.</p>}
      {error && <p className={styles.error}>{error}</p>}
      {users !== null && (
        <>
          <input
            className={styles.search} type="search" placeholder="Search users" value={search}
            aria-label="Search users" onChange={e => setSearch(e.target.value)}
          />
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>{HEADINGS.map(heading)}</tr>
              </thead>
              <tbody>
                {table.rows.map(u => (
                  <tr key={u.username}>
                    <td>{u.label}</td>
                    <td>
                      <input
                        type="text" value={textOf(u)} maxLength={255} placeholder={u.username} disabled={!may}
                        aria-label={`RockMaker user of ${u.label}`} onChange={e => edit(u, e.target.value)}
                      />
                      {' '}
                      {may && <button type="button" disabled={!changed(u) || busy !== null} onClick={() => save(u)}>Save</button>}
                    </td>
                    <td>{asDate(u.setAt) ? `${formatDateTime(asDate(u.setAt))} ${u.setBy}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.rows.length === 0 && <p className={styles.empty}>No users.</p>}
        </>
      )}
    </div>
  );
}

export default UserMapTab;
