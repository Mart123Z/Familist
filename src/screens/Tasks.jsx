import { useEffect, useState } from 'preact/hooks';
import { useStore, allTasks } from '../lib/store.js';
import { toggleTask, setArchived, addList, renameList, deleteList } from '../lib/actions.js';
import { getLists, listTitle, tasksOf, isDefaultList, canEdit } from '../lib/lists.js';
import { dueInfo, plural } from '../lib/util.js';
import { CheckBtn, Avatar, usePref, Prompt, Confirm, Sheet, toast } from '../ui/common.jsx';
import { Lock } from '../ui/icons.jsx';
import { TaskSheet } from './TaskSheet.jsx';
import { useDesktop, DeskHead } from '../ui/desk.jsx';

export function Tasks({ fabRef, focus, onFocused }) {
  const s = useStore();
  const lists = getLists(s);
  const [lid, setLid] = usePref('tasks-list', 'fam');
  const [sort, setSort] = usePref('tasks-sort', 'due');
  const [doneOpen, setDoneOpen] = useState(false);
  const [arch, setArch] = useState(false);
  const [open, setOpen] = useState(null);
  const [newList, setNewList] = useState(false);
  const [editList, setEditList] = useState(false);
  const desk = useDesktop();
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
  const uid = s.user.uid;
  const people = Object.fromEntries(s.members.map((m) => [m.id, m]));
  const perso = !list.family;
  const sortKey = perso && sort === 'who' ? 'due' : sort;

  fabRef.current = () => setOpen({ list: list.id, t: '', cat: '', due: '', time: '', who: '', subs: [], note: '', photos: [], shared: false });

  const active = pool.filter((t) => !t.archived);
  const openT = active.filter((t) => !t.done);
  const done = active.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const archived = pool.filter((t) => t.archived);

  // Porteur affiché : la personne assignée (liste famille) ou l'auteur (tâche partagée).
  const holder = (t) => (t.fam ? t.who : t.owner);
  const holderOf = (t) => {
    const id = holder(t);
    if (!id) return null;
    const m = people[id];
    return { name: m ? m.name : t.owner === id ? t.ownerName : '?', color: m ? m.color : '#66666b' };
  };
  const key = (t) => {
    if (sortKey === 'cat') return [t.cat || 'Sans catégorie', t.cat ? 0 : 1];
    if (sortKey === 'who') {
      const h = holderOf(t);
      return h ? [h.name, 0] : ['Sans porteur', 1];
    }
    const d = dueInfo(t);
    return [d[3], d[4]];
  };
  const G = {};
  openT.forEach((t) => {
    const [k, o] = key(t);
    (G[k] = G[k] || { o, a: [] }).a.push(t);
  });
  const groups = Object.keys(G).sort((a, b) => G[a].o - G[b].o || a.localeCompare(b, 'fr')).map((k) => ({
    name: k,
    tasks: G[k].a.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '').localeCompare(b.time || '') || (a.createdAt || 0) - (b.createdAt || 0))
  }));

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
      <div class={'task' + (desk && open && open.id === t.id ? ' sel' : '')} key={t.id}>
        <CheckBtn square label={'Marquer « ' + t.t + ' » comme faite'} onClick={() => toggle(t)} />
        <button type="button" class="body" onClick={() => setOpen(t)}>
          <div class="t">{t.t}</div>
          <div class="meta">
            <span style={{ color: d[1], fontWeight: d[2] }}>{d[0]}</span>
            {t.cat && <span>{t.cat}</span>}
            {(t.subs || []).length > 0 && <span>{subsDone}/{t.subs.length} étapes</span>}
            {nc > 0 && <span>{plural(nc, 'commentaire')}</span>}
          </div>
          {b && <span class="badge" style="margin-top:6px;padding:3px 8px">{b}</span>}
        </button>
        {h && <Avatar name={h.name} color={h.color} />}
      </div>
    );
  };

  const dialogs = (
    <>
      {newList && (
        <NewList hasFamily={!!s.member} onClose={() => setNewList(false)} onCreate={async (name, fam) => {
          setNewList(false);
          try { setLid(await addList(name, fam)); } catch (e) { toast('Impossible de créer la liste.'); }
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
  const privInfo = perso && (
    <div class="info"><Lock size={18} sw={2.2} /><span>Liste privée : vous seul la voyez.{s.member ? ' Une tâche marquée « Partagée » apparaît aussi dans Famille.' : ''}</span></div>
  );
  const sortOpts = [['due', 'Date'], ['cat', 'Catégorie'], ['who', 'Personne']].filter(([k]) => !(perso && k === 'who'));
  const countOf = (l) => tasksOf(l, tasks, s).filter((t) => !t.done && !t.archived).length;
  const pickList = (id) => { setLid(id); setArch(false); if (desk) setOpen(null); };

  const tasksView = (
    <>
        {arch ? (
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
            {groups.map((g) => (
              <section class="section" key={g.name}>
                <h2 class={'cap' + (g.name === 'En retard' ? ' danger' : '')}>{g.name} · {g.tasks.length}</h2>
                <div class="card">{g.tasks.map(row)}</div>
              </section>
            ))}
            {!openT.length && <div class="empty">Rien à faire ici.</div>}
            <section class="section">
              <button type="button" class="capbtn" aria-expanded={doneOpen ? 'true' : 'false'} onClick={() => setDoneOpen(!doneOpen)}>
                <span>Terminées · {done.length}</span><span>{doneOpen ? 'Masquer' : 'Afficher'}</span>
              </button>
              {doneOpen && (
                <div class="card">
                  {done.map((t) => (
                    <div class="row short" key={t.id}>
                      <CheckBtn on square label={'Remettre « ' + t.t + ' » à faire'} onClick={() => toggle(t)} />
                      <button type="button" class="name struck" style="text-decoration:line-through;font-weight:400" onClick={() => setOpen(t)}>{t.t}</button>
                    </div>
                  ))}
                  <div class="tools">
                    <button type="button" class="btn soft" style="border-radius:10px;padding:8px 12px" disabled={!done.some((t) => canEdit(t, s))}
                      onClick={() => setArchived(done.filter((t) => canEdit(t, s)), true)}>Archiver les terminées</button>
                    <button type="button" class="link" style="padding:8px 12px;font-weight:600" onClick={() => setArch(true)}>Voir les archives</button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
    </>
  );

  if (desk) {
    return (
      <>
        <DeskHead title={listTitle(list)} sub={subLine} />
        <div class="three">
          <div class="pane side3">
            <section class="section" style="gap:4px">
              <h2 class="cap" style="margin-bottom:6px">Listes</h2>
              {lists.map((l) => (
                <button type="button" key={l.id} class="listbtn" aria-pressed={l.id === list.id ? 'true' : 'false'} onClick={() => pickList(l.id)}>
                  {!l.family && <Lock />}<span style="flex:1">{l.name}</span><span class="n">{countOf(l)}</span>
                </button>
              ))}
              <button type="button" class="listbtn add" onClick={() => setNewList(true)}>+ Liste</button>
            </section>
            <section class="section" style="gap:6px">
              <h2 class="cap" style="margin-bottom:4px">Trier par</h2>
              {sortOpts.map(([k, l]) => (
                <button type="button" key={k} class="sortbtn" aria-pressed={sortKey === k ? 'true' : 'false'} onClick={() => setSort(k)}>{l}</button>
              ))}
            </section>
            {privInfo}
          </div>
          <div class="pane mid3">{tasksView}</div>
          <div class="pane detail3">
            {open
              ? <TaskSheet key={open.id || 'new'} task={open} embedded onClose={() => setOpen(null)} onCreated={(t) => setOpen(t)} />
              : <div class="muted" style="margin:auto;text-align:center;padding:40px 20px">Cliquez sur une tâche pour voir son détail ici.</div>}
          </div>
        </div>
        {dialogs}
      </>
    );
  }

  return (
    <>
      <div>
        <h1 class="title">{listTitle(list)}</h1>
        <div class="sub">{subLine}</div>
      </div>
      <div class="chips hscroll" role="group" aria-label="Listes">
        {lists.map((l) => (
          <button type="button" key={l.id} class="chip" aria-pressed={l.id === list.id ? 'true' : 'false'} onClick={() => pickList(l.id)}>
            {!l.family && <Lock />}{l.name}<span class="n">{tasksOf(l, tasks, s).filter((t) => !t.done && !t.archived).length}</span>
          </button>
        ))}
        <button type="button" class="chip add" onClick={() => setNewList(true)}>+ Liste</button>
      </div>
      <div class="sorts" role="group" aria-label="Trier par">
        <span>Trier par</span>
        {[['due', 'Date'], ['cat', 'Catégorie'], ['who', 'Personne']].filter(([k]) => !(perso && k === 'who')).map(([k, l]) => (
          <button type="button" key={k} aria-pressed={sortKey === k ? 'true' : 'false'} onClick={() => setSort(k)}>{l}</button>
        ))}
      </div>
      {privInfo}

      {tasksView}
      {open && <TaskSheet task={open} onClose={() => setOpen(null)} />}
      {dialogs}
    </>
  );
}

function NewList({ hasFamily, onClose, onCreate }) {
  const [fam, setFam] = useState(false);
  return (
    <Prompt title="Nouvelle liste" label="Nom de la liste" placeholder="Vacances, Maison…" onCancel={onClose} onSave={(v) => onCreate(v, fam)}
      extra={hasFamily && (
        <div class="card" style="background:var(--bg)">
          <label class="toggle">
            <span><span style="display:block;font-weight:700">Liste de la famille</span><span class="small muted" style="display:block">Toute la famille la voit et peut la modifier. Sinon, elle est privée.</span></span>
            <button type="button" role="switch" class="switch" aria-checked={fam ? 'true' : 'false'} aria-label="Liste de la famille" onClick={() => setFam(!fam)} />
          </label>
        </div>
      )} />
  );
}

function EditList({ list, tasks, onClose, onDeleted }) {
  const [del, setDel] = useState(false);
  const [name, setName] = useState(list.name);
  const save = () => { if (name.trim() && name.trim() !== list.name) renameList(list, name); onClose(); };
  return (
    <Sheet title="Modifier la liste" onCancel={onClose} onSave={save}>
      <form class="field" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label for="ln">Nom de la liste</label>
        <input id="ln" class="input" value={name} maxLength={40} onInput={(e) => setName(e.target.value)} />
      </form>
      <p class="note" style="margin:0">{list.family ? 'Liste de la famille : le nouveau nom s’affiche chez tout le monde.' : 'Liste privée : vous seul la voyez.'}</p>
      {!isDefaultList(list) && <button type="button" class="btn red" onClick={() => setDel(true)}>Supprimer la liste</button>}
      {del && (
        <Confirm text={`Supprimer la liste « ${list.name} » et ses ${plural(tasks.length, 'tâche')} ?`} onNo={() => setDel(false)}
          onYes={() => { deleteList(list, tasks.filter((t) => t.list === list.id)); onDeleted(); onClose(); }} />
      )}
    </Sheet>
  );
}
