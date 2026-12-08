// The "Setup" tab: the desktop window's two setup pages and the RockMaker-user
// mapping, each for those core's Access page gives its manifest page.
// The chosen page is kept per user (key crystaleye.setup.page).
import React from 'react';
import usePageState from '../hooks/usePageState';
import { Help } from './help';
import styles from '../styles/ScoringSetup.module.css';
import PlateLinksTab from './PlateLinksTab';
import ScoringSetup from './ScoringSetup';
import UserMapTab from './UserMapTab';
import manifest from '../../module.manifest.json';

const PAGES = [
  { key: 'links', label: 'Plate links', access: 'setup', help: 'plate-links', component: PlateLinksTab },
  { key: 'scoring', label: 'Scoring', access: 'setup', help: 'scoring', component: ScoringSetup },
  { key: 'users', label: 'RockMaker users', access: 'rockmaker_users', help: 'rockmaker-users', component: UserMapTab }
];

function SetupTab(props) {
  const [saved, setPage] = usePageState(props.coreApi, 'crystaleye.setup.page', 'links', PAGES.map(p => p.key));
  const { loading, pages: allowed } = props.coreApi.useModuleAccess(manifest.id);
  if (loading) return <p className={styles.loading}>Loading...</p>;
  const pages = PAGES.filter(p => allowed === null || allowed.includes(p.access));
  const page = pages.find(p => p.key === saved) || pages[0];
  if (!page) return null;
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
