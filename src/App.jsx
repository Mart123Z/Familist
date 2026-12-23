import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from './lib/store.js';
import { configured } from './lib/firebase.js';
import { createProfile, forgetFamily } from './lib/actions.js';
import { auth } from './lib/firebase.js';
import { useAppSize } from './lib/size.js';
import { usePref, Toast } from './ui/common.jsx';
import { Tab, Plus } from './ui/icons.jsx';
import { Auth } from './screens/Auth.jsx';
import { Join } from './screens/Join.jsx';
import { Courses } from './screens/Courses.jsx';
import { Menus } from './screens/Menus.jsx';
import { Tasks } from './screens/Tasks.jsx';
import { Family } from './screens/Family.jsx';
import { Board } from './screens/Board.jsx';
import { InstallBanner } from './ui/InstallBanner.jsx';
import { useDesktop } from './ui/desk.jsx';
import { DriveBanner, DriveLayer } from './ui/Drive.jsx';
import { DesktopMain } from './screens/Desktop.jsx';

const TABS = [['courses', 'Courses'], ['menus', 'Repas'], ['tasks', 'Tâches'], ['board', 'Tableau'], ['family', 'Famille']];

function useTheme(theme) {
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || ((!theme || theme === 'auto') && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      const meta = document.querySelector('meta[name=theme-color]');
      if (meta) meta.content = dark ? '#121214' : '#f7f6f2';
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

export function App() {
  const s = useStore();
  const [later, setLater] = usePref('no-family', false);
  useTheme(s.profile && s.profile.theme);
  useAppSize(s.user && s.user.uid);

  // Premier passage d'un compte Google : on crée son profil.
  const creating = useRef(false);
  useEffect(() => {
    if (s.user && s.profileReady && !s.profile && !creating.current) {
      creating.current = true;
      createProfile(auth.currentUser).catch(() => {}).finally(() => { creating.current = false; });
    }
  }, [s.user, s.profileReady, s.profile]);

  if (!configured) {
    return (
      <div class="welcome">
        <h1>Familist n’est pas encore relié à Firebase</h1>
        <p class="intro">Ouvrez le fichier <b>src/config.js</b> et remplacez chaque « A_REMPLIR » par les valeurs de votre projet Firebase, comme expliqué dans docs/INSTALLATION.md.</p>
      </div>
    );
  }
  if (!s.ready || (s.user && (!s.profileReady || !s.profile))) return <div class="splash">{s.error || 'Chargement…'}</div>;
  if (!s.user) return <Auth />;
  const fid = s.profile.familyId;
  if (fid && !s.familyReady) return <div class="splash">{s.error || 'Chargement…'}</div>;
  const removed = fid && s.familyReady && !s.member;
  if (removed || (!fid && !later)) {
    return (
      <>
        <Join removed={removed} onLater={() => { setLater(true); if (removed) forgetFamily(); }} />
        <Toast />
      </>
    );
  }
  return <Shell onJoin={() => setLater(false)} />;
}

function Shell({ onJoin }) {
  const desk = useDesktop();
  return <>{desk ? <DesktopMain onJoin={onJoin} /> : <Main onJoin={onJoin} />}<DriveLayer /></>;
}

function Main({ onJoin }) {
  const s = useStore();
  const [tab, setTab] = usePref('tab', 'courses');
  const fab = useRef(null);
  const scroller = useRef();
  const hasFamily = !!s.member;
  const fabLabel = { courses: hasFamily ? 'Produit' : '', tasks: 'Tâche' }[tab];
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [tab]);

  const noFamily = (
    <div class="empty">
      Les courses, les repas et le tableau se partagent avec la famille.<br />
      <button type="button" class="btn" style="margin-top:14px" onClick={onJoin}>Rejoindre ou créer une famille</button>
    </div>
  );

  return (
    <div class="shell">
      <main class="scroll" ref={scroller}>
        {s.error && <div class="banner" role="alert">{s.error}</div>}
        <InstallBanner />
        {tab !== 'board' && <DriveBanner />}
        {tab === 'courses' && (hasFamily ? <Courses fabRef={fab} /> : <><h1 class="title">Courses</h1>{noFamily}</>)}
        {tab === 'menus' && (hasFamily ? <Menus /> : <><h1 class="title">Repas</h1>{noFamily}</>)}
        {tab === 'tasks' && <Tasks fabRef={fab} />}
        {tab === 'board' && (hasFamily ? <Board /> : <><h1 class="title">Tableau</h1>{noFamily}</>)}
        {tab === 'family' && <Family onJoin={onJoin} />}
      </main>
      {fabLabel && (
        <button type="button" class="fab" aria-label={'Ajouter : ' + fabLabel} onClick={() => fab.current && fab.current()}>
          <Plus />{fabLabel}
        </button>
      )}
      <nav class="tabs" aria-label="Sections">
        {TABS.map(([k, l]) => (
          <button type="button" key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>
            <Tab name={k} />{l}
          </button>
        ))}
      </nav>
      <Toast />
    </div>
  );
}
