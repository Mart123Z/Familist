// Version ordinateur : menu à gauche, en-tête avec recherche, raccourcis clavier.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore, allTasks } from '../lib/store.js';
import { changeQty } from '../lib/actions.js';
import { getLists, tasksOf } from '../lib/lists.js';
import { parseYmd, dayName, shortDate } from '../lib/util.js';
import { usePref, Toast, Avatar, SyncStatus, Name } from '../ui/common.jsx';
import { Tab, Logo } from '../ui/icons.jsx';
import { InstallBanner } from '../ui/InstallBanner.jsx';
import { DriveBanner } from '../ui/Drive.jsx';
import { DeskCtx, DeskHead, FoldBtn } from '../ui/desk.jsx';
import { Courses, norm } from './Courses.jsx';
import { Menus, mealItems } from './Menus.jsx';
import { Tasks } from './Tasks.jsx';
import { Family } from './Family.jsx';
import { Board } from './Board.jsx';

const TABS = [['courses', 'Courses'], ['menus', 'Repas'], ['tasks', 'Tâches'], ['board', 'Tableau'], ['family', 'Famille']];
const typing = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

export function DesktopMain({ onJoin }) {
  const s = useStore();
  const [tab, setTab] = usePref('tab', 'courses');
  const [navShut, setNavShut] = usePref('nav-shut', false); // menu replié : icônes seules
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(null);
  const fab = useRef(null);
  const hasFamily = !!s.member;
  const newLabel = query ? '' : { courses: hasFamily ? 'Produit' : '', tasks: 'Tâche' }[tab];
  const onNew = () => fab.current && fab.current();
  const go = (k) => { setQuery(''); setTab(k); };

  useEffect(() => {
    const k = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('.scrim,.viewer')) return;
      if (e.key === '/') { e.preventDefault(); const el = document.getElementById('global-search'); if (el) el.focus(); }
      else if (e.key === 'n' || e.key === 'N') { if (newLabel) { e.preventDefault(); onNew(); } }
      else if (/^[1-5]$/.test(e.key)) go(TABS[Number(e.key) - 1][0]);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });

  const fam = getLists(s).find((l) => l.family);
  const counts = {
    courses: hasFamily ? s.items.filter((i) => i.q > 0 && !i.got && !i.miss).length : 0,
    tasks: fam ? tasksOf(fam, allTasks(s), s).filter((t) => !t.done && !t.archived).length : 0
  };
  const me = s.profile;
  const color = (s.member && s.member.color) || me.color;

  const noFamily = (title) => (
    <>
      <DeskHead title={title} />
      <div class="empty" style="max-width:560px">
        Les courses, les repas et le tableau se partagent avec la famille.<br />
        <button type="button" class="btn" style="margin-top:14px" onClick={onJoin}>Rejoindre ou créer une famille</button>
      </div>
    </>
  );

  return (
    <DeskCtx.Provider value={{ query, setQuery, newLabel, onNew }}>
      <div class={'deskshell' + (navShut ? ' navshut' : '')}>
        <aside class="sidebar">
          <div class="brand"><span class="logo xs" aria-hidden="true"><Logo size={22} /></span><span class="brandname">Familist</span>
            <FoldBtn kind="nav" what="le menu" shut={navShut} onClick={() => setNavShut(!navShut)} />
          </div>
          <nav class="sidenav" aria-label="Sections">
            {TABS.map(([k, l]) => (
              <button type="button" key={k} aria-current={tab === k && !query ? 'page' : undefined} onClick={() => go(k)}>
                <Tab name={k} /><span style="flex:1">{l}</span>{counts[k] ? <span class="cnt">{counts[k]}</span> : null}
              </button>
            ))}
          </nav>
          <div class="sidefoot">
            <div class="tip"><b>Raccourcis clavier</b>N : nouveau · / : chercher · 1 à 5 : changer d’onglet</div>
            <button type="button" class="me" onClick={() => go('family')}>
              <Avatar name={me.name} color={color} av={me.av} fr={me.fr} size="md" />
              <span style="flex:1;min-width:0;text-align:left"><b style="display:block"><Name p={me} /></b><SyncStatus /></span>
            </button>
          </div>
        </aside>
        <main class="deskmain">
          {s.error && <div class="banner" role="alert">{s.error}</div>}
          <InstallBanner />
          {tab !== 'board' && <DriveBanner />}
          {query ? <SearchResults query={query} onTask={(t) => { setFocus(t); go('tasks'); }} onMenus={() => go('menus')} /> : (
            <>
              {tab === 'courses' && (hasFamily ? <Courses fabRef={fab} /> : noFamily('Courses'))}
              {tab === 'menus' && (hasFamily ? <Menus /> : noFamily('Repas'))}
              {tab === 'tasks' && <Tasks fabRef={fab} focus={focus} onFocused={() => setFocus(null)} />}
              {tab === 'board' && (hasFamily ? <Board /> : noFamily('Tableau'))}
              {tab === 'family' && <Family onJoin={onJoin} />}
            </>
          )}
        </main>
        <Toast />
      </div>
    </DeskCtx.Provider>
  );
}

/** Résultats de « Chercher partout » : produits, tâches et repas. */
function SearchResults({ query, onTask, onMenus }) {
  const s = useStore();
  const q = norm(query.trim());
  const shop = Object.fromEntries(s.shops.map((x) => [x.id, x.name]));
  const items = q ? s.items.filter((i) => norm(i.n).includes(q)).slice(0, 30) : [];
  const lists = getLists(s);
  const tasks = q ? allTasks(s).filter((t) => !t.archived && (norm(t.t).includes(q) || norm(t.cat).includes(q) || norm(t.note).includes(q))).slice(0, 30) : [];
  const meals = q ? Object.entries(s.menus).flatMap(([d, m]) => ['m', 's'].map((k) => ({ d, k, text: mealItems(m, k).join(' · ') })).filter((x) => x.text && norm(x.text).includes(q)))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, 20) : [];
  const total = items.length + tasks.length + meals.length;

  return (
    <>
      <DeskHead title="Recherche" sub={total ? `${total} résultat${total > 1 ? 's' : ''} pour « ${query.trim()} »` : `Aucun résultat pour « ${query.trim()} »`} />
      <div class="results">
        {items.length > 0 && (
          <section class="section">
            <h2 class="cap">Produits · {items.length}</h2>
            <div class="card">
              {items.map((it) => (
                <div class={'catrow' + (it.q > 0 ? ' on' : '')} key={it.id}>
                  <span class="name" style="padding:12px 0">{it.n}<span class="small muted" style="display:block;font-weight:500">{shop[it.s] || ''}{it.r ? ' · ' + it.r : ''}</span></span>
                  {it.q > 0 ? (
                    <div class="stepper">
                      <button type="button" aria-label={'Moins de ' + it.n} onClick={() => changeQty(it, -1)}>−</button>
                      <b>{it.q}</b>
                      <button type="button" aria-label={'Plus de ' + it.n} onClick={() => changeQty(it, 1)}>+</button>
                    </div>
                  ) : <button type="button" class="plus" aria-label={'Ajouter ' + it.n + ' à la liste'} onClick={() => changeQty(it, 1)}>+</button>}
                </div>
              ))}
            </div>
          </section>
        )}
        {tasks.length > 0 && (
          <section class="section">
            <h2 class="cap">Tâches · {tasks.length}</h2>
            <div class="card">
              {tasks.map((t) => (
                <button type="button" class="row resrow" key={t.id} onClick={() => onTask(t)}>
                  <span class="name" style={t.done ? 'text-decoration:line-through;color:var(--muted)' : ''}>{t.t}</span>
                  <span class="small muted">{(lists.find((l) => l.id === t.list) || {}).name || (t.fam ? 'Famille' : 'Partagée')}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {meals.length > 0 && (
          <section class="section">
            <h2 class="cap">Menus · {meals.length}</h2>
            <div class="card">
              {meals.map((m) => {
                const d = parseYmd(m.d);
                return (
                  <button type="button" class="row resrow" key={m.d + m.k} onClick={onMenus}>
                    <span class="name">{m.text}</span>
                    <span class="small muted">{m.k === 'm' ? 'Midi' : 'Soir'} · {dayName(d)} {shortDate(d)}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
