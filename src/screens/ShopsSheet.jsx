import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { saveShop, deleteShop, renameRay } from '../lib/actions.js';
import { Sheet, Prompt, Confirm } from '../ui/common.jsx';
import { Up, Down, Next } from '../ui/icons.jsx';

/** Gérer les magasins (ordre, nom) et leurs rayons. */
export function ShopsSheet({ onClose }) {
  const s = useStore();
  const [open, setOpen] = useState(null); // id du magasin ouvert
  const [ask, setAsk] = useState(null); // { title, label, value, save }
  const [conf, setConf] = useState(null);
  const shop = s.shops.find((x) => x.id === open);

  const move = (arr, i, d, apply) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return;
    apply(i, j);
  };
  const moveShop = (i, d) => move(s.shops, i, d, (a, b) => {
    const A = s.shops[a], B = s.shops[b];
    saveShop({ id: A.id, ord: B.ord });
    saveShop({ id: B.id, ord: A.ord === B.ord ? A.ord + (d > 0 ? 1 : -1) : A.ord });
  });
  const moveRay = (i, d) => move(shop.rays, i, d, (a, b) => {
    const rays = [...shop.rays];
    [rays[a], rays[b]] = [rays[b], rays[a]];
    saveShop({ id: shop.id, rays });
  });
  const count = (sid, r) => s.items.filter((i) => i.s === sid && (r === undefined || i.r === r)).length;

  return (
    <Sheet title={shop ? shop.name : 'Magasins et rayons'} onCancel={shop ? () => setOpen(null) : onClose} label="Gérer les magasins et rayons">
      {!shop && (
        <>
          <div class="card">
            {s.shops.map((x, i) => (
              <div class="row" key={x.id} style="gap:6px;padding-right:6px">
                <button type="button" class="name" onClick={() => setOpen(x.id)}>
                  {x.name}
                  <span class="small muted" style="display:block;font-weight:500">{count(x.id)} produits{x.rays && x.rays.length ? ' · ' + x.rays.length + ' rayons' : ''}</span>
                </button>
                <button type="button" class="iconbtn" aria-label={'Monter ' + x.name} disabled={!i} onClick={() => moveShop(i, -1)}><Up /></button>
                <button type="button" class="iconbtn" aria-label={'Descendre ' + x.name} disabled={i === s.shops.length - 1} onClick={() => moveShop(i, 1)}><Down /></button>
                <button type="button" class="iconbtn" aria-label={'Ouvrir ' + x.name} onClick={() => setOpen(x.id)}><Next /></button>
              </div>
            ))}
          </div>
          <button type="button" class="btn ghost" onClick={() => setAsk({
            title: 'Nouveau magasin', label: 'Nom du magasin', value: '',
            save: (name) => saveShop({ name, rays: [], ord: Date.now() })
          })}>Ajouter un magasin</button>
        </>
      )}
      {shop && (
        <>
          <section class="section">
            <h2 class="cap">Rayons</h2>
            <div class="card">
              {!(shop.rays || []).length && <div class="row muted">Pas de rayon : les produits sont dans une seule liste.</div>}
              {(shop.rays || []).map((r, i) => (
                <div class="row" key={r} style="gap:6px;padding-right:6px">
                  <button type="button" class="name" onClick={() => setAsk({
                    title: 'Renommer le rayon', label: 'Nom du rayon', value: r,
                    save: (name) => name !== r && !shop.rays.includes(name) && renameRay(shop, r, name)
                  })}>{r}<span class="small muted" style="display:block;font-weight:500">{count(shop.id, r)} produits</span></button>
                  <button type="button" class="iconbtn" aria-label={'Monter ' + r} disabled={!i} onClick={() => moveRay(i, -1)}><Up /></button>
                  <button type="button" class="iconbtn" aria-label={'Descendre ' + r} disabled={i === shop.rays.length - 1} onClick={() => moveRay(i, 1)}><Down /></button>
                  <button type="button" class="link danger-text" style="padding:8px" onClick={() => setConf({
                    text: `Supprimer le rayon « ${r} » ? Ses produits restent dans le magasin, sans rayon.`,
                    yes: () => renameRay(shop, r, '')
                  })}>Retirer</button>
                </div>
              ))}
            </div>
          </section>
          <button type="button" class="btn ghost" onClick={() => setAsk({
            title: 'Nouveau rayon', label: 'Nom du rayon', value: '',
            save: (name) => !(shop.rays || []).includes(name) && saveShop({ id: shop.id, rays: [...(shop.rays || []), name] })
          })}>Ajouter un rayon</button>
          <button type="button" class="btn ghost" onClick={() => setAsk({
            title: 'Renommer le magasin', label: 'Nom du magasin', value: shop.name,
            save: (name) => saveShop({ id: shop.id, name })
          })}>Renommer le magasin</button>
          <button type="button" class="btn red" onClick={() => setConf({
            text: `Supprimer « ${shop.name} » et ses ${count(shop.id)} produits pour toute la famille ?`,
            yes: () => { deleteShop(shop); setOpen(null); }
          })}>Supprimer le magasin</button>
        </>
      )}
      {ask && <Prompt title={ask.title} label={ask.label} value={ask.value} onCancel={() => setAsk(null)} onSave={(v) => { ask.save(v); setAsk(null); }} />}
      {conf && <Confirm text={conf.text} onNo={() => setConf(null)} onYes={() => { conf.yes(); setConf(null); }} />}
    </Sheet>
  );
}
