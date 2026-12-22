// Plats de la famille : un nom, des ingrédients et une recette, visibles et modifiables par tous les membres.
import { useState, useRef, useEffect } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { saveDish, delDish, MAX_DISH_PHOTOS, addDishTag, renameDishTag, delDishTag } from '../lib/actions.js';
import { plural } from '../lib/util.js';
import { addLeaveGuard } from '../lib/driveAuth.js';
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

/** Les étiquettes pour ranger les plats, par famille. */
export const TAG_GROUPS = [
  { label: 'Moment', tags: ['Midi', 'Soir', 'Petit-déjeuner', 'Goûter'] },
  { label: 'Température', tags: ['Chaud', 'Froid'] },
  { label: 'Type', tags: ['Entrée', 'Plat', 'Dessert', 'Plat unique'] },
  { label: 'Saison', tags: ['Été', 'Hiver'] },
  { label: 'Régime', tags: ['Végétarien', 'Sans gluten'] }
];
const ALL_TAGS = TAG_GROUPS.flatMap((g) => g.tags);
/** Famille des catégories créées sans famille précise. */
export const OTHER = 'Autres';
const HUES = { Moment: 'moment', Température: 'temp', Type: 'type', Saison: 'season', Régime: 'diet' };
/** Les familles d'étiquettes, avec les catégories que la famille a créées (dans family.dtags). */
export function tagGroups(family) {
  const own = (family && family.dtags) || [];
  const gs = TAG_GROUPS.map((g) => ({ ...g, own: own.filter((t) => t.g === g.label).map((t) => t.n) }));
  gs.push({ label: OTHER, tags: [], own: own.filter((t) => !HUES[t.g]).map((t) => t.n) });
  return gs.map((g) => ({ ...g, all: [...g.tags, ...g.own] }));
}
/** Couleur douce d'une étiquette, selon sa famille. */
const tagHue = (t, groups) => HUES[(groups.find((g) => g.all.includes(t)) || {}).label] || 'custom';
/** Étiquettes du plat : celles de base dans l'ordre des familles, puis celles créées par la famille. */
export const tagsOf = (d) => {
  const tg = (d && d.tg) || [];
  return [...ALL_TAGS.filter((t) => tg.includes(t)), ...tg.filter((t) => !ALL_TAGS.includes(t))];
};
/** Le repas du midi (m) ou du soir (s) : les plats avec cette étiquette passent en premier. */
export const slotTag = (k) => (k === 's' ? 'Soir' : 'Midi');
export const hasTag = (d, t) => (d.tg || []).includes(t);

/** Temps en minutes, lisible : « 12 min », « 1 h », « 1 h 15 ». */
export function fmtTime(m) {
  if (!m) return '';
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60), r = m % 60;
  return h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : '');
}

/** Étiquettes et temps d'un plat, en petites pastilles. */
export function DishTags({ dish: d }) {
  const groups = tagGroups(useStore().family);
  const tg = tagsOf(d);
  if (!tg.length && !d.t) return null;
  return (
    <span class="dtags">
      {tg.map((t) => <span class={'dtag ' + tagHue(t, groups)} key={t}>{t}</span>)}
      {d.t > 0 && <span class="dtag time">⏱ {fmtTime(d.t)}</span>}
    </span>
  );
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
const MAIN = ['Midi', 'Soir', 'Chaud', 'Froid', 'Entrée', 'Plat', 'Dessert', 'Été', 'Hiver'];
const NONE = 'À ranger';

export function Dishes() {
  const s = useStore();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // id d'un plat, ou « new »
  const [sel, setSel] = useState([]); // étiquettes choisies dans le bandeau (toutes doivent y être)
  const [manage, setManage] = useState(false);
  const own = ((s.family && s.family.dtags) || []).map((t) => t.n);
  const found = q.trim() ? searchDishes(s.dishes, q, { max: 500, ing: true }) : s.dishes;
  const list = found.filter((d) => sel.every((t) => (t === NONE ? !tagsOf(d).length : hasTag(d, t))));
  // Le bandeau montre les étiquettes principales, plus celles que la famille utilise déjà.
  const used = new Set(s.dishes.flatMap((d) => d.tg || []));
  const chips = [...ALL_TAGS.filter((t) => MAIN.includes(t) || used.has(t) || sel.includes(t)), ...own];
  const untagged = s.dishes.filter((d) => !tagsOf(d).length).length;
  const flip = (t) => setSel(sel.includes(t) ? sel.filter((x) => x !== t) : [...sel, t]);
  return (
    <>
      <div class="search">
        <Search />
        <input type="search" value={q} aria-label="Chercher un plat" placeholder="Chercher un plat ou un ingrédient" onInput={(e) => setQ(e.target.value)} />
      </div>
      {(
        <div class="chips tagbar" role="group" aria-label="Trier par catégorie">
          {sel.length > 0 && <button type="button" class="chip small clear" onClick={() => setSel([])}>✕ Tout</button>}
          {chips.map((t) => (
            <button type="button" class="chip small" key={t} aria-pressed={sel.includes(t) ? 'true' : 'false'} onClick={() => flip(t)}>{t}</button>
          ))}
          {(untagged > 0 || sel.includes(NONE)) && (
            <button type="button" class="chip small" aria-pressed={sel.includes(NONE) ? 'true' : 'false'} onClick={() => flip(NONE)}>
              {NONE} <span class="n">{untagged}</span>
            </button>
          )}
          <button type="button" class="chip small add" aria-label="Créer ou modifier les catégories" onClick={() => setManage(true)}>+</button>
        </div>
      )}
      <button type="button" class="btn ghost" onClick={() => setOpen('new')}>+ Nouveau plat</button>
      {list.length > 0 ? (
        <div class="card dishgrid">
          {list.map((d) => (
            <button type="button" class="row dishrow" key={d.id} onClick={() => setOpen(d.id)}>
              {d.ph && d.ph[0] && <img class="dishthumb" src={d.ph[0]} alt="" />}
              <span class="dishtext"><b>{d.n}</b><span>{dishMeta(d, s.members) || 'Sans ingrédients'}</span><DishTags dish={d} /></span>
            </button>
          ))}
        </div>
      ) : (
        <div class="empty">
          {q.trim() || sel.length ? 'Aucun plat ne correspond.' : <>Aucun plat pour l’instant.<br />Ajoutez vos repas avec leurs ingrédients et leur recette : toute la famille les verra, et ils seront proposés quand vous écrivez le menu de la semaine.</>}
        </div>
      )}
      {open && <DishSheet id={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
      {manage && !open && <TagsSheet onClose={() => setManage(false)} onRenamed={(a, b) => setSel((l) => l.map((x) => (x === a ? b : x)))}
        onDeleted={(n) => setSel((l) => l.filter((x) => x !== n))} />}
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
  const [adding, setAdding] = useState(''); // famille où l'on crée une catégorie
  const [tagText, setTagText] = useState('');
  const d = cur ? s.dishes.find((x) => x.id === cur) : null;
  // Nouvelle catégorie : partagée avec la famille et cochée pour ce plat. Si elle existe déjà, on la coche.
  const newTag = (g) => {
    const name = tagText.trim().slice(0, 30);
    setAdding('');
    if (!name) return;
    const known = tagGroups(s.family).flatMap((x) => x.all).find((t) => norm(t) === norm(name));
    if (!known) addDishTag(name, g);
    const t = known || name;
    setForm((f) => ({ ...f, tg: f.tg.includes(t) ? f.tg : [...f.tg, t] }));
  };
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setErr(''); };
  // Aller chez Google change de page sur iPhone : le plat en cours est enregistré avant.
  const guard = useRef();
  useEffect(() => addLeaveGuard(() => guard.current()), []);
  const save = () => {
    const name = form.n.trim();
    if (!name) return setErr('Donnez un nom au plat.');
    if (s.dishes.some((x) => x.id !== cur && norm(x.n) === norm(name))) return setErr('Un plat porte déjà ce nom.');
    const nid = saveDish(cur, { n: name, ing: form.ing.split('\n'), r: form.r, p: Number(form.p) || 0, ph: form.ph, tg: form.tg, t: form.t });
    if (!cur) toast('Plat ajouté');
    setCur(nid);
    setForm(null);
    setSure(false);
    return true;
  };
  guard.current = () => !form || save() === true;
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
      <TimeField value={form.t} onChange={(t) => setForm((f) => ({ ...f, t }))} />
      {tagGroups(s.family).map((g) => (
        <div class="field" key={g.label}>
          <span class="lbl" id={'tg-' + g.label}>{g.label === OTHER ? 'Nos catégories' : g.label}</span>
          <div class="picks" role="group" aria-labelledby={'tg-' + g.label}>
            {g.all.map((t) => (
              <button type="button" class="pick tagpick" key={t} aria-pressed={form.tg.includes(t) ? 'true' : 'false'}
                onClick={() => setForm((f) => ({ ...f, tg: f.tg.includes(t) ? f.tg.filter((x) => x !== t) : [...f.tg, t] }))}>{t}</button>
            ))}
            {adding === g.label ? (
              <form class="tagnew" onSubmit={(e) => { e.preventDefault(); newTag(g.label); }}>
                <input class="input" value={tagText} maxLength={30} placeholder="Nouvelle catégorie" aria-label={'Nouvelle catégorie : ' + g.label}
                  ref={(el) => el && !el.dataset.f && (el.dataset.f = '1', el.focus())} onInput={(e) => setTagText(e.target.value)} />
                <button type="submit" class="btn small">OK</button>
              </form>
            ) : (
              <button type="button" class="pick tagpick add" aria-label={'Ajouter une catégorie : ' + g.label} onClick={() => { setAdding(g.label); setTagText(''); }}>+</button>
            )}
          </div>
        </div>
      ))}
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
            <PhotoInput keep size={800} label="Ajouter une photo du plat" onPhoto={(p) => setForm((f) => ({ ...f, ph: [...f.ph, p].slice(0, MAX_DISH_PHOTOS) }))}>+</PhotoInput>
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

const formOf = (d) => ({ n: d ? d.n : '', p: d && d.p ? String(d.p) : '', ing: d ? (d.ing || []).join('\n') : '', r: d ? d.r || '' : '', ph: d ? [...(d.ph || [])] : [], tg: d ? [...(d.tg || [])] : [], t: d && d.t ? d.t : null });

/** Temps de préparation avec un curseur. Rester appuyé au bout droit allonge le temps au-delà du maximum ;
 *  au bout gauche, il descend minute par minute. Jusqu'à 20 min on avance d'une minute, ensuite de 5. */
function TimeField({ value, onChange }) {
  const [lo, setLo] = useState(() => Math.min(5, value || 5));
  const [hi, setHi] = useState(() => Math.max(120, value ? Math.ceil(value / 15) * 15 : 0));
  const cur = useRef(value);
  cur.current = value;
  const lim = useRef({ lo, hi });
  lim.current = { lo, hi };
  const timer = useRef(0);
  const snap = (v) => (v > 20 ? Math.round(v / 5) * 5 : Math.round(v));
  const stop = () => { clearInterval(timer.current); timer.current = 0; };
  useEffect(() => stop, []);
  const hold = () => {
    stop();
    timer.current = setInterval(() => {
      const v = cur.current, { lo: a, hi: b } = lim.current;
      if (v != null && v >= b && b < 1440) { const nb = Math.min(1440, b + 15); setHi(nb); onChange(nb); }
      else if (v != null && v <= a && a > 1) { const na = a - 1; setLo(na); onChange(na); }
    }, 350);
  };
  const v = value || 0;
  const step = (d) => {
    const base = value || 30;
    const nv = Math.max(1, Math.min(1440, d > 0 ? (base >= 20 ? snap(base) + 5 : base + 1) : (base > 20 ? snap(base) - 5 : base - 1)));
    if (nv > hi) setHi(nv);
    if (nv < lo) setLo(nv);
    onChange(nv);
  };
  const hint = !value ? 'Faites glisser pour indiquer le temps'
    : v >= hi && hi < 1440 ? 'Restez appuyé à droite pour aller plus loin'
    : v <= lo && lo > 1 ? 'Restez appuyé à gauche pour descendre à la minute'
    : v <= 20 ? 'à la minute près' : 'par 5 minutes';
  return (
    <div class="field">
      <div class="timebox">
        <div class="lblrow">
          <label for="dt" class="lbl">Temps de préparation</label>
          {value ? <b class="timeval">{fmtTime(value)}</b> : <span class="muted">non indiqué</span>}
        </div>
        <div class="timerow">
          <button type="button" class="round" aria-label="Moins de temps" onClick={() => step(-1)}>−</button>
          <input id="dt" type="range" min={lo} max={hi} step="1" value={value || Math.min(hi, Math.max(lo, 30))}
            class={value ? '' : 'unset'} aria-valuetext={value ? fmtTime(value) : 'non indiqué'}
            onInput={(e) => onChange(snap(Number(e.target.value)))}
            onPointerDown={hold} onPointerUp={stop} onPointerCancel={stop} onBlur={stop} />
          <button type="button" class="round" aria-label="Plus de temps" onClick={() => step(1)}>+</button>
        </div>
        <div class="timeends"><span>{fmtTime(lo)}</span><span>{hint}</span><span>{fmtTime(hi)}</span></div>
        {value > 0 && <button type="button" class="link" style="align-self:flex-start" onClick={() => onChange(null)}>Retirer le temps</button>}
      </div>
    </div>
  );
}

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
        <DishTags dish={d} />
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

/** Les catégories de la famille : en créer, les renommer, les supprimer (elles sont retirées des plats, pas les plats). */
function TagsSheet({ onClose, onRenamed, onDeleted }) {
  const s = useStore();
  const groups = tagGroups(s.family);
  const own = (s.family && s.family.dtags) || [];
  const [n, setN] = useState('');
  const [g, setG] = useState(OTHER);
  const [edit, setEdit] = useState(null); // { n, v } : catégorie en cours de renommage
  const [sure, setSure] = useState('');
  const [err, setErr] = useState('');
  const exists = (name, but) => groups.some((x) => x.all.some((t) => t !== but && norm(t) === norm(name)));
  const count = (t) => s.dishes.filter((d) => hasTag(d, t)).length;
  const add = () => {
    const name = n.trim();
    if (!name) return setErr('Donnez un nom à la catégorie.');
    if (exists(name)) return setErr('Cette catégorie existe déjà.');
    addDishTag(name, g);
    toast('Catégorie ajoutée');
    setN(''); setErr('');
  };
  const rename = () => {
    const name = edit.v.trim();
    if (!name) return setErr('Donnez un nom à la catégorie.');
    if (exists(name, edit.n)) return setErr('Cette catégorie existe déjà.');
    renameDishTag(edit.n, name);
    onRenamed(edit.n, name);
    setEdit(null); setErr('');
  };
  return (
    <Sheet title="Catégories" onCancel={onClose} label="Catégories des plats">
      <form class="field" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label for="tgn">Nouvelle catégorie</label>
        <div class="tagnew">
          <input id="tgn" class="input" value={n} maxLength={30} placeholder="Apéro, Barbecue, Pâtes…" onInput={(e) => { setN(e.target.value); setErr(''); }} />
          <button type="submit" class="btn small">Ajouter</button>
        </div>
        <span class="lbl" id="tgg">Ranger dans</span>
        <div class="picks" role="group" aria-labelledby="tgg">
          {groups.map((x) => (
            <button type="button" class="pick tagpick" key={x.label} aria-pressed={g === x.label ? 'true' : 'false'} onClick={() => setG(x.label)}>
              {x.label === OTHER ? 'Nos catégories' : x.label}
            </button>
          ))}
        </div>
      </form>
      {err && <div class="error" role="alert">{err}</div>}
      <section class="box">
        <h2>Créées par la famille</h2>
        {own.length ? own.map((t) => (
          <div class="tagrow" key={t.n}>
            {edit && edit.n === t.n ? (
              <form class="tagnew" onSubmit={(e) => { e.preventDefault(); rename(); }}>
                <input class="input" value={edit.v} maxLength={30} aria-label={'Nouveau nom pour ' + t.n} onInput={(e) => { setEdit({ ...edit, v: e.target.value }); setErr(''); }} />
                <button type="submit" class="btn small">OK</button>
                <button type="button" class="link" onClick={() => setEdit(null)}>Annuler</button>
              </form>
            ) : sure === t.n ? (
              <div class="tagsure">
                <span>Supprimer « {t.n} » ?{count(t.n) ? ' Elle sera retirée de ' + plural(count(t.n), 'plat') + '.' : ''}</span>
                <button type="button" class="btn small red" onClick={() => { delDishTag(t.n); onDeleted(t.n); setSure(''); }}>Supprimer</button>
                <button type="button" class="link" onClick={() => setSure('')}>Garder</button>
              </div>
            ) : (
              <>
                <span class="tagname"><b>{t.n}</b><span>{(HUES[t.g] ? t.g : 'Nos catégories') + ' · ' + plural(count(t.n), 'plat')}</span></span>
                <button type="button" class="link" aria-label={'Renommer ' + t.n} onClick={() => { setEdit({ n: t.n, v: t.n }); setSure(''); }}>Renommer</button>
                <button type="button" class="link danger-text" aria-label={'Supprimer ' + t.n} onClick={() => { setSure(t.n); setEdit(null); }}>Supprimer</button>
              </>
            )}
          </div>
        )) : <span class="muted">Pas encore de catégorie à vous. Ajoutez-en une ci-dessus.</span>}
      </section>
      <section class="box">
        <h2>Catégories de base</h2>
        <span class="dtags">{ALL_TAGS.map((t) => <span class={'dtag ' + tagHue(t, groups)} key={t}>{t}</span>)}</span>
      </section>
    </Sheet>
  );
}
