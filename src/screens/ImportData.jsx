import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { isBackup, checkBackup, planBackup } from '../lib/backup.js';
import { loadContext, runBackup } from '../lib/backupIO.js';
import { parseExport } from '../lib/legacyImport.js';
import { plural } from '../lib/util.js';
import { Sheet, toast } from '../ui/common.jsx';
import { LegacyPreview } from './LegacyImport.jsx';

/** Feuille « Importer » : reconnaît le fichier (sauvegarde Familist ou ancienne application), montre l'aperçu, puis importe. */
export function ImportData({ onClose }) {
  const s = useStore();
  const [data, setData] = useState(null); // { kind: 'backup', file, plan } ou { kind: 'legacy', old }
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const pick = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setData(null);
    setErr('');
    setBusy('read');
    try {
      if (/\.pdf$/i.test(f.name)) throw new Error('Un PDF ne peut pas être réimporté. Choisissez la sauvegarde JSON.');
      let d;
      try { d = JSON.parse(await f.text()); } catch (x) { throw new Error('Ce fichier n’est pas un fichier JSON lisible.'); }
      if (isBackup(d)) {
        checkBackup(d);
        let ctx;
        try { ctx = await loadContext({ needServer: true }); } catch (x) { throw new Error('L’import a besoin d’internet. Réessayez une fois connecté.'); }
        setData({ kind: 'backup', file: d, plan: planBackup(d, ctx) });
      } else {
        const old = parseExport(d);
        if (!s.member) throw new Error('Rejoignez d’abord votre famille pour importer les données de l’ancienne application.');
        setData({ kind: 'legacy', old });
      }
    } catch (x) { setErr(x.message || 'Fichier illisible.'); }
    setBusy('');
  };

  return (
    <Sheet title="Importer" onCancel={onClose}>
      <p class="muted" style="margin:0;font-size:14px">Choisissez un fichier : une sauvegarde Familist (.json) ou l’export de l’ancienne application (export_brut.json). Il est reconnu tout seul, et rien n’est écrit avant que vous appuyiez sur « Importer ».</p>
      <input type="file" accept=".json,application/json" onChange={pick} aria-label="Fichier à importer" />
      {busy === 'read' && <p class="muted" style="margin:0">Lecture du fichier…</p>}
      {err && <p class="danger-text" role="alert" style="margin:0">{err}</p>}
      {data && data.kind === 'backup' && <BackupPreview {...data} onClose={onClose} />}
      {data && data.kind === 'legacy' && <LegacyPreview old={data.old} onClose={onClose} />}
    </Sheet>
  );
}

function BackupPreview({ file, plan, onClose }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const total = plan.create.length + plan.restore.length;
  const extra = plan.lists.length + plan.cats.length;
  const nameOf = (id) => (file.listes.find((l) => l && l.id === id) || {}).nom;
  const per = {};
  plan.create.forEach((t) => {
    const l = plan.lists.find((x) => x.id === t.list);
    const k = ((l && l.name) || nameOf(t.list) || t.list) + (t.fam ? ' (partagée)' : ' (privée)');
    per[k] = (per[k] || 0) + 1;
  });
  const when = Date.parse(file.exporte_le);

  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      const { ok, failed } = await runBackup(plan);
      if (failed) { setErr(`${plural(ok, 'tâche importée', 'tâches importées')}, ${failed} refusée${failed > 1 ? 's' : ''} par le serveur.`); return; }
      toast(ok ? plural(ok, 'tâche importée', 'tâches importées') + '.' : 'Listes importées.');
      onClose();
    } catch (x) {
      setErr('Import interrompu : ' + (x.code || x.message) + '. Vous pouvez choisir à nouveau le fichier, rien ne sera en double.');
    }
  };

  return (
    <>
      <section class="card pad" style="gap:4px">
        <h2 style="margin:0 0 4px;font-size:16px">Sauvegarde Familist</h2>
        <div class="muted" style="font-size:14px">
          {when ? 'Du ' + new Date(when).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Date inconnue'}{file.exporte_par ? ', exportée par ' + file.exporte_par : ''}
        </div>
        {Object.entries(per).map(([k, n]) => <div key={k}>{k} : {plural(n, 'tâche')} à remettre</div>)}
        {plan.restore.length > 0 && <div>{plural(plan.restore.length, 'tâche')} à sortir de la corbeille</div>}
        {plan.lists.length > 0 && <div>{plural(plan.lists.length, 'liste')} à recréer : {plan.lists.map((l) => l.name).join(', ')}</div>}
        {plan.skipped > 0 && <div class="muted" style="font-size:14px">{plural(plan.skipped, 'tâche déjà présente', 'tâches déjà présentes')}, laissée{plan.skipped > 1 ? 's' : ''} telle{plan.skipped > 1 ? 's' : ''} quelle{plan.skipped > 1 ? 's' : ''}.</div>}
        {plan.others > 0 && <div class="muted" style="font-size:14px">{plural(plan.others, 'tâche partagée', 'tâches partagées')} par un autre membre : seul son auteur peut la remettre.</div>}
        {plan.noFamily > 0 && <div class="muted" style="font-size:14px">{plural(plan.noFamily, 'tâche')} de la famille : rejoignez d’abord votre famille pour les remettre.</div>}
      </section>
      {err && <p class="danger-text" role="alert" style="margin:0">{err}</p>}
      <button type="button" class="btn" disabled={busy || !(total || extra)} onClick={go}>
        {busy ? (err ? 'Terminé' : 'Import…') : total ? `Importer ${plural(total, 'tâche')}` : extra ? 'Importer les listes' : 'Tout est déjà là'}
      </button>
    </>
  );
}
