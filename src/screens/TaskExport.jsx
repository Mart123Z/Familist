import { useEffect, useState } from 'preact/hooks';
import { loadContext, giveFile } from '../lib/backupIO.js';
import { buildBackup, groupTasks, fileName } from '../lib/backup.js';
import { plural } from '../lib/util.js';
import { listColor } from '../lib/lists.js';
import { Sheet, toast } from '../ui/common.jsx';

const pdfModule = () => import('../lib/tasksPdf.js');

/** Feuille « Exporter mes tâches » : JSON (sauvegarde réimportable) ou PDF (à lire, à imprimer). */
export function TaskExport({ onClose }) {
  const [ctx, setCtx] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  // Tout est préparé à l'ouverture : l'iPhone n'ouvre sa feuille de partage que juste après un toucher.
  useEffect(() => {
    loadContext().then(setCtx, (e) => setErr('Impossible de lire les tâches : ' + (e.code || e.message)));
    pdfModule().catch(() => {});
  }, []);

  const run = async (kind) => {
    setBusy(kind);
    setErr('');
    try {
      const blob = kind === 'json'
        ? new Blob([JSON.stringify(buildBackup(ctx), null, 2)], { type: 'application/json' })
        : (await pdfModule()).tasksPdf(ctx);
      if (await giveFile(blob, fileName(kind))) toast('Fichier exporté.');
    } catch (e) {
      setErr('Export impossible : ' + (e.message || e));
    }
    setBusy('');
  };

  const groups = ctx ? groupTasks({ ...ctx, tasks: ctx.tasks.filter((t) => !t.trashed) }) : [];
  return (
    <Sheet title="Exporter" label="Exporter mes tâches" onCancel={onClose}>
      {!ctx && !err && <p class="muted" style="margin:0">Lecture des tâches…</p>}
      {ctx && (
        <>
          <section class="card pad" style="gap:8px">
            {groups.map(({ list, tasks }) => (
              <div key={(list.family ? 'f' : 'p') + list.id} style="display:flex;align-items:center;gap:10px">
                <span style={{ width: '10px', height: '10px', borderRadius: '50%', flex: 'none', background: listColor(list) }} />
                <span style="flex:1;font-weight:600">{list.name}</span>
                <span class="muted" style="font-size:14px">{plural(tasks.length, 'tâche')}</span>
              </div>
            ))}
          </section>
          {ctx.local && <p class="danger-text" style="margin:0;font-size:14px">Vous êtes hors ligne : seules les tâches déjà enregistrées sur cet appareil seront exportées.</p>}
          <div class="stack" style="gap:6px">
            <button type="button" class="btn" disabled={!!busy} onClick={() => run('json')}>{busy === 'json' ? 'Export…' : 'Sauvegarde JSON'}</button>
            <p class="note" style="margin:0">Tout est dedans : étapes, notes, photos, commentaires, archives et corbeille. C’est ce fichier qu’on peut réimporter.</p>
          </div>
          <div class="stack" style="gap:6px">
            <button type="button" class="btn ghost" disabled={!!busy} onClick={() => run('pdf')}>{busy === 'pdf' ? 'Export…' : 'Document PDF'}</button>
            <p class="note" style="margin:0">Rangé par liste et par catégorie, pour lire ou imprimer. Un PDF ne peut pas être réimporté.</p>
          </div>
          <p class="note" style="margin:0">Vos listes privées sont incluses. Chacun exporte les siennes depuis son compte.</p>
        </>
      )}
      {err && <p class="danger-text" style="margin:0">{err}</p>}
    </Sheet>
  );
}
