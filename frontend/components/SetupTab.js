// The "Setup" tab, for facility staff: the desktop window's two setup pages and
// the RockMaker-user mapping (shown only to those its server routes accept).
// The chosen page is kept per user (key crystaleye.setup.page).
import React, { useEffect, useState } from 'react';
import usePageState from '../hooks/usePageState';
import { Help } from './help';
import styles from '../styles/ScoringSetup.module.css';
import PlateLinksTab from './PlateLinksTab';
import ScoringSetup from './ScoringSetup';
import UserMapTab from './UserMapTab';

const PAGES = [
  { key: 'links', label: 'Plate links', help: 'plate-links', component: PlateLinksTab },
  { key: 'scoring', label: 'Scoring', help: 'scoring', component: ScoringSetup },
  { key: 'users', label: 'RockMaker users', help: 'rockmaker-users', component: UserMapTab }
];

function SetupTab(props) {
  const [saved, setPage] = usePageState(props.coreApi, 'crystaleye.setup.page', 'links', PAGES.map(p => p.key));
  // The server's answer to "may I use the RockMaker users page?"; null until known.
  const [mayMap, setMayMap] = useState(null);
  const { api } = props.coreApi;
  useEffect(() => {
    api.get('/crystaleye/user-map/can-edit').then(() => setMayMap(true)).catch(() => setMayMap(false));
  }, [api]);
  const pages = PAGES.filter(p => p.key !== 'users' || mayMap);
  // Do not flash another page while a saved choice is still being checked.
  if (mayMap === null && saved === 'users') return <p className={styles.loading}>Loading...</p>;
  const page = pages.find(p => p.key === saved) || pages[0];
  const Page = page.component;
  return (
    <div>
      <div className={styles.pages}>
        {pages.map(p => (
          <button
            key={p.key} type="button" aria-pressed={p.key === page.key}
            className={p.key === page.key ? styles.pageChosen : styles.page}
            onClick={() => setPage(p.key)}
          >
            {p.label}
          </button>
        ))}
        <Help coreApi={props.coreApi} page="setup" anchor={page.help} label={page.label} />
      </div>
      <Page {...props} />
    </div>
  );
}

export default SetupTab;
