import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore, allTasks, trashedTasks } from '../lib/store.js';
import { toggleTask, trashTask, restoreTask, purgeTasks, setArchived, addList, updateList, deleteList, saveTask, patchTask } from '../lib/actions.js';
import { startSort, moved } from '../ui/dragsort.js';
import { getLists, listTitle, tasksOf, isDefaultList, canEdit, listColor, LIST_COLORS } from '../lib/lists.js';
import { dueInfo, plural } from '../lib/util.js';
import { CheckBtn, Avatar, usePref, Prompt, Confirm, Sheet, toast } from '../ui/common.jsx';
import { Lock, Grip, Down } from '../ui/icons.jsx';
import { TaskSheet } from './TaskSheet.jsx';
import { SwipeRow } from '../ui/swipe.jsx';
import { useDesktop, useWide, tapWord, DeskHead, FoldBtn } from '../ui/desk.jsx';

export function Tasks({ fabRef, focus, onFocused }) {
  const s = useStore();
  const lists = getLists(s);
  const [lid, setLid] = usePref('tasks-list', 'fam');
  const [sort, setSort] = usePref('tasks-order', 'cat');
  const [inCat, setInCat] = usePref('tasks-incat', 'man'); // dans une catégorie : 'man' (ordre à la main) ou 'due' (échéance)
  const [showDone, setShowDone] = usePref('tasks-showdone', true);
  const [sideShut, setSideShut] = usePref('tasks-side-shut', false); // colonne des listes repliée (ordinateur)
  // Catégories repliées (« liste|catégorie »), retenues sur l'appareil, comme les rayons des Courses.
  const [folded, setFolded] = usePref('tasks-folded', []);
  const [extraCats, setExtraCats] = useState([]);
  const [catEdit, setCatEdit] = useState(null); // catégorie dont on ouvre le menu
  const [catRen, setCatRen] = useState(null);
  const [catDel, setCatDel] = useState(null); // { name, withTasks } en attente de confirmation
  const [arr, setArrange] = useState(false);
  const [newCat, setNewCat] = useState(false);
  const quickRef = useRef(null);
  const [arch, setArch] = useState(false);
  const [bin, setBin] = useState(false);
  const [purge, setPurge] = useState(false);
  const [open, setOpen] = useState(null);
  const [newList, setNewList] = useState(false);
  const [editList, setEditList] = useState(false);
  const desk = useDesktop();
  const wide = useWide();
  // Ouvrir une tâche trouvée par la recherche (version ordinateur).
  useEffect(() => {
    if (!focus) return;
    const ls = getLists(s);
    const target = focus.fam ? focus.list : (focus.owner === s.user.uid ? focus.list : (ls.find((l) => l.family) || {}).id);
    if (target && ls.some((l) => l.id === target)) setLid(target);
    setArch(!!focus.archived);
    setOpen(focus);
    onFocused();
  }, [focus]);

  const list = lists.find((l) => l.id === lid) || lists[0];
  const tasks = allTasks(s);
  const pool = tasksOf(list, tasks, s);
  // Toute catégorie utilisée par une tâche est gardée dans la liste, pour ne pas disparaître quand elle se vide.
  const usedCats = [...new Set(pool.filter((t) => t.cat).map((t) => t.cat))];
  const missingCats = usedCats.filter((c) => !(list.cats || []).includes(c));
  useEffect(() => {
    if (missingCats.length) updateList(list, { cats: [...(list.cats || []), ...missingCats] }).catch(() => {});
  }, [list.id, missingCats.join('\n')]);
  const uid = s.user.uid;
  const people = Object.fromEntries(s.members.map((m) => [m.id, m]));
  const perso = !list.family;
  const sortKey = perso && sort === 'who' ? 'due' : sort;
  const catDue = sortKey === 'cat' && inCat === 'due';
  const foldKey = (c) => list.id + '|' + c;
  const fold = (k) => setFolded(folded.includes(k) ? folded.filter((x) => x !== k) : [...folded, k]);
  const arrange = arr && sortKey === 'cat' && !catDue;

  // « + » : saisie rapide, comme « Nouveau rappel » dans Rappels.
  fabRef.current = () => {
    // Focus immédiat : sur iPhone, le clavier ne s'ouvre que si le focus a lieu pendant le toucher.
    const go = () => { const el = quickRef.current; if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
    if (arch) { setArch(false); setTimeout(go, 0); } else go();
  };

  const active = pool.filter((t) => !t.archived);
  const openT = active.filter((t) => !t.done);
  const done = active.filter((t) => t.done);
  const archived = pool.filter((t) => t.archived);
  const trashed = tasksOf(list, trashedTasks(s), s);
  const binnable = trashed.filter((t) => canEdit(t, s));
  // Comme dans Rappels : une tâche cochée reste à sa place, grisée, jusqu'à ce qu'on l'archive.
  const shown = showDone ? active : openT;

  // Porteur affiché : la personne assignée (liste famille) ou l'auteur (tâche partagée).
  const holder = (t) => (t.fam ? t.who : t.owner);
  const holderOf = (t) => {
    const id = holder(t);
    if (!id) return null;
    const m = people[id];
    return { name: m ? m.name : t.owner === id ? t.ownerName : '?', color: m ? m.color : '#66666b', av: m && m.av };
  };
  const key = (t) => {
    if (sortKey === 'cat') return t.cat ? [t.cat, 1] : ['', 0];
    if (sortKey === 'who') {
      const h = holderOf(t);
      return h ? [h.name, 0] : ['Sans porteur', 1];
    }
    const d = dueInfo(t);
    return [d[3], d[4]];
  };
  const G = {};
  if (sortKey === 'cat') {
    G[''] = { o: 0, a: [] };
    // Les catégories restent même vides : elles sont gardées dans la liste (list.cats).
    [...(list.cats || []), ...extraCats].forEach((c) => { if (c) G[c] = { o: 1, a: [] }; });
  }
  shown.forEach((t) => {
    const [k, o] = key(t);
    (G[k] = G[k] || { o, a: [] }).a.push(t);
  });
  // Tri par catégorie : ordre manuel (poignée ≡), ou échéance si on l'a choisi. Autres tris : par date.
  const manual = (t) => (t.ord != null ? t.ord : t.createdAt || 0);
  const catRank = (c) => { const i = (list.cats || []).indexOf(c); return i < 0 ? 1e6 : i; };
  const byOrder = sortKey === 'cat' && !catDue ? (a, b) => manual(a) - manual(b) : (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '').localeCompare(b.time || '') || (a.createdAt || 0) - (b.createdAt || 0);
  const groups = Object.keys(G).sort((a, b) => G[a].o - G[b].o || (sortKey === 'cat' ? catRank(a) - catRank(b) : 0) || a.localeCompare(b, 'fr')).map((k) => ({
    name: k,
    tasks: G[k].a.sort(byOrder),
    open: G[k].a.filter((t) => !t.done).length
  }));

  /* ---------- Réorganiser au doigt ---------- */
  const grip = (what, group, onDrop) => (
    <span class="grip" role="button" aria-label={'Déplacer ' + what} title="Glisser pour déplacer"
      onPointerDown={(e) => startSort(e, group, onDrop, group === 'c' ? 'sort-cats' : '')}><Grip /></span>
  );
  // Une tâche lâchée sur une autre prend sa catégorie et sa place.
  const dropTask = (from, to) => {
    const ids = [...document.querySelectorAll('[data-sortrow="t"]')].map((el) => el.dataset.id);
    const it = pool.find((x) => x.id === ids[from]);
    const tgt = pool.find((x) => x.id === ids[to]);
    if (!it || !tgt) return;
    if (!canEdit(it, s)) { toast(`Cette tâche appartient à ${it.ownerName || 'quelqu’un d’autre'} : elle ne peut pas être déplacée.`); return; }
    const cat = tgt.cat || '';
    const block = shown.filter((x) => (x.cat || '') === cat && x.id !== it.id).sort((a, b) => manual(a) - manual(b));
    block.splice(block.indexOf(tgt) + (to > from ? 1 : 0), 0, it);
    const base = Math.min(...block.map(manual));
    block.forEach((x, k) => {
      if (x === it) patchTask(x, { cat, ord: base + k });
      else if (manual(x) !== base + k && canEdit(x, s)) patchTask(x, { ord: base + k });
    });
  };
  const dropCat = (from, to) => {
    const names = [...document.querySelectorAll('[data-sortrow="c"]')].map((el) => el.dataset.cat);
    updateList(list, { cats: moved(names, from, to) });
  };

  const toggle = (t) => {
    if (!canEdit(t, s)) { toast(`Cette tâche appartient à ${t.ownerName || 'quelqu’un d’autre'} : vous pouvez la commenter.`); return; }
    toggleTask(t);
  };

  const badge = (t) => {
    if (!t.shared || t.fam) return '';
    if (perso) return 'Partagée avec la famille';
    const ln = (getLists({ ...s, member: null }).find((l) => l.id === t.list) || {}).name;
    return t.owner === uid ? 'Partagée par vous' + (ln ? ' · ' + ln : '') : 'Partagée par ' + (t.ownerName || '?');
  };

  const row = (t) => {
    const d = dueInfo(t);
    const h = !perso && holderOf(t);
    const subsDone = (t.subs || []).filter((x) => x.done).length;
    const nc = (t.comments || []).length;
    const b = badge(t);
    return (
      <SwipeRow key={t.id} label={'« ' + t.t + ' »'} disabled={arrange || !canEdit(t, s)} onDelete={() => { trashTask(t); toast('Tâche mise à la corbeille'); }}>
        <div class={'task' + (t.done ? ' done' : '') + (desk && open && open.id === t.id ? ' sel' : '')}
          data-id={t.id} data-sortrow={arrange ? 't' : undefined}>
          {arrange && grip('« ' + t.t + ' »', 't', dropTask)}
          <CheckBtn on={t.done} label={t.done ? 'Remettre « ' + t.t + ' » à faire' : 'Marquer « ' + t.t + ' » comme faite'} onClick={() => toggle(t)} />
          <button type="button" class="body" onClick={() => setOpen(t)}>
            <div class="t">{t.t}</div>
            <div class="meta">
              {t.due && <span style={t.done ? null : { color: d[1], fontWeight: d[2] }}>{d[0]}</span>}
              {t.cat && sortKey !== 'cat' && <span>{t.cat}</span>}
              {(t.subs || []).length > 0 && <span>{subsDone}/{t.subs.length} étapes</span>}
              {nc > 0 && <span>{plural(nc, 'commentaire')}</span>}
            </div>
            {b && <span class="badge" style="margin-top:6px;padding:3px 8px">{b}</span>}
          </button>
          {h && <Avatar name={h.name} color={h.color} av={h.av} fr={h.fr} />}
        </div>
      </SwipeRow>
    );
  };

  const dialogs = (
    <>
      {newList && (
        <NewList hasFamily={!!s.member} onClose={() => setNewList(false)} onCreate={async (name, fam, color) => {
          setNewList(false);
          try { setLid(await addList(name, fam, color)); } catch (e) { toast('Impossible de créer la liste.'); }
        }} />
      )}
      {editList && <EditList list={list} tasks={pool} onClose={() => setEditList(false)} onDeleted={() => setLid(lists[0].id)} />}
    </>
  );

  const subLine = (
    <>
      {plural(openT.length, 'tâche')} à faire
      {' · '}<button type="button" class="link" style="padding:0;font-size:15px" onClick={() => setEditList(true)}>Modifier la liste</button>
    </>
  );

  const arrBtn = active.length > 0 && (
    <button type="button" class={arrange ? 'btn small arrdone' : 'arrbtn'} aria-label={arrange ? 'Terminé' : 'Réorganiser'} title="Réorganiser" aria-pressed={arrange ? 'true' : 'false'}
      onClick={() => { setSort('cat'); setInCat('man'); setArrange(!arrange); }}>
      {arrange ? 'Terminé' : <><Grip /><span class="arrlbl">Réorganiser</span></>}
    </button>
  );
  const sortOpts = [['cat', 'Catégorie'], ['due', 'Date'], ['who', 'Personne']].filter(([k]) => !(perso && k === 'who'));
  // Second choix, seulement par catégorie : l'ordre des tâches à l'intérieur de chacune.
  const inCatOpts = [['man', 'Mon ordre'], ['due', 'Échéance']];
  const pickInCat = (k) => { setInCat(k); if (k === 'due') setArrange(false); };
  // Ligne « Dans chaque catégorie », sous « Trier par » (téléphone et iPad ; sur ordinateur, dans la colonne des listes).
  const inCatRow = sortKey === 'cat' && (
    <div class="sorts incat" role="group" aria-label="Ordre dans chaque catégorie">
      <span>Dans chaque catégorie</span>
      {inCatOpts.map(([k, l]) => (
        <button type="button" key={k} aria-pressed={inCat === k ? 'true' : 'false'} onClick={() => pickInCat(k)}>{l}</button>
      ))}
    </div>
  );
  const sortBtns = sortOpts.map(([k, l]) => (
    <button type="button" key={k} class="sortbtn" aria-pressed={sortKey === k ? 'true' : 'false'} onClick={() => setSort(k)}>{l}</button>
  ));
  const countOf = (l) => tasksOf(l, tasks, s).filter((t) => !t.done && !t.archived).length;
  const pickList = (id) => { setLid(id); setArch(false); setBin(false); setExtraCats([]); if (desk) setOpen(null); };

  const quick = (cat, ref, ph) => <QuickAdd list={list} cat={cat} inputRef={ref} placeholder={ph} />;
  const tasksView = (
    <>
        {bin ? (
          <section class="section">
            <button type="button" class="capbtn" onClick={() => setBin(false)}><span>Corbeille · {trashed.length}</span><span>Fermer</span></button>
            <div class="card">
              {!trashed.length && <div class="row muted">La corbeille est vide.</div>}
              {trashed.map((t) => (
                <div class="row short" key={t.id}>
                  <span class="name" style="color:var(--muted)">{t.t}</span>
                  {canEdit(t, s) && <button type="button" class="link" onClick={() => { restoreTask(t); toast('Tâche restaurée'); }}>Restaurer</button>}
                </div>
              ))}
            </div>
            {binnable.length > 0 && <button type="button" class="link danger-text" style="align-self:flex-start;padding:6px 4px" onClick={() => setPurge(true)}>Vider la corbeille</button>}
            {purge && (
              <Confirm text={`Supprimer définitivement ${binnable.length > 1 ? 'ces ' + binnable.length + ' tâches' : 'cette tâche'} ? On ne pourra plus les récupérer.`} action="Tout supprimer"
                onNo={() => setPurge(false)} onYes={() => { setPurge(false); purgeTasks(binnable); toast('Corbeille vidée'); }} />
            )}
          </section>
        ) : arch ? (
          <section class="section">
            <button type="button" class="capbtn" onClick={() => setArch(false)}><span>Archives · {archived.length}</span><span>Fermer</span></button>
            <div class="card">
              {!archived.length && <div class="row muted">Aucune tâche archivée.</div>}
              {archived.map((t) => (
                <div class="row short" key={t.id}>
                  <button type="button" class="name struck" style="text-decoration:line-through" onClick={() => setOpen(t)}>{t.t}</button>
                  {canEdit(t, s) && <button type="button" class="link" onClick={() => setArchived([t], false)}>Restaurer</button>}
                </div>
              ))}
            </div>
          </section>
        ) : (
          <>
            {!active.length && !extraCats.length && <div class="empty">Rien à faire ici. Touchez « Nouvelle tâche » pour en ajouter une.</div>}
            {desk && active.length > 0 && (
              <div class="arrbar taskbar">
                {/* Sur iPad, le tri est ici, à gauche de « Réorganiser » ; sur ordinateur, dans la colonne des listes. */}
                <div class="sortrow" role="group" aria-label="Trier par">{sortBtns}</div>
                <span class="small muted arrhint">{arrange ? 'Faites glisser avec la poignée ≡ à gauche.' : ''}</span>{arrBtn}
              </div>
            )}
            {desk && active.length > 0 && inCatRow}
            {!desk && arrange && <div class="small muted" style="margin:-6px 2px">Faites glisser avec la poignée ≡ à gauche.</div>}
            {groups.filter((g) => g.name || sortKey === 'cat').map((g) => {
              const shut = sortKey === 'cat' && !!g.name && folded.includes(foldKey(g.name));
              return (
              <section class="section rem" key={g.name || '-'} data-cat={g.name} data-sortrow={arrange && g.name ? 'c' : undefined}>
                {g.name && (
                  <h2 class={'remh' + (g.name === 'En retard' ? ' danger' : '')}>
                    {arrange && grip('la catégorie ' + g.name, 'c', dropCat)}
                    {sortKey === 'cat' ? (
                      <button type="button" class={'cattog' + (shut ? ' shut' : '')} aria-expanded={shut ? 'false' : 'true'} onClick={() => fold(foldKey(g.name))}>
                        <Down class="raychev" /><span>{g.name}</span>{g.open > 0 && <span class="n">{g.open}</span>}
                      </button>
                    ) : <><span>{g.name}</span>{g.open > 0 && <span class="n">{g.open}</span>}</>}
                    {sortKey === 'cat' && !arrange && (
                      <button type="button" class="catmore" aria-label={'Modifier la catégorie ' + g.name} onClick={() => setCatEdit(g.name)}>•••</button>
                    )}
                  </h2>
                )}
                {!shut && (
                  <div class="card">
                    {g.tasks.map(row)}
                    {sortKey === 'cat' && !arrange && quick(g.name, g.name ? null : quickRef, g.name ? 'Ajouter à ' + g.name : 'Nouvelle tâche')}
                  </div>
                )}
              </section>
              );
            })}
            {sortKey === 'cat' ? (
              <button type="button" class="link addcat" onClick={() => setNewCat(true)}>+ Nouvelle catégorie</button>
            ) : (
              <section class="section rem"><div class="card">{quick('', quickRef, 'Nouvelle tâche')}</div></section>
            )}
            <div class="donebar">
              <span>{plural(done.length, 'terminée')}</span>
              {done.length > 0 && <button type="button" class="link" onClick={() => setShowDone(!showDone)}>{showDone ? 'Masquer' : 'Afficher'}</button>}
              {done.length > 0 && (
                <button type="button" class="link" disabled={!done.some((t) => canEdit(t, s))}
                  onClick={() => setArchived(done.filter((t) => canEdit(t, s)), true)}>Archiver</button>
              )}
              <button type="button" class="link" onClick={() => setArch(true)}>Archives</button>
              <button type="button" class="link" onClick={() => setBin(true)}>Corbeille{trashed.length ? ' · ' + trashed.length : ''}</button>
            </div>
          </>
        )}
        {catEdit && (() => {
          const catTasks = pool.filter((t) => t.cat === catEdit);
          const mine = catTasks.filter((t) => canEdit(t, s));
          const others = catTasks.length - mine.length;
          const close = () => setCatEdit(null);
          return (
            <Sheet title={catEdit} onCancel={close}>
              <p class="small muted" style="margin:0">{catTasks.length ? plural(catTasks.length, 'tâche') + ' dans cette catégorie.' : 'Aucune tâche dans cette catégorie.'}</p>
              <button type="button" class="btn soft" onClick={() => { setCatRen(catEdit); close(); }}>Renommer</button>
              <button type="button" class="btn soft danger-text" onClick={() => { setCatDel({ name: catEdit, withTasks: false }); close(); }}>
                {mine.length ? 'Supprimer la catégorie (garder les tâches)' : 'Supprimer la catégorie'}
              </button>
              {mine.length > 0 && (
                <button type="button" class="btn red" onClick={() => { setCatDel({ name: catEdit, withTasks: true }); close(); }}>Supprimer la catégorie et ses tâches</button>
              )}
              {others > 0 && <p class="note" style="margin:0">{plural(others, 'tâche')} d’autres membres ne {others > 1 ? 'peuvent' : 'peut'} pas être modifiée{others > 1 ? 's' : ''} par vous et {others > 1 ? 'restent' : 'reste'} dans la catégorie.</p>}
            </Sheet>
          );
        })()}
        {catDel && (() => {
          const mine = pool.filter((t) => t.cat === catDel.name && canEdit(t, s));
          const text = catDel.withTasks
            ? `Supprimer la catégorie « ${catDel.name} » et mettre ses ${plural(mine.length, 'tâche')} à la corbeille ?`
            : `Supprimer la catégorie « ${catDel.name} » ?` + (mine.length ? ` Ses ${plural(mine.length, 'tâche')} ${mine.length > 1 ? 'restent' : 'reste'}, sans catégorie.` : '');
          return (
            <Confirm text={text} onNo={() => setCatDel(null)} onYes={() => {
              const { name, withTasks } = catDel;
              setCatDel(null);
              mine.forEach((t) => (withTasks ? trashTask(t) : patchTask(t, { cat: '' })));
              updateList(list, { cats: (list.cats || []).filter((c) => c !== name) });
              setExtraCats(extraCats.filter((c) => c !== name));
              setFolded(folded.filter((k) => k !== foldKey(name)));
              toast(withTasks ? 'Catégorie supprimée, tâches à la corbeille' : 'Catégorie supprimée');
            }} />
          );
        })()}
        {catRen && (
          <Prompt title="Renommer la catégorie" label="Nom de la catégorie" value={catRen} onCancel={() => setCatRen(null)}
            onSave={(v) => {
              const old = catRen; setCatRen(null);
              v = v.trim();
              if (!v || v === old) return;
              pool.filter((t) => t.cat === old && canEdit(t, s)).forEach((t) => patchTask(t, { cat: v }));
              const cats = list.cats || [];
              updateList(list, { cats: cats.includes(old) ? [...new Set(cats.map((c) => (c === old ? v : c)))] : [...cats, v] });
              setExtraCats(extraCats.map((c) => (c === old ? v : c)));
              setFolded(folded.map((k) => (k === foldKey(old) ? foldKey(v) : k)));
            }} />
        )}
        {newCat && (
          <Prompt title="Nouvelle catégorie" label="Nom de la catégorie" placeholder="Maison, Voiture, Écoles…" onCancel={() => setNewCat(false)}
            onSave={(v) => {
              setNewCat(false);
              if (!groups.some((g) => g.name.toLowerCase() === v.toLowerCase())) {
                setExtraCats([...extraCats, v]);
                updateList(list, { cats: [...(list.cats || []), v] });
              }
              setTimeout(() => { const el = document.querySelector(`.qadd input[data-cat="${CSS.escape(v)}"]`); if (el) el.focus(); }, 50);
            }} />
        )}
    </>
  );

  const lc = { '--lc': listColor(list) };
  const dot = (l) => <i class="ldot" style={{ background: listColor(l) }} aria-hidden="true" />;
  if (desk) {
    return (
      <div class="lcwrap" style={lc}>
        <DeskHead title={listTitle(list)} sub={subLine}
          fold={<FoldBtn kind="lists" what="les listes et le tri" shut={sideShut} onClick={() => setSideShut(!sideShut)} />} />
        <div class={'three' + (sideShut ? ' sideshut' : '')}>
          <div class="pane side3">
            <section class="section" style="gap:4px">
              <h2 class="cap" style="margin-bottom:6px">Listes</h2>
              {lists.map((l) => (
                <button type="button" key={l.id} class="listbtn" aria-pressed={l.id === list.id ? 'true' : 'false'} onClick={() => pickList(l.id)}>
                  {dot(l)}<span style="flex:1">{l.name}</span>{!l.family && <Lock />}<span class="n">{countOf(l)}</span>
                </button>
              ))}
              <button type="button" class="listbtn add" onClick={() => setNewList(true)}>+ Liste</button>
            </section>
            <section class="section sortside" style="gap:6px">
              <h2 class="cap" style="margin-bottom:4px">Trier par</h2>
              {sortBtns}
            </section>
            {sortKey === 'cat' && (
              <section class="section sortside" style="gap:6px" role="group" aria-label="Ordre dans chaque catégorie">
                <h2 class="cap" style="margin-bottom:4px">Dans chaque catégorie</h2>
                {inCatOpts.map(([k, l]) => (
                  <button type="button" key={k} class="sortbtn" aria-pressed={inCat === k ? 'true' : 'false'} onClick={() => pickInCat(k)}>{l}</button>
                ))}
              </section>
            )}
          </div>
          <div class="pane mid3">{tasksView}</div>
          {/* iPad en portrait : pas de colonne, la même fiche s'ouvre en fenêtre (la saisie survit à la rotation). */}
          <div class="pane detail3" style={wide ? null : 'display:none'}>
            {open
              ? <TaskSheet key={open.id || 'new'} task={open} embedded={wide} onClose={() => setOpen(null)} onCreated={(t) => setOpen(t)} />
              : <div class="muted" style="margin:auto;text-align:center;padding:40px 20px">{tapWord()} une tâche pour voir son détail ici.</div>}
          </div>
        </div>
        {dialogs}
      </div>
    );
  }

  return (
    <div class="lcwrap" style={lc}>
      <div class="chips hscroll" role="group" aria-label="Listes">
        {lists.map((l) => (
          <button type="button" key={l.id} class="chip" aria-pressed={l.id === list.id ? 'true' : 'false'} onClick={() => pickList(l.id)}>
            {dot(l)}{!l.family && <Lock />}{l.name}<span class="n">{tasksOf(l, tasks, s).filter((t) => !t.done && !t.archived).length}</span>
          </button>
        ))}
        <button type="button" class="chip add" onClick={() => setNewList(true)}>+ Liste</button>
      </div>
      <div>
        <h1 class="title">{listTitle(list)}</h1>
        <div class="sub">{subLine}</div>
      </div>
      <div class={'sorts' + (perso ? '' : ' three')} role="group" aria-label="Trier par">
        <span>Trier par</span>
        {[['cat', 'Catégorie'], ['due', 'Date'], ['who', 'Personne']].filter(([k]) => !(perso && k === 'who')).map(([k, l]) => (
          <button type="button" key={k} aria-pressed={sortKey === k ? 'true' : 'false'} onClick={() => setSort(k)}>{l}</button>
        ))}
        <span class="sortsend">{arrBtn}</span>
      </div>
      {inCatRow}

      {tasksView}
      {open && <TaskSheet task={open} onClose={() => setOpen(null)} />}
      {dialogs}
    </div>
  );
}

/** Saisie rapide : on tape, Entrée, la tâche est créée et on peut enchaîner la suivante. */
function QuickAdd({ list, cat, inputRef, placeholder }) {
  const [v, setV] = useState('');
  const skip = useRef(false);
  const add = () => {
    if (skip.current) { skip.current = false; return; }
    const t = v.trim();
    if (!t) return;
    setV('');
    saveTask({ t, cat: cat || '', due: '', time: '', who: '', subs: [], note: '', photos: [], shared: false }, list);
  };
  return (
    <form class="qadd" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <span class="qplus" aria-hidden="true">+</span>
      <input ref={inputRef} value={v} data-cat={cat || ''} maxLength={200} placeholder={placeholder} aria-label={placeholder} enterKeyHint="done"
        onInput={(e) => setV(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); skip.current = true; setV(''); e.target.blur(); } }} />
    </form>
  );
}

/** Pastilles de couleur pour une liste. */
function ColorPick({ value, onPick }) {
  return (
    <div class="field">
      <span class="lbl">Couleur</span>
      <div class="swatches" role="radiogroup" aria-label="Couleur de la liste">
        {LIST_COLORS.map(([c, n]) => (
          <button type="button" key={c} role="radio" aria-checked={value === c ? 'true' : 'false'} aria-label={n}
            class="swatch" style={{ background: c }} onClick={() => onPick(c)} />
        ))}
      </div>
    </div>
  );
}

function NewList({ hasFamily, onClose, onCreate }) {
  const [fam, setFam] = useState(false);
  const [color, setColor] = useState(LIST_COLORS[0][0]);
  return (
    <Prompt title="Nouvelle liste" label="Nom de la liste" placeholder="Vacances, Maison…" onCancel={onClose} onSave={(v) => onCreate(v, fam, color)}
      extra={<>
        <ColorPick value={color} onPick={setColor} />
        {hasFamily && (
        <div class="card" style="background:var(--bg)">
          <label class="toggle">
            <span><span style="display:block;font-weight:700">Liste de la famille</span><span class="small muted" style="display:block">Toute la famille la voit et peut la modifier. Sinon, elle est privée.</span></span>
            <button type="button" role="switch" class="switch" aria-checked={fam ? 'true' : 'false'} aria-label="Liste de la famille" onClick={() => setFam(!fam)} />
          </label>
        </div>
        )}
      </>} />
  );
}

function EditList({ list, tasks, onClose, onDeleted }) {
  const [del, setDel] = useState(false);
  const [name, setName] = useState(list.name);
  const [color, setColor] = useState(listColor(list));
  const save = () => {
    const patch = {};
    if (name.trim() && name.trim() !== list.name) patch.name = name.trim();
    if (color !== listColor(list)) patch.color = color;
    if (Object.keys(patch).length) updateList(list, patch);
    onClose();
  };
  return (
    <Sheet title="Modifier la liste" onCancel={onClose} onSave={save}>
      <form class="field" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label for="ln">Nom de la liste</label>
        <input id="ln" class="input" value={name} maxLength={40} onInput={(e) => setName(e.target.value)} />
      </form>
      <ColorPick value={color} onPick={setColor} />
      <p class="note" style="margin:0">{list.family ? 'Liste de la famille : le nom et la pastille changent chez tout le monde.' : 'Liste privée : vous seul la voyez.'}</p>
      {!isDefaultList(list) && <button type="button" class="btn red" onClick={() => setDel(true)}>Supprimer la liste</button>}
      {del && (
        <Confirm text={`Supprimer la liste « ${list.name} » et ses ${plural(tasks.length, 'tâche')} ?`} onNo={() => setDel(false)}
          onYes={() => { deleteList(list, tasks.filter((t) => t.list === list.id)); onDeleted(); onClose(); }} />
      )}
    </Sheet>
  );
}
