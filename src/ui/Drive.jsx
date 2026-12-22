// Google Drive à l'écran : bandeau d'envoi, explication avant la première connexion, réglages, pleine qualité.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore, setState } from '../lib/store.js';
import { connectDrive, driveConfigured } from '../lib/driveAuth.js';
import { backupNow, fullPhoto, photoRefs, refuseDrive, refusedDrive, stopDrive, toPick } from '../lib/drive.js';
import { backupDue } from '../lib/driveBackup.js';
import { photoInfo } from '../lib/photo.js';
import { plural, timeAgo } from '../lib/util.js';
import { Sheet, PhotoViewer, toast, usePref } from './common.jsx';

const ask = (resume = '') => setState({ driveAsk: { resume } });

/** Qui verra quoi, dit avant toute connexion. */
function DriveFacts({ s }) {
  const others = s.members.filter((m) => m.id !== s.user.uid).map((m) => m.name);
  return (
    <ul class="drivefacts">
      <li>Vos photos sont enregistrées en pleine qualité dans <b>votre</b> Google Drive, dans un dossier « Familist ».</li>
      {s.member && <li>Celles des tâches de la famille ou partagées, des repas et des courses sont dans un dossier <b>partagé avec les membres de la famille</b>{others.length ? ` (${others.join(', ')})` : ''}, présents et à venir, en lecture seule. Aucun lien public.</li>}
      <li>Celles de vos tâches privées sont dans un dossier partagé avec personne.</li>
      {s.member && <li>Les membres de la famille voient l’adresse de votre compte Google, pour pouvoir partager leurs photos avec vous.</li>}
      <li>Une fois par semaine, une sauvegarde est ajoutée dans un dossier partagé avec personne : {s.family && s.family.admin === s.user.uid ? 'toute la famille, et vos tâches privées' : 'vos tâches privées'}.</li>
      <li>Familist n’a accès qu’aux fichiers qu’il a créés ou que vous lui ouvrez, pas au reste de votre Drive.</li>
    </ul>
  );
}

function AskSheet({ resume, onClose }) {
  const s = useStore();
  return (
    <Sheet title="Google Drive" onCancel={onClose}>
      <DriveFacts s={s} />
      <button type="button" class="btn" onClick={() => connectDrive({ resume }) && onClose()}>Relier mon Google Drive</button>
    </Sheet>
  );
}

/** Bandeau : des photos attendent d'être envoyées. */
export function DriveBanner() {
  const s = useStore();
  const { on, waiting, busy, error } = s.drive;
  const linked = !!s.profile.gd;
  const [later, setLater] = usePref('drive-later', 0);
  const due = linked && backupDue(s) && Date.now() > later;
  if (!driveConfigured || (!waiting && !due) || (!linked && refusedDrive())) return null;
  if (linked && on && !error) return busy && waiting ? <div class="info" role="status">Envoi de {plural(waiting, 'photo')} vers Google Drive…</div> : null;
  const todo = [waiting && plural(waiting, 'photo'), due && 'la sauvegarde de la semaine'].filter(Boolean).join(' et ');
  return (
    <section class="info drivebar" aria-label="À enregistrer dans Google Drive">
      <span>{error || (linked ? `À enregistrer dans votre Google Drive : ${todo}.` : `Garder ${waiting > 1 ? `vos ${waiting} photos` : 'votre photo'} en pleine qualité dans Google Drive ?`)}</span>
      <span class="acts">
        {!linked && <button type="button" class="textbtn" onClick={refuseDrive}>Non merci</button>}
        {linked && !waiting && <button type="button" class="textbtn" onClick={() => setLater(Date.now() + 86400000)}>Demain</button>}
        <button type="button" class="btn small" onClick={() => (linked ? connectDrive() : ask())}>{linked ? 'Enregistrer' : 'Voir comment'}</button>
      </span>
    </section>
  );
}

/** Explication, et photo à rouvrir au retour de Google. */
export function DriveLayer() {
  const s = useStore();
  const resume = s.drive.resume;
  const photo = resume && photoRefs(s).map((r) => r.src).find((src) => photoInfo(src).drive === resume);
  return (
    <>
      {photo && <PhotoViewer src={photo} onClose={() => setState({ drive: { ...s.drive, resume: '' } })} />}
      {s.driveAsk && <AskSheet resume={s.driveAsk.resume} onClose={() => setState({ driveAsk: null })} />}
    </>
  );
}

/** Aperçu tout de suite, puis la pleine qualité dès qu'elle est là. `children(url)` dessine l'image. */
export function FullPhoto({ src, children }) {
  const s = useStore();
  const info = photoInfo(src);
  const [url, setUrl] = useState('');
  const [state, setSt] = useState('load'); // load, closed (accès à rouvrir), denied, none, ok
  const asked = useRef(false);
  useEffect(() => {
    let live = true, made = '';
    setSt('load');
    fullPhoto(info).then((b) => {
      if (!live) return;
      if (!b) { setSt(b === null ? 'closed' : 'none'); return; }
      made = URL.createObjectURL(b);
      setUrl(made);
      setSt('ok');
    }).catch((e) => live && setSt(e.status === 401 ? 'closed' : e.status === 404 || e.status === 403 ? 'denied' : 'none'));
    return () => { live = false; if (made) URL.revokeObjectURL(made); setUrl(''); };
  }, [info.up, info.drive, s.drive.on, s.drive.rev]);

  const mine = info.by === s.user.uid;
  const owner = (s.members.find((m) => m.id === info.by) || {}).name || 'son auteur';
  const open = info.drive && <a class="btn small ghost" href={`https://drive.google.com/file/d/${info.drive}/view`} target="_blank" rel="noopener">Ouvrir dans Drive</a>;
  const connect = () => (s.profile.gd ? connectDrive({ resume: info.drive }) : ask(info.drive));
  return (
    <>
      {url ? <Shown key={url} url={url} src={src} draw={children} onFail={() => setSt('format')} /> : children(src)}
      {state !== 'ok' && state !== 'none' && (
        <div class="full" role="status">
          {state === 'load' && <span>Chargement de la pleine qualité…</span>}
          {state === 'closed' && driveConfigured && <button type="button" class="btn small" onClick={connect}>Voir en pleine qualité</button>}
          {state === 'format' && <><span>Ce format ne s’affiche pas ici.</span>{open}</>}
          {state === 'denied' && mine && <><span>Cette photo n’est plus dans votre Drive.</span></>}
          {state === 'denied' && !mine && (
            <>
              <span>{asked.current
                ? `Pas encore accessible. ${owner} doit rouvrir Familist pour vous la partager.`
                : 'Google demande votre accord pour ouvrir ici les photos de la famille. Sélectionnez-les, puis validez.'}</span>
              <button type="button" class="btn small" onClick={() => { asked.current = true; connectDrive({ pick: toPick(info.drive), resume: info.drive }); }}>Autoriser l’accès</button>
              {open}
            </>
          )}
        </div>
      )}
    </>
  );
}

/** L'original, ou l'aperçu si le navigateur ne sait pas lire ce format (HEIC par exemple). */
function Shown({ url, src, draw, onFail }) {
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const i = new Image();
    i.onerror = () => { setBad(true); onFail(); };
    i.src = url;
  }, [url]);
  return draw(bad ? src : url);
}

/** Réglages, dans l'onglet Famille. */
export function DriveSettings({ onClose }) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const { gd } = s.profile;
  const stop = async () => {
    setBusy(true);
    try { await stopDrive(); toast('Google Drive n’est plus relié.'); onClose(); } catch (e) { console.warn(e); toast('Google Drive n’a pas répondu. Réessayez.'); setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try { await backupNow(); toast('Sauvegarde enregistrée dans Drive.'); } catch (e) { console.warn(e); toast('La sauvegarde n’a pas abouti. Réessayez.'); }
    setBusy(false);
  };
  return (
    <Sheet title="Google Drive" onCancel={onClose}>
      {gd && <p style="margin:0">Relié au compte <b style="overflow-wrap:anywhere">{gd}</b>.</p>}
      <DriveFacts s={s} />
      {s.drive.error && <div class="error" role="alert">{s.drive.error}</div>}
      {!s.drive.on && <button type="button" class="btn" onClick={() => connectDrive()}>{gd ? 'Rouvrir l’accès à Drive' : 'Relier mon Google Drive'}</button>}
      {gd && <p class="note" style="margin:0">Dernière sauvegarde : {s.profile.gdBackup ? timeAgo(s.profile.gdBackup) : 'aucune'}.</p>}
      {gd && s.drive.on && <button type="button" class="btn ghost" disabled={busy || s.drive.saving} onClick={save}>{s.drive.saving ? 'Sauvegarde…' : 'Sauvegarder maintenant'}</button>}
      {gd && s.drive.on && <button type="button" class="btn red" disabled={busy} onClick={stop}>{busy ? 'Un instant…' : 'Arrêter et retirer le partage'}</button>}
      {gd && <p class="note" style="margin:0">{s.drive.on ? 'Vos photos restent dans votre Drive. La famille garde les aperçus.' : 'Google referme l’accès au bout d’une heure environ. Rouvrez-le pour envoyer des photos ou arrêter le partage.'}</p>}
    </Sheet>
  );
}
