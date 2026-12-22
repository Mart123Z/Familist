import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { setMenu } from '../lib/actions.js';
import { ymd, addDays, weekStart, dayName, shortDate } from '../lib/util.js';
import { Sheet, usePref } from '../ui/common.jsx';
import { Back, Next, Info } from '../ui/icons.jsx';
import { Dishes, DishDetails, findDish, searchDishes, hasInfo, dishMeta } from './Dishes.jsx';
import { useDesktop, DeskHead } from '../ui/desk.jsx';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const range = (a, b) => (a.getMonth() === b.getMonth()
  ? `Semaine du ${a.getDate()} au ${b.getDate()} ${MONTHS[b.getMonth()]}`
  : `Semaine du ${shortDate(a)} au ${shortDate(b)}`);

/** Première photo du plat enregistré qui porte ce nom, s'il y en a une. */
const photoOf = (dishes, text) => {
  const d = text && findDish(dishes, text);
  return d && d.ph && d.ph[0];
};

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
    return { d, id, m: (s.menus[id] || {}).m || '', s: (s.menus[id] || {}).s || '' };
  });
  const label = { m: 'Midi', s: 'Soir' };
  const desk = useDesktop();
  const open = (x, k) => setEdit({ id: x.id, k, v: x[k], title: `${label[k]} · ${dayName(x.d)} ${shortDate(x.d)}` });
  const weekNav = (
    <div class={desk ? 'weeknav desk' : 'weeknav'}>
      <button type="button" class="iconbtn" aria-label="Semaine précédente" onClick={() => setOffset(offset - 1)}><Back /></button>
      <button type="button" style="border:0;background:none;font-weight:700;padding:8px" onClick={() => setOffset(0)} aria-label="Revenir à cette semaine">{range(start, addDays(start, 6))}</button>
      <button type="button" class="iconbtn" aria-label="Semaine suivante" onClick={() => setOffset(offset + 1)}><Next /></button>
    </div>
  );

  if (desk) {
    return (
      <>
        <DeskHead title="Repas" sub="La semaine en un coup d’œil" />
        {seg}
        {weekNav}
        <div class="weekgrid" role="grid" aria-label="Menus de la semaine">
          <span />
          {days.map((x) => (
            <div key={x.id} class="wd"><b>{dayName(x.d)}</b><div class={x.id === t0 ? 'today' : ''}>{x.id === t0 ? 'Aujourd’hui' : shortDate(x.d)}</div></div>
          ))}
          {['m', 's'].map((k) => [
            <span class="wl" key={'l' + k}>{label[k]}</span>,
            ...days.map((x) => (
              <button type="button" key={k + x.id} class={'wcell' + (x.id === t0 ? ' today' : '') + (x[k] ? '' : ' none')}
                aria-label={`${label[k]} ${dayName(x.d)} ${shortDate(x.d)} : ${x[k] || 'vide'}`} onClick={() => open(x, k)}>
                {photoOf(s.dishes, x[k]) && <img class="wphoto" src={photoOf(s.dishes, x[k])} alt="" />}
                <span>{x[k] || '+ Ajouter'}</span>
              </button>
            ))
          ])}
        </div>
        <p class="note" style="margin:0">Cliquez sur une case pour écrire le repas.</p>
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
      {/* Toute la semaine sur un seul écran de téléphone : une ligne par jour, midi et soir côte à côte. */}
      <div class="wkm" role="grid" aria-label="Menus de la semaine">
        <div class="wkh" role="row"><span /><span>Midi</span><span>Soir</span></div>
        {days.map((x) => (
          <div class={'wkr' + (x.id === t0 ? ' today' : '')} role="row" key={x.id}>
            <div class="wkd"><b>{dayName(x.d).slice(0, 3)}</b><span>{x.d.getDate()}</span></div>
            {['m', 's'].map((k) => (
              <button type="button" class={'wkc' + (x[k] ? '' : ' none')} key={k} onClick={() => open(x, k)}
                aria-label={`${label[k]} ${dayName(x.d)} ${shortDate(x.d)} : ${x[k] || 'vide'}`}>
                {photoOf(s.dishes, x[k]) && <img class="wkphoto" src={photoOf(s.dishes, x[k])} alt="" />}
                <span>{x[k] || '+'}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {edit && <MenuSheet edit={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

/** Écrire un repas. En tapant, les plats déjà enregistrés par la famille s'affichent sous le champ ;
 *  le bouton « i » ouvre leurs ingrédients et leur recette. Un texte libre reste possible. */
function MenuSheet({ edit, onClose }) {
  const s = useStore();
  const [v, setV] = useState(edit.v);
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const save = () => { setMenu(edit.id, edit.k, v); onClose(); };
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
  const sugg = open ? searchDishes(s.dishes, v).filter((d) => d !== match) : [];
  return (
    <Sheet title={edit.title} onCancel={onClose} onSave={save} label={'Menu du ' + edit.title}>
      <form class="field" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label for="mv">Au menu</label>
        <div class="acin">
          <input id="mv" class="input" value={v} maxLength={200} placeholder="Quelques mots…" autoComplete="off"
            aria-describedby={sugg.length ? 'mv-sugg' : undefined}
            onInput={(e) => { setV(e.target.value); setOpen(true); }} />
          {hasInfo(match) && (
            <button type="button" class="ibtn" aria-label={'Ingrédients et recette : ' + match.n} onClick={() => setInfo(match.id)}><Info /></button>
          )}
        </div>
        {sugg.length > 0 && (
          <div class="sugg" id="mv-sugg" aria-label="Plats déjà enregistrés">
            {sugg.map((d) => (
              <div class="suggrow" key={d.id}>
                {d.ph && d.ph[0] && <img class="dishthumb sm" src={d.ph[0]} alt="" />}
                <button type="button" class="suggname" onClick={() => { setV(d.n); setOpen(false); }}>
                  <b>{d.n}</b>
                  {dishMeta(d, s.members) && <span>{dishMeta(d, s.members)}</span>}
                </button>
                {hasInfo(d) && (
                  <button type="button" class="ibtn" aria-label={'Ingrédients et recette : ' + d.n} onClick={() => setInfo(d.id)}><Info /></button>
                )}
              </div>
            ))}
          </div>
        )}
      </form>
      {edit.v && <button type="button" class="btn red" onClick={() => { setMenu(edit.id, edit.k, ''); onClose(); }}>Effacer ce repas</button>}
    </Sheet>
  );
}
