import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { dailySnapshot, getMeta, setMeta } from './data/store';
import { useI18n } from './i18n';
import { Goals } from './screens/Goals';
import { Intro } from './screens/Intro';
import { Lists } from './screens/Lists';
import { Memoir } from './screens/Memoir';
import { More } from './screens/More';
import { Plan } from './screens/Plan';
import { loadPin, RELOCK_AFTER_MS } from './domain/pin';
import { useData } from './ui/data';
import { PinLock } from './ui/Pin';
import { ScreenGuard } from './ui/ErrorScreen';
import { IconGoals, IconLists, IconMemoir, IconMore, IconPlan } from './ui/icons';

const TABS = ['goals', 'plan', 'lists', 'memoir', 'more'] as const;
type Tab = (typeof TABS)[number];
const icons = { goals: IconGoals, plan: IconPlan, lists: IconLists, memoir: IconMemoir, more: IconMore };

function tabFromHash(): Tab {
  const h = location.hash.replace('#/', '') as Tab;
  return TABS.includes(h) ? h : 'plan';
}

export default function App() {
  const { t } = useI18n();
  const data = useData();
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const introSeen = useLiveQuery(() => getMeta<boolean>('introSeen').then((v) => v ?? false), []);
  const [showIntro, setShowIntro] = useState(false);
  const [locked, setLocked] = useState(() => loadPin() !== null);
  const unlock = useCallback(() => setLocked(false), []);

  // Lock again when the app comes back after more than a minute away.
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else {
        if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS && loadPin()) setLocked(true);
        // iOS resumes the app instead of restarting it: take the day's copy on return too.
        void dailySnapshot();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    void dailySnapshot();
    // Ask the browser not to clear our data when space runs low.
    void navigator.storage?.persist?.();
  }, []);

  const go = (next: Tab) => {
    history.replaceState(null, '', `#/${next}`);
    setTab(next);
    // A tab opens at its top, not where the last tab was scrolled.
    window.scrollTo(0, 0);
  };

  if (locked) return <PinLock onUnlock={unlock} />;

  if (!data.loaded || introSeen === undefined) return <div className="app loading" />;

  if (!introSeen || showIntro) {
    return (
      <Intro
        onDone={() => {
          void setMeta('introSeen', true);
          setShowIntro(false);
        }}
      />
    );
  }

  return (
    <div className="app">
      <ScreenGuard key={tab}>
        {tab === 'goals' && <Goals data={data} />}
        {tab === 'plan' && <Plan data={data} />}
        {tab === 'lists' && <Lists data={data} />}
        {tab === 'memoir' && <Memoir data={data} />}
        {tab === 'more' && <More data={data} onShowIntro={() => setShowIntro(true)} />}
      </ScreenGuard>
      <nav className="tabbar" aria-label="Sections">
        {TABS.map((id) => {
          const Icon = icons[id];
          return (
            <button key={id} type="button" className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
              <Icon />
              <span>{t.tabs[id]}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
