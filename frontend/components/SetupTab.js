// The "Setup" tab, for facility staff: the desktop window's two setup pages and
// the RockMaker-user mapping (its server routes accept administrators only).
// The chosen page is kept per user (key crystaleye.setup.page).
import React from 'react';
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
  const page = PAGES.find(p => p.key === saved) || PAGES[0];
  const Page = page.component;
  return (
    <div>
      <div className={styles.pages}>
        {PAGES.map(p => (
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
