// Module entry point. mff-core's auto-loader (App_frontend/src/core/moduleLoader.js)
// finds this file and calls register(coreApi) once at app startup - see
// docs/MFF-Core_module-core-api.md for the full coreApi contract. This file is the ONLY place
// this module's frontend talks to core.
//
// registerDashboardTab and registerMenuPage are independent, not exclusive -
// a module may use either or both:
//   - registerDashboardTab: embeds as an extra tab inside the existing
//     Dashboard tab bar. Good for something small/contextual.
//   - registerMenuPage: gets its own standalone page, reached via a button in
//     the left-hand sidebar and its own route. Good for a module with enough
//     of its own UI to deserve a full page.
// This template registers both, pointed at the same Dashboard component
// (see frontend/components/Dashboard.js - the module's own tab bar,
// styled per docs/MFF-Core_module-ui-guide.md), so both wiring paths are exercised.
// Delete whichever this module doesn't need.
import Dashboard from './components/Dashboard';
import HeatLegend from './components/screen/HeatLegend';
import PlateMapWidget from './components/screen/PlateMapWidget';
import manifest from '../module.manifest.json';

export function register(coreApi) {
  // The custom widgets of CrystalEye's generated screens (core v0.1.280 or
  // later; an older core has no screens).
  if (coreApi.screens) {
    coreApi.screens.registerWidget(manifest.id, 'PlateMapWidget', PlateMapWidget);
    coreApi.screens.registerWidget(manifest.id, 'HeatLegend', HeatLegend);
  }

  coreApi.registerDashboardTab(manifest.id, {
    key: manifest.id,
    label: manifest.label,
    component: () => <Dashboard coreApi={coreApi} />,
    // Core v0.1.275: the menu entry's icon, and a viewer page like Moorhen's: no
    // padding, Focus mode on. An older core ignores these.
    icon: 'CE',
    focus: true,
    viewer: true
  });

  coreApi.registerMenuPage(manifest.id, {
    key: manifest.id,
    label: manifest.label,
    path: `/${manifest.id}`,
    component: () => <Dashboard coreApi={coreApi} />,
    icon: 'CE',
    focus: true,
    viewer: true
    // No underModule: "parent": "mx" in module.manifest.json (core v0.1.283)
    // puts this module's entries inside MX's page and under MX in the menu.
  });
}
