// Core's help "?" and field tips (core v0.1.303), for this module's help pages
// (docs/help/crystaleye/, kept by mff-help-documentation). An older core has neither: no icon
// then, and a tip's label is drawn as it is.
import React from 'react';

const MODULE = 'crystaleye';

// A "?" next to a title: opens help page `page` at `anchor`.
export function Help({ coreApi, page, anchor, label }) {
  const HelpIcon = coreApi.ui && coreApi.ui.HelpIcon;
  return HelpIcon ? <HelpIcon module={MODULE} page={page} anchor={anchor} label={label} /> : null;
}

// The tip `tipKey` of tips.md under "## <tab>". Without children, a small "i".
export function Tip({ coreApi, tab, tipKey, anchor, children }) {
  const HelpTip = coreApi.ui && coreApi.ui.HelpTip;
  if (!HelpTip) return children || null;
  return <HelpTip module={MODULE} tab={tab} tipKey={tipKey} anchor={anchor}>{children}</HelpTip>;
}
