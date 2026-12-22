// Plats de la famille : un nom, des ingrédients et une recette, visibles et modifiables par tous les membres.
import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { saveDish, delDish, MAX_DISH_PHOTOS } from '../lib/actions.js';
import { plural } from '../lib/util.js';
import { Sheet, PhotoInput, PhotoViewer, toast } from '../ui/common.jsx';
import { Search } from '../ui/icons.jsx';
import { norm } from './Courses.jsx';

/** Le plat a-t-il des ingrédients ou une recette à montrer ? */
export const hasInfo = (d) => !!d && ((d.ing && d.ing.length > 0) || !!d.r || (d.ph && d.ph.length > 0));

/** Plat dont le nom est exactement ce texte (sans tenir compte des majuscules ni des accents). */
export const findDish = (dishes, text) => {
  const q = norm((text || '').trim());
  return q ? dishes.find((d) => norm(d.n) === q) || null : null;
};

/** Plats dont le nom contient le texte (ceux qui commencent par lui d'abord) ; avec ing, cherche aussi dans les ingrédients. */
export function searchDishes(dishes, text, { max = 6, ing = false } = {}) {
  const q = norm((text || '').trim());
  if (!q) return [];
  const starts = [], inName = [], inIng = [];
  for (const d of dishes) {
    const n = norm(d.n);
    if (n.startsWith(q) || n.split(/[\s'’-]+/).some((w) => w.startsWith(q))) starts.push(d);
    else if (n.includes(q)) inName.push(d);
    else if (ing && (d.ing || []).some((x) => norm(x).includes(q))) inIng.push(d);
  }
  return [...starts, ...inName, ...inIng].slice(0, max);
}

/** Petite ligne sous le nom : auteur, nombre d'ingrédients, recette. */
export function dishMeta(d, members) {
  const who = members.find((m) => m.id === d.by);
  const bits = [];
  if (who) bits.push(who.name);
  if (d.p) bits.push(d.p + ' pers.');
  if (d.ing && d.ing.length) bits.push(plural(d.ing.length, 'ingrédient'));
  if (d.r) bits.push('recette');
  if (d.ph && d.ph.length) bits.push(plural(d.ph.length, 'photo'));
  return bits.join(' · ');
}

/** Onglet Repas › Plats : la liste des plats de la famille. */
export function Dishes() {
  const s = useStore();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // id d'un plat, ou « new »
  const list = q.trim() ? searchDishes(s.dishes, q, { max: 500, ing: true }) : s.dishes;
  return (
    <>
      <div class="search">
        <Search />
        <input type="search" value={q} aria-label="Chercher un plat" placeholder="Chercher un plat ou un ingrédient" onInput={(e) => setQ(e.target.value)} />
      </div>
      <button type="button" class="btn ghost" onClick={() => setOpen('new')}>+ Nouveau plat</button>
      {list.length > 0 ? (
        <div class="card">
          {list.map((d) => (
            <button type="button" class="row dishrow" key={d.id} onClick={() => setOpen(d.id)}>
              {d.ph && d.ph[0] && <img class="dishthumb" src={d.ph[0]} alt="" />}
              <span class="dishtext"><b>{d.n}</b><span>{dishMeta(d, s.members) || 'Sans ingrédients'}</span></span>
            </button>
          ))}
        </div>
      ) : (
        <div class="empty">
          {q.trim() ? 'Aucun plat ne correspond.' : <>Aucun plat pour l’instant.<br />Ajoutez vos repas avec leurs ingrédients et leur recette : toute la famille les verra, et ils seront proposés quand vous écrivez le menu de la semaine.</>}
        </div>
      )}
      {open && <DishSheet id={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Une seule feuille pour voir un plat puis le modifier, ou en créer un (id vide).
 *  La feuille reste la même d'un mode à l'autre : pas d'enchaînement de feuilles dans l'historique. */
export function DishSheet({ id, onClose }) {
  const s = useStore();
  const [cur, setCur] = useState(id);
  const [form, setForm] = useState(id ? null : formOf(null));
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState('');
  const [view, setView] = useState(-1);
  const d = cur ? s.dishes.find((x) => x.id === cur) : null;
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErr(''); };
  const save = () => {
    const name = form.n.trim();
    if (!name) return setErr('Donnez un nom au plat.');
    if (s.dishes.some((x) => x.id !== cur && norm(x.n) === norm(name))) return setErr('Un plat porte déjà ce nom.');
    const nid = saveDish(cur, { n: name, ing: form.ing.split('\n'), r: form.r, p: Number(form.p) || 0, ph: form.ph });
    if (!cur) toast('Plat ajouté');
    setCur(nid);
    setForm(null);
    setSure(false);
  };
  if (!form) {
    return (
      <Sheet title="Plat" onCancel={onClose} onSave={d ? () => setForm(formOf(d)) : undefined} saveLabel="Modifier" label={d ? 'Plat : ' + d.n : 'Plat'}>
        {d ? <DishDetails dish={d} /> : <p class="muted" style="margin:0">Ce plat n’existe plus.</p>}
      </Sheet>
    );
  }
  return (
    <Sheet title={cur ? 'Modifier le plat' : 'Nouveau plat'} onCancel={onClose} onSave={save}>
      <div class="field">
        <label for="dn">Nom du plat</label>
        <input id="dn" class="input" value={form.n} maxLength={120} placeholder="Lasagnes de Mamie" onInput={set('n')} />
      </div>
      <div class="field">
        <label for="dp">Pour combien de personnes (facultatif)</label>
        <input id="dp" class="input" type="number" inputMode="numeric" min="1" max="99" value={form.p} placeholder="4" onInput={set('p')} />
      </div>
      <div class="field">
        <label for="di">Ingrédients, un par ligne</label>
        <textarea id="di" class="input" rows={6} value={form.ing} placeholder={'500 g de bœuf haché\n12 feuilles de lasagne\n1 oignon'} onInput={set('ing')} />
      </div>
      <div class="field">
        <label for="dr">Recette (facultatif)</label>
        <textarea id="dr" class="input" rows={6} value={form.r} maxLength={10000} placeholder="Les étapes de préparation…" onInput={set('r')} />
      </div>
      <div class="field">
        <span class="lbl">Photos (facultatif) · la première est la photo principale</span>
        <div class="photos">
          {form.ph.map((p, i) => (
            <button type="button" class="photo" key={i} aria-label={'Voir la photo ' + (i + 1) + (i === 0 ? ' (principale)' : '')} onClick={() => setView(i)}>
              <img src={p} alt="" />
              {i === 0 && form.ph.length > 1 && <span class="mainbadge">Principale</span>}
            </button>
          ))}
          {form.ph.length < MAX_DISH_PHOTOS && (
            <PhotoInput size={800} label="Ajouter une photo du plat" onPhoto={(p) => setForm((f) => ({ ...f, ph: [...f.ph, p].slice(0, MAX_DISH_PHOTOS) }))}>+</PhotoInput>
          )}
        </div>
      </div>
      {view >= 0 && form.ph[view] && (
        <PhotoViewer src={form.ph[view]} onClose={() => setView(-1)}
          onRemove={() => setForm((f) => ({ ...f, ph: f.ph.filter((_, k) => k !== view) }))}
          extra={view > 0 && (
            <button type="button" class="btn small" onClick={() => { setForm((f) => ({ ...f, ph: [f.ph[view], ...f.ph.filter((_, k) => k !== view)] })); setView(-1); }}>
              Photo principale
            </button>
          )} />
      )}
      {err && <div class="error" role="alert">{err}</div>}
      {d && (sure ? (
        <button type="button" class="btn red" onClick={() => { delDish(d.id); onClose(); }}>Supprimer « {d.n} » pour toute la famille</button>
      ) : (
        <button type="button" class="btn red" onClick={() => setSure(true)}>Supprimer ce plat</button>
      ))}
    </Sheet>
  );
}

const formOf = (d) => ({ n: d ? d.n : '', p: d && d.p ? String(d.p) : '', ing: d ? (d.ing || []).join('\n') : '', r: d ? d.r || '' : '', ph: d ? [...(d.ph || [])] : [] });

/** Nom, auteur, ingrédients et recette d'un plat. */
export function DishDetails({ dish: d }) {
  const s = useStore();
  const [view, setView] = useState(-1);
  const who = s.members.find((m) => m.id === d.by);
  const ph = d.ph || [];
  return (
    <>
      {ph.length > 0 && (
        <div class={'dishphotos' + (ph.length === 1 ? ' one' : '')}>
          {ph.map((p, i) => (
            <button type="button" class="dishphoto" key={i} aria-label={'Voir la photo ' + (i + 1) + ' de ' + d.n} onClick={() => setView(i)}><img src={p} alt="" /></button>
          ))}
        </div>
      )}
      {view >= 0 && ph[view] && <PhotoViewer src={ph[view]} onClose={() => setView(-1)} />}
      <div>
        <h2 class="dishtitle">{d.n}</h2>
        <div class="note">{[who && 'Ajouté par ' + who.name, d.p && 'pour ' + d.p + ' pers.'].filter(Boolean).join(' · ')}</div>
      </div>
      <section class="box">
        <h2>Ingrédients</h2>
        {d.ing && d.ing.length ? (
          <ul class="inglist">{d.ing.map((x, i) => <li key={i}>{x}</li>)}</ul>
        ) : <span class="muted">Pas encore d’ingrédients.</span>}
      </section>
      <section class="box">
        <h2>Recette</h2>
        {d.r ? <div class="recipe">{d.r}</div> : <span class="muted">Pas encore de recette.</span>}
      </section>
    </>
  );
}
