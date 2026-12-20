import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { setMenu } from '../lib/actions.js';
import { ymd, addDays, weekStart, dayName, shortDate } from '../lib/util.js';
import { Sheet } from '../ui/common.jsx';
import { Back, Next } from '../ui/icons.jsx';
import { useDesktop, DeskHead } from '../ui/desk.jsx';

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const range = (a, b) => (a.getMonth() === b.getMonth()
  ? `Semaine du ${a.getDate()} au ${b.getDate()} ${MONTHS[b.getMonth()]}`
  : `Semaine du ${shortDate(a)} au ${shortDate(b)}`);

export function Menus() {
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
        <DeskHead title="Menus" sub="La semaine en un coup d’œil" />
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
                {x[k] || '+ Ajouter'}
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
      <h1 class="title">Menus</h1>
      <div class="weeknav">
        <button type="button" class="iconbtn" aria-label="Semaine précédente" onClick={() => setOffset(offset - 1)}><Back /></button>
        <button type="button" style="border:0;background:none;font-weight:700;padding:8px" onClick={() => setOffset(0)} aria-label="Revenir à cette semaine">{range(start, addDays(start, 6))}</button>
        <button type="button" class="iconbtn" aria-label="Semaine suivante" onClick={() => setOffset(offset + 1)}><Next /></button>
      </div>
      {days.map((x) => (
        <section class={'day' + (x.id === t0 ? ' today' : '')} key={x.id}>
          <div class="dn"><b>{dayName(x.d)}</b><span>{x.id === t0 ? 'Aujourd’hui' : shortDate(x.d)}</span></div>
          {['m', 's'].map((k) => (
            <button type="button" class="meal" key={k} onClick={() => setEdit({ id: x.id, k, v: x[k], title: `${label[k]} · ${dayName(x.d)} ${shortDate(x.d)}` })}>
              <span>{label[k]}</span><span class={x[k] ? '' : 'none'}>{x[k] || 'Ajouter'}</span>
            </button>
          ))}
        </section>
      ))}
      {edit && <MenuSheet edit={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function MenuSheet({ edit, onClose }) {
  const [v, setV] = useState(edit.v);
  const save = () => { setMenu(edit.id, edit.k, v); onClose(); };
  return (
    <Sheet title={edit.title} onCancel={onClose} onSave={save} label={'Menu du ' + edit.title}>
      <form class="field" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label for="mv">Au menu</label>
        <input id="mv" class="input" value={v} maxLength={200} placeholder="Quelques mots…" onInput={(e) => setV(e.target.value)} />
      </form>
      {edit.v && <button type="button" class="btn red" onClick={() => { setMenu(edit.id, edit.k, ''); onClose(); }}>Effacer ce repas</button>}
    </Sheet>
  );
}
