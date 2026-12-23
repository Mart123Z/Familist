import { useEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { useStore, allTasks } from '../lib/store.js';
import { saveTask, trashTask, addComment, toggleSub } from '../lib/actions.js';
import { getLists, canEdit } from '../lib/lists.js';
import { timeAgo } from '../lib/util.js';
import { Avatar, Name, CheckBtn, PhotoInput, PhotoViewer, Confirm, toast } from '../ui/common.jsx';
import { Back, Send, Trash } from '../ui/icons.jsx';
import { useBackClose } from '../lib/back.js';
import { addLeaveGuard } from '../lib/driveAuth.js';

const MAX_PHOTOS = 4;

/** Fiche d'une tâche, en plein écran. */
export function TaskSheet({ task, onClose, embedded }) {
  const s = useStore();
  const uid = s.user.uid;
  const live = task.id ? allTasks(s).find((t) => t.id === task.id) : null;
  const t0 = live || task;
  const lists = getLists(s);
  const editable = canEdit(t0, s);
  const owner = !t0.id || t0.owner === uid;
  const [f, setF] = useState(() => ({
    t: t0.t || '', list: t0.list || lists[0].id, shared: !!t0.shared, due: t0.due || '', time: t0.time || '',
    cat: t0.cat || '', who: t0.who || '', subs: (t0.subs || []).map((x) => ({ ...x })), note: t0.note || '', photos: [...(t0.photos || [])]
  }));
  const [dirty, setDirty] = useState(false);
  const [comment, setComment] = useState('');
  const [view, setView] = useState(-1);
  const [del, setDel] = useState(false);
  const set = (p) => { setF({ ...f, ...p }); setDirty(true); };
  const list = lists.find((l) => l.id === f.list) || (t0.fam ? { id: f.list, family: true } : lists[0]);

  // Si la tâche est supprimée par quelqu'un d'autre pendant qu'on la regarde.
  useEffect(() => { if (task.id && !live && s.myTasks && !s.pending) onClose(); }, [!!live]);
  const pending = useRef(null);
  // Le titre passe à la ligne au lieu d'être coupé (téléphone surtout).
  const titleRef = useRef();
  useEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  }, [f.t, embedded]);
  const inPane = useRef(embedded);
  inPane.current = embedded; // change quand l'iPad tourne
  useEffect(() => () => { if (inPane.current && pending.current) pending.current(); }, []);
  useEffect(() => {
    if (embedded) return undefined;
    const k = (e) => e.key === 'Escape' && close();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });

  const cats = [...new Set(allTasks(s).map((x) => x.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const save = () => {
    if (!f.t.trim()) { toast('Donnez un titre à la tâche.'); return false; }
    const subs = f.subs.filter((x) => x.t.trim()).map((x) => ({ t: x.t.trim(), done: !!x.done }));
    saveTask({ ...t0, ...f, subs }, list);
    return true;
  };
  const close = () => {
    if (editable && dirty && f.t.trim()) save();
    pending.current = null;
    onClose();
  };
  useBackClose(() => close(), !embedded);
  // Sur ordinateur, la fiche est dans la colonne de droite : on enregistre en changeant de tâche.
  pending.current = editable && dirty && f.t.trim() ? save : null;

  // Aller chez Google change de page sur iPhone : la saisie en cours est enregistrée avant.
  const guard = useRef();
  guard.current = () => !(editable && dirty) || save();
  useEffect(() => addLeaveGuard(() => guard.current()), []);

  const heading = !t0.id ? 'Nouvelle tâche'
    : t0.fam ? 'Tâche de la famille'
      : owner ? (t0.shared ? 'Ma tâche partagée' : 'Ma tâche ' + (list.name || '').toLowerCase())
        : 'Partagée par ' + (t0.ownerName || '?');
  const showShare = !list.family && !!s.member && editable && owner;
  const members = s.members;
  const visible = t0.id && (t0.vis === 'family');
  const comments = (live && live.comments) || [];

  const page = (
    <div class={embedded ? 'embedded' : 'page'} role={embedded ? 'region' : 'dialog'} aria-modal={embedded ? undefined : 'true'} aria-label={heading}>
      <div class="inner">
        <div class="topbar">
          {embedded
            ? <button type="button" class="btn soft" style="border-radius:10px;padding:7px 12px;font-size:13px" onClick={close}>Fermer</button>
            : <button type="button" class="back" aria-label="Retour" onClick={close}><Back /></button>}
          <span class="small muted" style="font-size:14px;font-weight:600;text-align:center">{heading}</span>
          {editable ? <button type="button" class="pill" onClick={() => { if (save()) { setDirty(false); pending.current = null; onClose(); } }}>Enregistrer</button> : <span style="width:44px" />}
        </div>
        <textarea class="titlein" rows={1} ref={titleRef} aria-label="Titre de la tâche" placeholder="Que faut-il faire ?" value={f.t} readOnly={!editable} maxLength={140}
          autoFocus={!t0.id} enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
          onInput={(e) => set({ t: e.target.value.replace(/\s*\n\s*/g, ' ') })} />
        {!editable && <div class="info">Cette tâche appartient à {t0.ownerName || 'quelqu’un d’autre'}. Vous pouvez la commenter.</div>}

        <section class="card">
          {showShare && (
            <label class="toggle">
              <span><span style="display:block;font-weight:700">Partager avec la famille</span><span class="small muted" style="display:block">Visible dans Famille, les autres peuvent commenter</span></span>
              <button type="button" role="switch" class="switch" aria-checked={f.shared ? 'true' : 'false'} aria-label="Partager avec la famille" onClick={() => set({ shared: !f.shared })} />
            </label>
          )}
          <div class="kv">
            <span>Échéance</span>
            <span class="dueins">
              <input type="date" aria-label="Date d’échéance" value={f.due} disabled={!editable} onInput={(e) => set({ due: e.target.value, time: e.target.value ? f.time : '' })} />
              {f.due && <input type="time" aria-label="Heure" value={f.time} disabled={!editable} onInput={(e) => set({ time: e.target.value })} />}
            </span>
          </div>
          <div class="kv">
            <span>Catégorie</span>
            <input list="cats" aria-label="Catégorie" placeholder="Aucune" value={f.cat} disabled={!editable} maxLength={40} onInput={(e) => set({ cat: e.target.value })} />
            <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          {list.family && (
            <div class="kv">
              <span>Qui s’en occupe</span>
              <select aria-label="Qui s’en occupe" value={f.who} disabled={!editable} onChange={(e) => set({ who: e.target.value })}>
                <option value="">Personne</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.id === uid ? m.name + ' (moi)' : m.name}</option>)}
              </select>
            </div>
          )}
        </section>

        <section class="box">
          <h2>Étapes{f.subs.length ? ` · ${f.subs.filter((x) => x.done).length} sur ${f.subs.length}` : ''}</h2>
          {f.subs.map((x, i) => (
            <div class={'step' + (x.done ? ' done' : '')} key={i}>
              <CheckBtn square on={x.done} label={(x.done ? 'Décocher ' : 'Cocher ') + x.t} onClick={() => {
                if (!editable) return;
                const subs = f.subs.map((y, k) => (k === i ? { ...y, done: !y.done } : y));
                if (t0.id && !dirty) { setF({ ...f, subs }); toggleSub(t0, i); } else set({ subs });
              }} />
              {editable ? (
                <>
                  <input aria-label={'Étape ' + (i + 1)} value={x.t} placeholder="Nouvelle étape" maxLength={140}
                    onInput={(e) => set({ subs: f.subs.map((y, k) => (k === i ? { ...y, t: e.target.value } : y)) })} />
                  <button type="button" class="iconbtn" style="width:36px;height:36px;color:var(--muted)" aria-label="Retirer l’étape" onClick={() => set({ subs: f.subs.filter((_, k) => k !== i) })}><Trash /></button>
                </>
              ) : <span>{x.t}</span>}
            </div>
          ))}
          {editable && <button type="button" class="link" style="text-align:left;font-size:16px;padding:0" onClick={() => set({ subs: [...f.subs, { t: '', done: false }] })}>+ Ajouter une étape</button>}
        </section>

        <section class="box" style="gap:10px">
          <h2>Notes et photos</h2>
          {editable
            ? <div class="notegrow" data-text={f.note}><textarea class="notein" aria-label="Notes" placeholder="Ajouter une note" value={f.note} maxLength={10000} onInput={(e) => set({ note: e.target.value })} /></div>
            : f.note && <p style="margin:0;white-space:pre-wrap;overflow-wrap:anywhere">{f.note}</p>}
          <div class="photos">
            {f.photos.map((p, i) => (
              <button type="button" class="photo" key={i} aria-label={'Voir la photo ' + (i + 1)} onClick={() => setView(i)}><img src={p} alt="" /></button>
            ))}
            {editable && f.photos.length < MAX_PHOTOS && <PhotoInput keep onPhoto={(p) => set({ photos: [...f.photos, p] })}>+</PhotoInput>}
          </div>
        </section>

        {visible && (
          <section class="box" style="gap:10px">
            <h2>Commentaires</h2>
            {comments.map((c, i) => (
              <div class="comment" key={i}>
                <Avatar name={c.name} color={c.color} av={(s.members.find((m) => m.id === c.by) || {}).av} fr={(s.members.find((m) => m.id === c.by) || {}).fr} size="sm" />
                <div class="bubble"><div class="who"><Name p={s.members.find((m) => m.id === c.by)}>{c.name}</Name> · {timeAgo(c.at)}</div><div>{c.text}</div></div>
              </div>
            ))}
            <form class="composer" onSubmit={(e) => {
              e.preventDefault();
              if (!comment.trim()) return;
              addComment(t0, comment);
              setComment('');
            }}>
              <input placeholder="Écrire un commentaire" aria-label="Écrire un commentaire" value={comment} maxLength={500} onInput={(e) => setComment(e.target.value)} />
              <button class="send" aria-label="Envoyer"><Send /></button>
            </form>
          </section>
        )}

        {t0.id && editable && <button type="button" class="textbtn red" style="align-self:flex-start;font-weight:700;padding:4px 0" onClick={() => setDel(true)}>Supprimer la tâche</button>}
      </div>
      {view >= 0 && (
        <PhotoViewer src={f.photos[view]} onClose={() => setView(-1)}
          onRemove={editable ? () => set({ photos: f.photos.filter((_, k) => k !== view) }) : null} />
      )}
      {del && <Confirm text={`Supprimer « ${t0.t} » ?`} onNo={() => setDel(false)} onYes={() => { pending.current = null; trashTask(t0); toast('Tâche mise à la corbeille'); onClose(); }} />}
    </div>
  );
  // En plein écran, la fiche est rendue dans <body> pour passer au-dessus du bouton « + » et des onglets.
  return embedded ? page : createPortal(page, document.body);
}
