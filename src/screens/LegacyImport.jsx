import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { guessPeople, planImport, runImport } from '../lib/legacyImport.js';
import { toast } from '../ui/common.jsx';

/** Aperçu et import des données de l'ancienne application (dans la feuille « Importer »). */
export function LegacyPreview({ old, onClose }) {
  const s = useStore();
  const [me, setMe] = useState(() => (guessPeople(old, s.members).find((p) => p.memberId === s.user.uid) || {}).pid || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const people = guessPeople(old, s.members);
  const plan = planImport(old, s, people, me);
  const shared = plan.shops.length + plan.rays.length + plan.itemsNew.length + plan.itemsChanged.length + plan.menus.length + plan.famTasks.length;
  const total = shared + plan.myTasks.length;

  const go = async () => {
    setBusy(true);
    try {
      const n = await runImport(plan);
      toast(`${n} éléments importés.`);
      onClose();
    } catch (x) {
      setErr('Import interrompu : ' + (x.code || x.message));
      setBusy(false);
    }
  };

  return (
    <>
      <p style="margin:0;font-weight:700">Export de l’ancienne application</p>
      <label class="setting">
        <span>Qui étiez-vous dans l’ancienne app ?</span>
        <select value={me} onChange={(e) => setMe(e.target.value)}>
          <option value="">Personne</option>
          {people.map((p) => <option key={p.pid} value={p.pid}>{p.name}</option>)}
        </select>
      </label>
      <section class="card pad" style="gap:4px">
        <h2 style="margin:0 0 4px;font-size:16px">Partagé avec la famille</h2>
        <div>{plan.itemsNew.length} produits ajoutés · {plan.itemsChanged.length} produits mis à jour{plan.shops.length ? ` · ${plan.shops.length} magasin(s) : ${plan.shops.map((x) => x.name).join(', ')}` : ''}</div>
        <div>{plan.menus.length} jours de menus</div>
        <div>{plan.famTasks.length} tâches de la famille ({plan.famTasks.filter((t) => !t.archived).length} non archivées)</div>
        <h2 style="margin:10px 0 4px;font-size:16px">Privé, visible de vous seul</h2>
        <div>{plan.myTasks.length} tâches pro ({plan.myTasks.filter((t) => !t.archived).length} non archivées), dans votre liste « Pro »</div>
        {plan.skipped > 0 && <div class="muted" style="font-size:14px">{plan.skipped} élément(s) déjà présent(s), ignoré(s).</div>}
        {people.some((p) => !p.memberId) && (
          <div class="muted" style="font-size:14px">Sans compte dans la famille : {people.filter((p) => !p.memberId).map((p) => p.name).join(', ')}. Leurs tâches attribuées restent sans personne.</div>
        )}
      </section>
      <button type="button" class="btn" disabled={busy || !total} onClick={go}>{busy ? 'Import…' : total ? `Importer ${total} éléments` : 'Tout est déjà importé'}</button>
      {err && <p class="danger-text" role="alert" style="margin:0">{err}</p>}
    </>
  );
}
