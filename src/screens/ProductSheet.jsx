import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { saveItem, deleteItem } from '../lib/actions.js';
import { Sheet, PhotoInput, PhotoViewer, Confirm, toast } from '../ui/common.jsx';
import { Camera } from '../ui/icons.jsx';
import { addLeaveGuard } from '../lib/driveAuth.js';

/** Fiche produit : nom, magasin, rayon, quantité, note et photo. */
export function ProductSheet({ item, onClose }) {
  const s = useStore();
  const live = item.id ? s.items.find((i) => i.id === item.id) || item : item;
  const [f, setF] = useState({ n: live.n || '', s: live.s || (s.shops[0] || {}).id || '', r: live.r || '', q: live.q || 0, note: live.note || '', photo: live.photo || '' });
  const [view, setView] = useState(false);
  const [del, setDel] = useState(false);
  const set = (p) => setF({ ...f, ...p });
  const shop = s.shops.find((x) => x.id === f.s);
  const rays = (shop && shop.rays) || [];

  const guard = useRef();
  useEffect(() => addLeaveGuard(() => guard.current()), []);
  const write = () => {
    if (!f.n.trim()) { toast('Donnez un nom au produit.'); return false; }
    const data = { n: f.n.trim(), s: f.s, r: rays.includes(f.r) ? f.r : '', note: f.note.trim(), photo: f.photo, q: f.q };
    if (item.id) {
      const patch = { ...data };
      delete patch.q;
      if (f.q !== (live.q || 0)) {
        patch.q = f.q;
        if (!f.q) Object.assign(patch, { got: false, miss: false, carried: false });
      }
      saveItem({ id: item.id, ...patch });
    } else saveItem(data);
    return true;
  };
  const save = () => { if (write()) onClose(); };
  // Aller chez Google change de page sur iPhone : le produit est enregistré avant, sans fermer la fiche.
  guard.current = write;

  return (
    <Sheet title="Produit" onCancel={onClose} onSave={save}>
      <div class="field">
        <label for="pn">Nom</label>
        <input id="pn" class="input" value={f.n} maxLength={80} onInput={(e) => set({ n: e.target.value })} />
      </div>
      <div class="grid2">
        <div class="field">
          <label for="ps">Magasin</label>
          <select id="ps" class="input" value={f.s} onChange={(e) => set({ s: e.target.value, r: '' })}>
            {s.shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div class="field">
          <label for="pr">Rayon</label>
          <select id="pr" class="input" value={f.r} disabled={!rays.length} onChange={(e) => set({ r: e.target.value })}>
            <option value="">{rays.length ? 'Sans rayon' : 'Aucun'}</option>
            {rays.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
      </div>
      <div class="qtyrow">
        <span>Quantité sur la liste</span>
        <div class="stepper big">
          <button type="button" aria-label="Moins" onClick={() => set({ q: Math.max(0, f.q - 1) })}>−</button>
          <b>{f.q}</b>
          <button type="button" aria-label="Plus" onClick={() => set({ q: f.q + 1 })}>+</button>
        </div>
      </div>
      <div class="field">
        <label for="pi">Note pour celui qui fait les courses</label>
        <textarea id="pi" class="input" maxLength={300} value={f.note} onInput={(e) => set({ note: e.target.value })} />
      </div>
      <div class="field">
        <span class="lbl">Photo</span>
        <div style="display:flex;gap:10px">
          {f.photo && (
            <button type="button" class="photo" style="width:96px;height:96px;border-radius:14px" aria-label="Voir la photo" onClick={() => setView(true)}>
              <img src={f.photo} alt="" />
            </button>
          )}
          <PhotoInput keep class="addwide" label="Prendre ou choisir une photo" onPhoto={(photo) => set({ photo })}>
            <span style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:16px"><Camera />{f.photo ? 'Remplacer' : 'Prendre ou choisir'}</span>
          </PhotoInput>
        </div>
      </div>
      {live.by && <div class="note">Ajouté par {live.by}</div>}
      {item.id && <button type="button" class="btn red" style="padding:14px" onClick={() => setDel(true)}>Supprimer du catalogue</button>}
      {view && <PhotoViewer src={f.photo} onClose={() => setView(false)} onRemove={() => set({ photo: '' })} />}
      {del && <Confirm text={`Supprimer « ${live.n} » du catalogue pour toute la famille ?`} onNo={() => setDel(false)} onYes={() => { deleteItem(live); onClose(); }} />}
    </Sheet>
  );
}
