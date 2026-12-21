import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { changeQty, setItem, finishShopping } from '../lib/actions.js';
import { plural } from '../lib/util.js';
import { CheckBtn, SyncStatus, usePref, Confirm } from '../ui/common.jsx';
import { Info, Search, Down } from '../ui/icons.jsx';
import { ProductSheet } from './ProductSheet.jsx';
import { useDesktop, DeskHead } from '../ui/desk.jsx';
import { ShopsSheet } from './ShopsSheet.jsx';

export const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Produits rangés par magasin puis par rayon. */
function byShop(shops, items) {
  const known = new Set(shops.map((s) => s.id));
  const list = [...shops];
  if (items.some((i) => !known.has(i.s))) list.push({ id: '?', name: 'Autres', rays: [] });
  return list.map((s) => {
    const rays = s.rays || [];
    const its = items.filter((i) => (s.id === '?' ? !known.has(i.s) : i.s === s.id));
    const rank = (r) => (r ? (rays.indexOf(r) + 1 || rays.length + 1) : 0);
    its.sort((a, b) => rank(a.r) - rank(b.r) || (a.ord || 0) - (b.ord || 0));
    return { shop: s, items: its };
  });
}

export function Courses({ fabRef }) {
  const s = useStore();
  const [sub, setSub] = usePref('courses-sub', 'list');
  const [cartOpen, setCartOpen] = useState(false);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [shops, setShops] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [shopF, setShopF] = usePref('courses-shop', 'all');
  // Rayons repliés dans le catalogue (« magasin|rayon »), retenus sur l'appareil.
  const [folded, setFolded] = usePref('courses-folded', []);
  const desk = useDesktop();

  // Nouveau produit : dans le magasin qui en compte le plus (souvent le supermarché).
  const mainShop = () => {
    const n = (id) => s.items.filter((i) => i.s === id).length;
    return [...s.shops].sort((a, b) => n(b.id) - n(a.id))[0];
  };
  fabRef.current = () => setEdit({ n: q.trim(), s: (mainShop() || {}).id || '', r: '', q: 1, note: '', photo: '' });

  const sel = s.items.filter((i) => i.q > 0);
  const todo = sel.filter((i) => !i.got && !i.miss);
  const cart = sel.filter((i) => i.got);
  const missed = sel.filter((i) => i.miss);
  const groups = byShop(s.shops, todo).filter((g) => g.items.length);

  const nq = norm(q.trim());
  const found = nq ? s.items.filter((i) => norm(i.n).includes(nq)) : s.items;
  const catalog = byShop(s.shops, found).filter((g) => g.items.length || (!nq && g.shop.id !== '?'));
  const exact = nq && s.items.some((i) => norm(i.n) === nq);

  const listView = (
    <>
      {groups.map((g) => (
        <section class="section" key={g.shop.id}>
          <h2 class="cap">{g.shop.name}</h2>
          <div class="card">
            {g.items.map((it) => (
              <div class="row" key={it.id}>
                <CheckBtn label={'Mettre ' + it.n + ' dans le panier'} onClick={() => setItem(it, { got: true })} />
                <button type="button" class="name" style="margin-left:-2px" onClick={() => setEdit(it)}>
                  <span style="display:block">{it.n}</span>
                  {it.carried && <span class="badge" style="margin-top:3px">Reporté</span>}
                </button>
                {(it.note || it.photo) && <Info role="img" aria-label="A une note" style="flex:none;color:var(--muted)" />}
                <span class="qty">×{it.q}</span>
                <button type="button" class="missbtn" onClick={() => setItem(it, { miss: true })}>Pas trouvé</button>
              </div>
            ))}
          </div>
        </section>
      ))}
      {!todo.length && (
        <div class="empty">{sel.length ? 'Tout est dans le panier.' : 'La liste est vide.'}<br />{desk ? 'Ajoutez des produits depuis le catalogue, à droite.' : 'Ajoutez des produits depuis le Catalogue.'}</div>
      )}
      {missed.length > 0 && (
        <section class="section">
          <h2 class="cap warn">Pas trouvés · {missed.length}</h2>
          <div class="miss">
            {missed.map((it) => (
              <div class="row" key={it.id}>
                <span style="flex:1;font-weight:600">{it.n} <span class="muted" style="font-weight:500">×{it.q}</span></span>
                <button type="button" class="link" onClick={() => setItem(it, { miss: false, got: true })}>Je l’ai trouvé</button>
              </div>
            ))}
            <div class="foot">Ils resteront sur la prochaine liste de courses.</div>
          </div>
        </section>
      )}
      {cart.length > 0 && (
        <section class="section">
          {desk ? <h2 class="cap">Dans le panier · {cart.length}</h2> : (
            <button type="button" class="capbtn" aria-expanded={cartOpen ? 'true' : 'false'} onClick={() => setCartOpen(!cartOpen)}>
              <span>Dans le panier · {cart.length}</span><span>{cartOpen ? 'Masquer' : 'Afficher'}</span>
            </button>
          )}
          {(cartOpen || desk) && (
            <div class="card">
              {cart.map((it) => (
                <div class="row short" key={it.id}>
                  <CheckBtn on label={'Retirer ' + it.n + ' du panier'} onClick={() => setItem(it, { got: false })} />
                  <span class="struck">{it.n}</span>
                  <span class="muted" style="font-size:14px">×{it.q}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      {sel.length > 0 && !desk && (
        <>
          <button type="button" class="btn dark" onClick={() => setConfirm(true)}>Terminer les courses</button>
          <p class="hint">Vide la liste, sauf les produits pas trouvés.</p>
        </>
      )}
    </>
  );

  const shopsShown = desk && shopF !== 'all' ? catalog.filter((g) => g.shop.id === shopF) : catalog;
  const catView = (
    <>
      <label class={'search' + (desk ? ' soft' : '')}>
        <Search style="color:var(--muted)" />
        <input type="search" placeholder="Chercher ou ajouter un produit" aria-label="Chercher ou ajouter un produit" value={q} onInput={(e) => setQ(e.target.value)} />
        {q && <button type="button" class="link" onClick={() => setQ('')}>Effacer</button>}
      </label>
      {desk && (
        <div class="shopchips" role="group" aria-label="Magasin">
          {[{ id: 'all', name: 'Tous' }, ...s.shops].map((x) => (
            <button type="button" key={x.id} aria-pressed={shopF === x.id ? 'true' : 'false'} onClick={() => setShopF(x.id)}>{x.name}</button>
          ))}
        </div>
      )}
      {nq && !exact && (
        <button type="button" class="btn ghost" onClick={() => fabRef.current()}>Ajouter « {q.trim()} » au catalogue</button>
      )}
      {shopsShown.map((g) => {
        const n = g.items.filter((i) => i.q > 0).length;
        let last = null;
        return (
          <section class="section" key={g.shop.id}>
            <div class="shophead">
              <h2>{g.shop.name}</h2>
              <span class="small muted">{n ? n + ' sur la liste' : ''}</span>
            </div>
            <div class="card">
              {!g.items.length && <div class="catrow muted small">Aucun produit</div>}
              {g.items.map((it) => {
                const head = it.r && it.r !== last;
                last = it.r;
                const fk = g.shop.id + '|' + (it.r || '');
                const shut = !nq && it.r && folded.includes(fk);
                const rayItems = head ? g.items.filter((x) => x.r === it.r) : null;
                const rayOn = rayItems ? rayItems.filter((x) => x.q > 0).length : 0;
                return [
                  head && (
                    <button type="button" class={'ray' + (shut ? ' shut' : '')} key={'r' + it.id} aria-expanded={shut ? 'false' : 'true'}
                      onClick={() => setFolded(shut ? folded.filter((k) => k !== fk) : [...folded, fk])}>
                      <span class="rayn">{it.r}</span>
                      <span class="rayc">{rayOn ? rayOn + ' sur la liste · ' : ''}{rayItems.length}</span>
                      <Down class="raychev" />
                    </button>
                  ),
                  !shut && <div class={'catrow' + (it.q > 0 ? ' on' : '')} key={it.id}>
                    <button type="button" class="name" onClick={() => setEdit(it)}>{it.n}</button>
                    {it.q > 0 ? (
                      <div class="stepper">
                        <button type="button" aria-label={'Moins de ' + it.n} onClick={() => changeQty(it, -1)}>−</button>
                        <b>{it.q}</b>
                        <button type="button" aria-label={'Plus de ' + it.n} onClick={() => changeQty(it, 1)}>+</button>
                      </div>
                    ) : (
                      <button type="button" class="plus" aria-label={'Ajouter ' + it.n + ' à la liste'} onClick={() => changeQty(it, 1)}>+</button>
                    )}
                  </div>
                ];
              })}
            </div>
          </section>
        );
      })}
      {!desk && <button type="button" class="btn ghost" onClick={() => setShops(true)}>Gérer les magasins et rayons</button>}
    </>
  );

  const subText = todo.length ? plural(todo.length, 'produit') + ' à prendre' : 'Rien à prendre';
  return (
    <>
      {desk ? (
        <>
          <DeskHead title="Courses" sub={subText + ' · liste et catalogue côte à côte'}
            actions={sel.length > 0 && <button type="button" class="btn dark small deskbtn" onClick={() => setConfirm(true)}>Terminer les courses</button>} />
          <div class="two">
            <div class="col">
              <h2 class="coltitle">À acheter · {todo.length}</h2>
              {listView}
            </div>
            <div class="col catpanel">
              <div class="shophead" style="align-items:center">
                <h2 class="coltitle">Catalogue</h2>
                <button type="button" class="link" onClick={() => setShops(true)}>Gérer les magasins et rayons</button>
              </div>
              {catView}
            </div>
          </div>
        </>
      ) : (
        <>
          <div class="head">
            <div>
              <h1 class="title">Courses</h1>
              <div class="sub">{subText}</div>
            </div>
            <SyncStatus />
          </div>
          <div class="seg" role="group" aria-label="Affichage">
            <button type="button" aria-pressed={sub === 'cat' ? 'true' : 'false'} onClick={() => setSub('cat')}>Catalogue</button>
            <button type="button" aria-pressed={sub === 'list' ? 'true' : 'false'} onClick={() => setSub('list')}>À acheter · {todo.length}</button>
          </div>
          {sub === 'list' ? listView : catView}
        </>
      )}

      {edit && <ProductSheet item={edit} onClose={() => setEdit(null)} />}
      {shops && <ShopsSheet onClose={() => setShops(false)} />}
      {confirm && (
        <Confirm text={`La liste de courses sera vidée pour toute la famille.${missed.length ? ` ${plural(missed.length, 'produit pas trouvé', 'produits pas trouvés')} ${missed.length > 1 ? 'restent' : 'reste'} pour la prochaine fois.` : ''}`}
          action="Terminer les courses" onNo={() => setConfirm(false)} onYes={() => { setConfirm(false); setCartOpen(false); finishShopping(); }} />
      )}
    </>
  );
}
