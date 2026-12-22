import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { parseExport, guessPeople, planImport, runImport } from '../lib/legacyImport.js';
import { Sheet, toast } from '../ui/common.jsx';

/** Feuille « Importer les anciennes données » : choisir le fichier, voir l'aperçu, puis importer. */
export function LegacyImport({ onClose }) {
  const s = useStore();
  const [old, setOld] = useState(null);
  const [me, setMe] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pick = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const d = parseExport(await f.text());
      setOld(d);
      const mine = guessPeople(d, s.members).find((p) => p.memberId === s.user.uid);
      setMe(mine ? mine.pid : '');
      setErr('');
    } catch (x) { setErr(x.message || 'Fichier illisible.'); }
  };

  const people = old ? guessPeople(old, s.members) : [];
  const plan = old ? planImport(old, s, people, me) : null;
  const shared = plan ? plan.shops.length + plan.rays.length + plan.itemsNew.length + plan.itemsChanged.length + plan.menus.length + plan.famTasks.length : 0;
  const total = plan ? shared + plan.myTasks.length : 0;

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
    <Sheet title="Importer les anciennes données" onCancel={onClose}>
      <p class="muted" style="margin:0;font-size:14px">Choisissez le fichier exporté de l’ancienne application (export_brut.json). Rien n’est écrit avant que vous appuyiez sur « Importer ».</p>
      <input type="file" accept=".json,application/json" onChange={pick} aria-label="Fichier exporté" />
      {err && <p class="danger-text" style="margin:0">{err}</p>}
      {plan && (
        <>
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
        </>
      )}
    </Sheet>
  );
}
