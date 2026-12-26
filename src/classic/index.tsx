import type { Design } from '../app/App';
import { CombatPage } from './CombatPage';
import { Header } from './Header';
import { OverviewPage } from './OverviewPage';
import { EdgePanels } from './states';
import { Tabs } from './Tabs';
import '../styles/classic/styles.css';
import '../styles/classic/immersive.css';
import '../styles/classic/dm.css';
import '../styles/classic/live-map.css';
import '../styles/print.css';

// The binder as it looked before the redesign: its own stylesheets, header, tab strip, Combat and Overview. Everything
// else is shared with the new design; where a shared page says something differently it asks pick() (app/look.ts).
// Fetched only by a device that has switched back to it.
export const design: Design = {
  Frame: ({ notice, pages }) => (
    <>
      <Header />
      {notice}
      <Tabs />
      {pages}
    </>
  ),
  OverviewPage,
  CombatPage,
  Windows: EdgePanels,
};
