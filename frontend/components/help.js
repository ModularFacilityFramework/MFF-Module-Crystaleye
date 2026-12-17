// Core's field tips (core v0.1.303), for this module's help pages
// (docs/help/crystaleye/, kept by mff-help-documentation). An older core has none: a tip's
// label is drawn as it is.
import React from 'react';

const MODULE = 'crystaleye';

// The tip `tipKey` of tips.md under "## <tab>". Without children, a small "i".
export function Tip({ coreApi, tab, tipKey, anchor, children }) {
  const HelpTip = coreApi.ui && coreApi.ui.HelpTip;
  if (!HelpTip) return children || null;
  return <HelpTip module={MODULE} tab={tab} tipKey={tipKey} anchor={anchor}>{children}</HelpTip>;
}
