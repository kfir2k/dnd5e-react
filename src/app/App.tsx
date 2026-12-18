import { autorun } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Activity } from 'react';
import { ClassAmbience, RestVeil, Vignette } from '../components/ambience';
import { Dialogs } from '../components/dialogs';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SelectSheet, useTapTips } from '../components/selectSheet';
import { SuggestSheet } from '../components/suggest';
import { TABS } from '../data/classes-races';
import { BestiaryModal, BestiaryPage } from '../features/bestiary/BestiaryPage';
import { BuildPage } from '../features/build/BuildPage';
import { CharacterPage } from '../features/character/CharacterPage';
import { CombatOverlays, CombatPage } from '../features/combat/CombatPage';
import { DmScreen } from '../features/dm/DmScreen';
import { FeaturesPage } from '../features/features/FeaturesPage';
import { InventoryOverlays, InventoryPage } from '../features/inventory/InventoryPage';
import { LevelUp } from '../features/levelup/LevelUp';
import { MapModal } from '../features/map/MapModal';
import { NotesPage } from '../features/notes/NotesPage';
import { OverviewPage } from '../features/overview/OverviewPage';
import { PrintSheet } from '../features/print/PrintSheet';
import { CharSelect, SafetyBar, Settings } from '../features/roster/Roster';
import { SkillsPage } from '../features/skills/SkillsPage';
import { SpellPicker } from '../features/spells/SpellPicker';
import { SpellEditModal, SpellModal, SpellsPage } from '../features/spells/SpellsPage';
import { Wizard } from '../features/wizard/Wizard';
import { PartyDrawer } from '../party/PartyDrawer';
import { PartyPanel } from '../party/PartyPanel';
import { ROSTER } from '../store/roster';
import { ui } from '../store/ui';
import { Header } from './Header';
import { Tabs } from './Tabs';

const PAGES: Record<string, React.ComponentType> = {
  overview: OverviewPage,
  build: BuildPage,
  combat: CombatPage,
  skills: SkillsPage,
  spells: SpellsPage,
  inventory: InventoryPage,
  features: FeaturesPage,
  character: CharacterPage,
  notes: NotesPage,
  bestiary: BestiaryPage,
};

// Pages stay mounted once rendered: <Activity> keeps a hidden tab's state and prepares it in idle time, but tears its
// effects (listeners, observers) down until it is shown again.
const Pages = observer(() => (
  <main id="pages">
    {TABS.map(([id]) => {
      const Page = PAGES[id];
      const on = ui.tab === id;
      return (
        <section
          key={id}
          className={`tab-page${on ? ' active' : ''}`}
          role="tabpanel"
          id={`page-${id}`}
          aria-labelledby={`tab-${id}`}
        >
          <Activity mode={on ? 'visible' : 'hidden'}>
            {/* A different hero gets fresh fields: nothing half-typed carries over. */}
            <ErrorBoundary what="This tab" key={ROSTER.active}>
              <Page />
            </ErrorBoundary>
          </Activity>
        </section>
      );
    })}
  </main>
));

const WIDE_KEY = 'dnd5e-binder-wide-v1';
const TAB_KEY = 'dnd5e-binder-tab-v1';
/** UI-only preferences, each in its own key: never part of a sheet or an export. */
export function restoreView() {
  try {
    ui.wide = localStorage.getItem(WIDE_KEY) === '1';
    const t = localStorage.getItem(TAB_KEY);
    if (t && TABS.some(([id]) => id === t)) ui.tab = t;
  } catch {}
  autorun(() => {
    document.body.classList.toggle('wide-mode', ui.wide);
    try {
      localStorage.setItem(WIDE_KEY, ui.wide ? '1' : '0');
      localStorage.setItem(TAB_KEY, ui.tab);
    } catch {}
  });
}

/** The sheet and its windows. Put away (but kept) while the DM Screen is open, which takes the whole page. */
const SheetLayer = observer(({ children }: { children: React.ReactNode }) => (
  <Activity mode={ui.dm ? 'hidden' : 'visible'}>{children}</Activity>
));
const DmLayer = observer(() =>
  ui.dm ? (
    <ErrorBoundary what="The DM Screen">
      <DmScreen />
    </ErrorBoundary>
  ) : null,
);

export function App() {
  useTapTips();
  return (
    <>
      <SheetLayer>
        <ClassAmbience />
        <Header />
        <SafetyBar />
        <Tabs />
        <Pages />
        <ErrorBoundary what="A window">
          <CombatOverlays />
          <InventoryOverlays />
          <SpellModal />
          <SpellEditModal />
          <SpellPicker />
          <LevelUp />
          <MapModal />
          <BestiaryModal />
          <PartyPanel />
          <PartyDrawer />
          <PrintSheet />
          <RestVeil />
          <Vignette />
        </ErrorBoundary>
      </SheetLayer>
      <DmLayer />
      <ErrorBoundary what="A window">
        <CharSelect />
        <Wizard />
        <Settings />
        <SelectSheet />
        <SuggestSheet />
      </ErrorBoundary>
      <Dialogs />
    </>
  );
}
