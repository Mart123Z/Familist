import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { setMeal, MAX_MEAL_DISHES } from '../lib/actions.js';
import { ymd, addDays, weekStart, dayName, shortDate } from '../lib/util.js';
import { Sheet, usePref, Avatar } from '../ui/common.jsx';
import { Back, Next, Info, Up, Down } from '../ui/icons.jsx';
import { Dishes, DishDetails, DishTags, findDish, searchDishes, hasInfo, dishMeta, slotTag, hasTag } from './Dishes.jsx';
import { useDesktop, useWide, tapWord, DeskHead } from '../ui/desk.jsx';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const range = (a, b) => (a.getMonth() === b.getMonth()
  ? `Semaine du ${a.getDate()} au ${b.getDate()} ${MONTHS[b.getMonth()]}`
  : `Semaine du ${shortDate(a)} au ${shortDate(b)}`);

/** Qui mange, qui cuisine et les invités d'un repas. */
const mealOf = (doc, k) => ({ e: doc[k + 'e'] || [], c: doc[k + 'c'] || '', g: doc[k + 'g'] || 0 });
const hasPeople = (m) => m.e.length > 0 || !!m.c || m.g > 0;
const countOf = (m) => m.e.length + m.g;
const peopleText = (m, members) => {
  if (!hasPeople(m)) return '';
  const cook = m.c && members.find((x) => x.id === m.c);
  return (cook ? `, cuisine : ${cook.name}` : '') + (countOf(m) ? `, ${countOf(m)} ${countOf(m) > 1 ? 'personnes' : 'personne'}` : '');
};

/** Petites photos de profil rondes sous le plat : celui qui cuisine (entouré) puis ceux qui mangent, et le nombre. */
function People({ meal, members }) {
  if (!hasPeople(meal)) return null;
  const ids = [...(meal.c ? [meal.c] : []), ...meal.e.filter((id) => id !== meal.c)];
  const ppl = ids.map((id) => members.find((m) => m.id === id)).filter(Boolean);
  const shown = ppl.slice(0, 4);
  const n = countOf(meal);
  return (
    <span class="ppl" aria-hidden="true">
      <span class="pplav">
        {shown.map((m) => (
          <span class={'pplone' + (m.id === meal.c ? ' cook' : '')} key={m.id}><Avatar name={m.name} color={m.color} av={m.av} size="xs" /></span>
        ))}
        {ppl.length > shown.length && <span class="pplmore">+{ppl.length - shown.length}</span>}
      </span>
      {n > 0 && <span class="ppln">{n}</span>}
    </span>
  );
}

/** Les plats d'un repas, dans l'ordre. Les repas écrits avant les listes n'ont qu'un texte : un seul plat. */
export const mealItems = (doc, k) => {
  const l = clean(doc[k + 'l']);
  return l.length ? l : clean(doc[k]);
};
/** Texte ou liste (les menus importés de l'ancienne app sont parfois des listes) → liste de textes non vides. */
const clean = (v) => (Array.isArray(v) ? v : v == null ? [] : [v])
  .map((x) => (typeof x === 'string' ? x : x == null ? '' : String(x)).trim()).filter(Boolean);

/** Photo principale du premier plat enregistré du repas qui en a une. */
const photoOf = (dishes, items) => {
  for (const t of items) {
    const d = findDish(dishes, t);
    if (d && d.ph && d.ph[0]) return d.ph[0];
  }
  return null;
};

/** Les plats d'une case de la semaine : un seul plat garde plusieurs lignes, plusieurs plats ont une ligne chacun. */
function MealText({ items, max, empty }) {
  if (!items.length) return <span class="wktx">{empty}</span>;
  if (items.length === 1) return <span class="wktx">{items[0]}</span>;
  const shown = items.length > max ? items.slice(0, max - 1) : items;
  return (
    <span class="wkl">
      {shown.map((t, i) => <span class="wki" key={i}>{t}</span>)}
      {shown.length < items.length && <span class="wki more">+{items.length - shown.length} autre{items.length - shown.length > 1 ? 's' : ''}</span>}
    </span>
  );
}

export function Menus() {
  const s = useStore();
  const [view, setView] = usePref('repas-view', 'week');
  const desk = useDesktop();
  // Deux vues : le menu de la semaine et les plats enregistrés par la famille.
  const seg = (
    <div class="seg mini" role="group" aria-label="Affichage">
      <button type="button" aria-pressed={view !== 'dishes' ? 'true' : 'false'} onClick={() => setView('week')}>Semaine</button>
      <button type="button" aria-pressed={view === 'dishes' ? 'true' : 'false'} onClick={() => setView('dishes')}>Plats · {s.dishes.length}</button>
    </div>
  );
  if (view === 'dishes') {
    return (
      <>
        {desk ? <><DeskHead title="Repas" sub="Les plats de la famille, avec ingrédients et recette" />{seg}</>
          : <div class="head"><h1 class="title">Repas</h1>{seg}</div>}
        <Dishes />
      </>
    );
  }
  return <Week seg={seg} />;
}

function Week({ seg }) {
  const s = useStore();
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState(null);
  const today = new Date();
  const start = addDays(weekStart(today), offset * 7);
  const t0 = ymd(today);
  const days = [...Array(7)].map((_, i) => {
    const d = addDays(start, i);
    const id = ymd(d);
    const doc = s.menus[id] || {};
    const m = mealItems(doc, 'm'), sl = mealItems(doc, 's');
    return { d, id, doc, m: m.join(' · '), s: sl.join(' · '), L: { m, s: sl } };
  });
  const label = { m: 'Midi', s: 'Soir' };
  const desk = useDesktop();
  const wide = useWide();
  const open = (x, k) => setEdit({ id: x.id, k, l: x.L[k], meal: mealOf(x.doc, k), title: `${label[k]} · ${dayName(x.d)} ${shortDate(x.d)}` });
  const say = (x, k) => `${label[k]} ${dayName(x.d)} ${shortDate(x.d)} : ${x[k] || 'vide'}${peopleText(mealOf(x.doc, k), s.members)}`;
  const weekNav = (
    <div class={desk ? 'weeknav desk' : 'weeknav'}>
      <button type="button" class="iconbtn" aria-label="Semaine précédente" onClick={() => setOffset(offset - 1)}><Back /></button>
      <button type="button" style="border:0;background:none;font-weight:700;padding:8px" onClick={() => setOffset(0)} aria-label="Revenir à cette semaine">{range(start, addDays(start, 6))}</button>
      <button type="button" class="iconbtn" aria-label="Semaine suivante" onClick={() => setOffset(offset + 1)}><Next /></button>
    </div>
  );

  // Toute la semaine sur un seul écran (téléphone, iPad en portrait) : une ligne par jour, midi et soir côte à côte.
  const rows = (
    <div class="wkm" role="grid" aria-label="Menus de la semaine">
      <div class="wkh" role="row"><span /><span>Midi</span><span>Soir</span></div>
      {days.map((x) => (
        <div class={'wkr' + (x.id === t0 ? ' today' : '')} role="row" key={x.id}>
          <div class="wkd"><b>{dayName(x.d).slice(0, 3)}</b><span>{x.d.getDate()}</span></div>
          {['m', 's'].map((k) => (
            <button type="button" class={'wkc' + (x[k] ? '' : ' none')} key={k} onClick={() => open(x, k)}
              aria-label={say(x, k)}>
              {photoOf(s.dishes, x.L[k]) && <img class="wkphoto" src={photoOf(s.dishes, x.L[k])} alt="" />}
              <span class="wkt">
                <MealText items={x.L[k]} max={hasPeople(mealOf(x.doc, k)) ? 2 : 3} empty="+" />
                <People meal={mealOf(x.doc, k)} members={s.members} />
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );

  if (desk) {
    return (
      <>
        <DeskHead title="Repas" sub="La semaine en un coup d’œil" />
        {seg}
        {weekNav}
        {wide ? <div class="weekgrid" role="grid" aria-label="Menus de la semaine">
          <span />
          {days.map((x) => (
            <div key={x.id} class="wd"><b>{dayName(x.d)}</b><div class={x.id === t0 ? 'today' : ''}>{x.id === t0 ? 'Aujourd’hui' : shortDate(x.d)}</div></div>
          ))}
          {['m', 's'].map((k) => [
            <span class="wl" key={'l' + k}>{label[k]}</span>,
            ...days.map((x) => (
              <button type="button" key={k + x.id} class={'wcell' + (x.id === t0 ? ' today' : '') + (x[k] ? '' : ' none')}
                aria-label={say(x, k)} onClick={() => open(x, k)}>
                {photoOf(s.dishes, x.L[k]) && <img class="wphoto" src={photoOf(s.dishes, x.L[k])} alt="" />}
                {x.L[k].length > 1 ? (
                  <ol class="wlist">{x.L[k].map((t, i) => <li key={i}>{t}</li>)}</ol>
                ) : <span>{x[k] || '+ Ajouter'}</span>}
                <People meal={mealOf(x.doc, k)} members={s.members} />
              </button>
            ))
          ])}
        </div> : rows}
        <p class="note" style="margin:0">{tapWord()} une case pour écrire le repas.</p>
        {edit && <MenuSheet edit={edit} onClose={() => setEdit(null)} />}
      </>
    );
  }

  return (
    <>
      <div class="head"><h1 class="title">Repas</h1>{seg}</div>
      <div class="weeknav">
        <button type="button" class="iconbtn" aria-label="Semaine précédente" onClick={() => setOffset(offset - 1)}><Back /></button>
        <button type="button" style="border:0;background:none;font-weight:700;padding:8px" onClick={() => setOffset(0)} aria-label="Revenir à cette semaine">{range(start, addDays(start, 6))}</button>
        <button type="button" class="iconbtn" aria-label="Semaine suivante" onClick={() => setOffset(offset + 1)}><Next /></button>
      </div>
      {rows}
      {edit && <MenuSheet edit={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

/** Écrire un repas. En tapant, les plats déjà enregistrés par la famille s'affichent sous le champ ;
 *  le bouton « i » ouvre leurs ingrédients et leur recette. Un texte libre reste possible. */
function MenuSheet({ edit, onClose }) {
  const s = useStore();
  const [l, setL] = useState(edit.l); // les plats du repas, dans l'ordre
  const [v, setV] = useState('');
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const [e, setE] = useState(edit.meal.e);
  const [c, setC] = useState(edit.meal.c);
  const [g, setG] = useState(edit.meal.g);
  // Un texte tapé mais pas encore ajouté compte aussi : on n'oublie rien en enregistrant.
  const save = () => { setMeal(edit.id, edit.k, { l: v.trim() ? [...l, v] : l, e, c, g }); onClose(); };
  const full = l.length >= MAX_MEAL_DISHES;
  const add = (t) => { if (t.trim() && !full) setL([...l, t.trim()]); setV(''); };
  const move = (i, d) => { const x = [...l]; [x[i], x[i + d]] = [x[i + d], x[i]]; setL(x); };
  const members = s.members;
  const toggle = (id) => setE(e.includes(id) ? e.filter((x) => x !== id) : [...e, id]);
  const everyone = members.length > 0 && members.every((m) => e.includes(m.id));
  const n = e.length + g;
  // Le « i » affiche le plat dans la même feuille ; « Retour » revient au repas en cours d'écriture.
  const shown = info && s.dishes.find((d) => d.id === info);
  if (shown) {
    return (
      <Sheet title={edit.title} onCancel={onClose} label={'Plat : ' + shown.n}>
        <button type="button" class="link" style="align-self:flex-start" onClick={() => setInfo(null)}>‹ Retour au repas</button>
        <DishDetails dish={shown} />
      </Sheet>
    );
  }
  const match = findDish(s.dishes, v);
  // Les plats marqués « Midi » ou « Soir » (selon le repas) passent en premier. Champ vide : on propose ces plats-là.
  const tag = slotTag(edit.k);
  const first = (l) => [...l.filter((d) => hasTag(d, tag)), ...l.filter((d) => !hasTag(d, tag))];
  const chosen = (d) => l.some((t) => findDish([d], t));
  const ideas = !v.trim() && (open || !l.length) ? s.dishes.filter((d) => hasTag(d, tag) && !chosen(d)).slice(0, 6) : [];
  const sugg = ideas.length ? ideas : open && v.trim() ? first(searchDishes(s.dishes, v, { max: 50 })).filter((d) => d !== match).slice(0, 6) : [];
  return (
    <Sheet title={edit.title} onCancel={onClose} onSave={save} label={'Menu du ' + edit.title}>
      <form class="field" onSubmit={(e) => { e.preventDefault(); v.trim() ? add(v) : save(); }}>
        <label for="mv">Au menu{l.length > 1 ? ' · ' + l.length + ' plats' : ''}</label>
        {l.length > 0 && (
          <ol class="mlist" aria-label="Plats du repas">
            {l.map((t, i) => {
              const d = findDish(s.dishes, t);
              return (
                <li class="mlrow" key={i + t}>
                  {d && d.ph && d.ph[0] ? <img class="dishthumb sm" src={d.ph[0]} alt="" /> : <span class="mlnum" aria-hidden="true">{i + 1}</span>}
                  <span class="mlname">{t}</span>
                  {hasInfo(d) && <button type="button" class="ibtn" aria-label={'Ingrédients et recette : ' + d.n} onClick={() => setInfo(d.id)}><Info /></button>}
                  {l.length > 1 && <>
                    <button type="button" class="iconbtn sm" aria-label={'Monter ' + t} disabled={!i} onClick={() => move(i, -1)}><Up /></button>
                    <button type="button" class="iconbtn sm" aria-label={'Descendre ' + t} disabled={i === l.length - 1} onClick={() => move(i, 1)}><Down /></button>
                  </>}
                  <button type="button" class="iconbtn sm" aria-label={'Retirer ' + t} onClick={() => setL(l.filter((_, k) => k !== i))}>✕</button>
                </li>
              );
            })}
          </ol>
        )}
        <div class="acin addrow">
          <input id="mv" class="input" value={v} maxLength={200} placeholder={l.length ? (full ? 'Le repas est complet' : 'Ajouter un autre plat…') : 'Quelques mots…'}
            autoComplete="off" disabled={full} enterKeyHint="done"
            aria-describedby={sugg.length ? 'mv-sugg' : undefined}
            onFocus={() => setOpen(true)}
            onInput={(e) => { setV(e.target.value); setOpen(true); }} />
          {v.trim() && <button type="submit" class="btn small">Ajouter</button>}
          {hasInfo(match) && (
            <button type="button" class="ibtn" aria-label={'Ingrédients et recette : ' + match.n} onClick={() => setInfo(match.id)}><Info /></button>
          )}
        </div>
        {sugg.length > 0 && (<>
          {ideas.length > 0 && <span class="lbl">Idées pour {edit.k === 's' ? 'un soir' : 'un midi'}</span>}
          <div class="sugg" id="mv-sugg" aria-label={ideas.length ? 'Plats ' + (edit.k === 's' ? 'du soir' : 'du midi') : 'Plats déjà enregistrés'}>
            {sugg.map((d) => (
              <div class="suggrow" key={d.id}>
                {d.ph && d.ph[0] && <img class="dishthumb sm" src={d.ph[0]} alt="" />}
                <button type="button" class="suggname" aria-label={'Ajouter ' + d.n} onClick={() => add(d.n)}>
                  <b>{d.n}</b>
                  {dishMeta(d, s.members) && <span>{dishMeta(d, s.members)}</span>}
                  <DishTags dish={d} />
                </button>
                {hasInfo(d) && (
                  <button type="button" class="ibtn" aria-label={'Ingrédients et recette : ' + d.n} onClick={() => setInfo(d.id)}><Info /></button>
                )}
              </div>
            ))}
          </div>
        </>)}
      </form>
      <div class="field">
        <span class="lbl" id="who-cook">Qui cuisine ?</span>
        <div class="picks" role="group" aria-labelledby="who-cook">
          {members.map((m) => (
            <button type="button" class="pick" key={m.id} aria-pressed={c === m.id ? 'true' : 'false'} onClick={() => setC(c === m.id ? '' : m.id)}>
              <Avatar name={m.name} color={m.color} av={m.av} size="xs" />{m.name}
            </button>
          ))}
        </div>
      </div>
      <div class="field">
        <div class="lblrow">
          <span class="lbl" id="who-eat">Qui mange ? · {n} {n > 1 ? 'personnes' : 'personne'}</span>
          <button type="button" class="link" onClick={() => setE(everyone ? [] : members.map((m) => m.id))}>{everyone ? 'Personne' : 'Tout le monde'}</button>
        </div>
        <div class="picks" role="group" aria-labelledby="who-eat">
          {members.map((m) => (
            <button type="button" class="pick" key={m.id} aria-pressed={e.includes(m.id) ? 'true' : 'false'} onClick={() => toggle(m.id)}>
              <Avatar name={m.name} color={m.color} av={m.av} size="xs" />{m.name}
            </button>
          ))}
        </div>
        <div class="qtyrow">
          <span>Invités en plus</span>
          <div class="stepper">
            <button type="button" aria-label="Un invité de moins" onClick={() => setG(Math.max(0, g - 1))}>−</button>
            <b aria-live="polite">{g}</b>
            <button type="button" aria-label="Un invité de plus" onClick={() => setG(Math.min(99, g + 1))}>+</button>
          </div>
        </div>
      </div>
      {(edit.l.length > 0 || hasPeople(edit.meal)) && (
        <button type="button" class="btn red" onClick={() => { setMeal(edit.id, edit.k, { l: [] }); onClose(); }}>Effacer ce repas</button>
      )}
    </Sheet>
  );
}
