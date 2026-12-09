// This module's top-level content - the component actually passed to
// registerDashboardTab/registerMenuPage in frontend/index.js. Renders inside
// core's own Dashboard content wrapper (registerDashboardTab case) or inside
// the persistent shell (registerMenuPage case) - either way core already
// applies the outer page padding (8 px), so this component starts directly with
// its own content, no full-page wrapper, padding or page heading of its own.
//
// The page is CrystalEye's own window, drawn by core from the program's Qt
// screens (ScreenHost, manifest nucleoScreens): the same layout and controls as
// the desktop program. The one page of this module's own is "RockMaker users"
// (the desktop program has none); the tab row shows only when a user has both.
// Who gets which is set on core's Access page, for the pages
// module.manifest.json declares: a new tab needs one.
import React from 'react';
import SentEmailsTab from './SentEmailsTab';
import SetupTab from './SetupTab';
import UserMapTab from './UserMapTab';
import usePageState from '../hooks/usePageState';
import styles from '../styles/Dashboard.module.css';
import manifest from '../../module.manifest.json';

// `pages`: the tab shows when the user has any of these of the manifest's pages.
const TABS = [
  { key: 'screens', label: 'CrystalEye', pages: ['plates'], screen: true },
  { key: 'users', label: 'RockMaker users', pages: ['rockmaker_users'], component: UserMapTab },
  { key: 'emails', label: 'Sent e-mails', pages: ['sent_emails'], component: SentEmailsTab },
  { key: 'setup', label: 'Setup', pages: ['setup'], component: SetupTab }
];

// Core's own-page slot (registerMenuPage) is a flex row beside the sidebar: take
// the full width, as inside the Dashboard tab, and allow shrinking (minWidth).
// The page is a viewer (no padding from core): fill the height.
const rootStyle = { width: '100%', minWidth: 0, height: '100%', display: 'flex', flexDirection: 'column' };
const contentStyle = { flex: 1, minHeight: 0, overflow: 'auto' };
const screenStyle = { flex: 1, minHeight: 0, overflow: 'hidden' };

const loadingStyle = { textAlign: 'center', padding: '20px' };
const noticeStyle = { padding: '20px' };

function Dashboard({ coreApi }) {
  // pages: the manifest's pages this user has; null when core knows of none.
  const { loading, pages } = coreApi.useModuleAccess(manifest.id);
  // The selected tab survives leaving the page and reloads, per user. A saved
  // tab that is gone or no longer visible falls back to the first one.
  const [activeTab, setActiveTab] = usePageState(coreApi, 'crystaleye.dashboard.activeTab', null, v => v === null || typeof v === 'string');

  if (loading) return <div style={loadingStyle}>Loading...</div>;

  const ScreenHost = coreApi.ui && coreApi.ui.ScreenHost;
  const visibleTabs = TABS.filter(tab => (!tab.screen || ScreenHost)
    && (pages === null || tab.pages.some(page => pages.includes(page))));

  const currentTab = visibleTabs.find(t => t.key === activeTab) || visibleTabs[0];
  if (!currentTab) {
    return (
      <div style={noticeStyle}>
        {pages !== null && pages.includes('plates') && !ScreenHost
          ? "CrystalEye's window needs a newer core (v0.1.280 or later)."
          : "You don't have access to any tab in this module."}
      </div>
    );
  }
  const ActiveComponent = currentTab.component;

  return (
    <div style={rootStyle}>
      {visibleTabs.length > 1 && (
        <div className={styles.tabBar}>
          {visibleTabs.map(tab => (
            <button
              key={tab.key}
              type="button"
              className={tab.key === currentTab.key ? `${styles.tab} ${styles.tabActive}` : styles.tab}
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {currentTab.screen ? (
        <div style={screenStyle}>
          <ScreenHost module={manifest.id} app="crystaleye" screen="mainwindow" />
        </div>
      ) : (
        <div style={contentStyle}>
          <ActiveComponent coreApi={coreApi} />
        </div>
      )}
    </div>
  );
}

export default Dashboard;
