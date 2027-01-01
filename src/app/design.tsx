import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-400-italic.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-800.css';
import '@fontsource/alegreya-sans/latin-ext-400.css';
import '@fontsource/alegreya-sans/latin-ext-700.css';
import '@fontsource-variable/grenze-gotisch';
import { observer } from 'mobx-react-lite';
import { Atmosphere } from '../components/atmosphere';
import { Scenery } from '../components/scenery';
import { Spectacle } from '../components/spectacle';
import { CombatPage } from '../features/combat/CombatPage';
import { OverviewPage } from '../features/overview/OverviewPage';
import { ui } from '../store/ui';
import type { Design } from './App';
import { Finder } from './Finder';
import { Header } from './Header';
import { Keypad } from './Keypad';
import { Tabs } from './Tabs';
import '../styles/themes.css';
import '../styles/styles.css';
import '../styles/immersive.css';
import '../styles/redesign.css';
import '../styles/overview.css';
import '../styles/skills.css';
import '../styles/battle.css';
import '../styles/deck.css';
import '../styles/shell.css';
import '../styles/scenery.css';
import '../styles/spectacle.css';
import '../styles/depth.css';
import '../styles/dm.css';
import '../styles/live-map.css';
import '../styles/print.css';

/** The binder's own design. The one before it is src/classic. */
export const design: Design = {
  Frame: observer(({ notice, pages }) => (
    <div className={`shell${ui.wide ? ' slim' : ''}`}>
      <Tabs />
      <Header />
      {notice}
      {pages}
    </div>
  )),
  OverviewPage,
  CombatPage,
  Windows: () => (
    <>
      <Scenery />
      <Atmosphere />
      <Spectacle />
      <Keypad />
      <Finder />
    </>
  ),
};
