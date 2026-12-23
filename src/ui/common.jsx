import { useEffect, useRef, useState } from 'preact/hooks';
import { frameUrl } from '../lib/frames.js';
import { useStore, setState } from '../lib/store.js';
import { compressImage, initial } from '../lib/util.js';
import { photoInfo } from '../lib/photo.js';
import { isIOS } from '../lib/install.js';
import { keepOriginal } from '../lib/drive.js';
import { FullPhoto } from './Drive.jsx';
import { Check, Camera } from './icons.jsx';
import { useBackClose } from '../lib/back.js';
import { createPortal } from 'preact/compat';

/** Feuille qui monte du bas de l'écran. */
export function Sheet({ title, onCancel, onSave, saveLabel = 'Enregistrer', children, label }) {
  const ref = useRef();
  useBackClose(onCancel);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onCancel();
    addEventListener('keydown', k);
    const first = ref.current && ref.current.querySelector('input,textarea,select');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
    return () => removeEventListener('keydown', k);
  }, []);
  // Rendue directement dans <body> : ainsi la feuille passe toujours au-dessus
  // du bouton « + » et de la barre d'onglets.
  return createPortal(
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={label || title} ref={ref}>
        <div class="grab" />
        <div class="sheethead">
          <button type="button" onClick={onCancel}>Annuler</button>
          <h1>{title}</h1>
          {onSave ? <button type="button" class="save" onClick={onSave}>{saveLabel}</button> : <span style="min-width:80px" />}
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Avatar : une photo, un emoji ou une lettre (av = « p:… », « e:… » ou « l:… »), sinon l'initiale du prénom,
 *  avec en option un cadre dessiné autour (fr = clé du cadre). */
export const Avatar = ({ fr, ...p }) => {
  const f = frameUrl(fr);
  if (!f) return <AvatarCore {...p} />;
  return (
    <span class={'avatar framed ' + (p.size || '')} aria-hidden="true">
      <AvatarCore {...p} />
      <img class="avframe" src={f} alt="" />
    </span>
  );
};

const AvatarCore = ({ name, color, av, size = '' }) => {
  const k = av && av.slice(0, 2);
  const v = av && av.slice(2);
  if (k === 'p:' && v) return <span class={'avatar pic ' + size} aria-hidden="true"><img src={v} alt="" /></span>;
  return (
    <span class={'avatar ' + size + (k === 'e:' && v ? ' emo' : '')} style={{ background: color || '#2f4bd8' }} aria-hidden="true">
      {(k === 'e:' || k === 'l:') && v ? v : initial(name)}
    </span>
  );
};

export const CheckBtn = ({ on, square, onClick, label }) => (
  <button type="button" class={'check' + (square ? ' sq' : '') + (on ? ' on' : '')} onClick={onClick} aria-label={label} aria-pressed={on ? 'true' : 'false'}>
    {on && <Check />}
  </button>
);

export function SyncStatus() {
  const s = useStore();
  if (!s.online) return <div class="sync off" role="status"><i />Hors ligne</div>;
  if (s.pending) return <div class="sync wait" role="status"><i />Envoi…</div>;
  return <div class="sync" role="status"><i />Synchronisé</div>;
}

let toastTimer;
export function toast(text) {
  setState({ toast: text });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setState({ toast: '' }), 2600);
}
export function Toast() {
  const s = useStore();
  return s.toast ? <div class="toast" role="status">{s.toast}</div> : null;
}

const touch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Champ de fichier caché : `camera` ouvre directement l'appareil photo. */
function FileField({ camera, accept = 'image/*', disabled, onFile }) {
  return (
    <input type="file" accept={accept} capture={camera ? 'environment' : undefined} class="sr" tabIndex={-1} disabled={disabled}
      onChange={(e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (f) onFile(f);
      }} />
  );
}

/**
 * Bouton « + » pour ajouter une photo.
 * Sur téléphone, il propose « Prendre une photo » ou « Choisir dans la galerie » :
 * depuis Android 14, un simple champ « image » n'ouvre que la galerie, sans l'appareil photo.
 * `keep` : garder aussi l'original, pour l'envoyer dans Google Drive.
 * `motion` : accepter aussi ce qui bouge (GIF, vidéo, photo animée) ; `onPhoto` reçoit alors l'animation,
 * puis la photo fixe s'il y en a une.
 */
export function PhotoInput({ onPhoto, children, class: cls = 'addphoto', label = 'Ajouter une photo', size = 1024, keep, motion }) {
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const take = async (f) => {
    setMenu(false);
    setBusy(true);
    try {
      const moving = motion && await (await import('../lib/gif.js')).animated(f);
      if (moving) {
        onPhoto(moving, await compressImage(f, size).catch(() => ''));
        setBusy(false);
        return;
      }
      const preview = await compressImage(f, size);
      onPhoto(keep ? await keepOriginal(f, preview) : preview);
    } catch (err) { toast(err.message); }
    setBusy(false);
  };
  if (!touch()) {
    return (
      <label class={cls} aria-label={label}>
        <FileField accept={motion ? 'image/*,video/*' : undefined} disabled={busy} onFile={take} />
        {busy ? '…' : children}
      </label>
    );
  }
  return (
    <>
      <button type="button" class={cls} aria-label={label} disabled={busy} onClick={() => setMenu(true)}>{busy ? '…' : children}</button>
      {menu && (
        <Sheet title="Photo" onCancel={() => setMenu(false)}>
          <div class="stack">
            <label class="btn photochoice"><FileField camera onFile={take} /><Camera />Prendre une photo</label>
            <label class="btn ghost photochoice"><FileField accept={motion ? 'image/*,video/*' : undefined} onFile={take} />Choisir dans la galerie</label>
            {motion && <p class="note" style="margin:0">Seules les 3 premières secondes d’une vidéo sont gardées, sans le son.</p>}
            {motion && isIOS() && <p class="note" style="margin:0">Pour une Live Photo : l’iPhone ne donne ici que l’image fixe. Dans l’app Photos, ouvrez-la, touchez le bouton « … », puis « Enregistrer comme vidéo ». Choisissez ensuite cette vidéo ici : elle bougera.</p>}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Affiche une photo en grand (un appui l'agrandit), avec un bouton pour la retirer. */
export function PhotoViewer({ src, onClose, onRemove, extra }) {
  useBackClose(onClose);
  const [big, setBig] = useState(false);
  const { up, drive } = photoInfo(src);
  const img = (url) => <img src={url} alt="" class={big ? 'big' : ''} onClick={() => setBig(!big)} />;
  return (
    <div class={'viewer' + (big ? ' zoomed' : '')} role="dialog" aria-modal="true" aria-label="Photo" onClick={(e) => e.target === e.currentTarget && onClose()}>
      {up || drive ? <FullPhoto src={src}>{img}</FullPhoto> : img(src)}
      <div class="bar">
        {extra}
        {onRemove && <button type="button" class="btn red small" onClick={() => { onRemove(); onClose(); }}>Retirer la photo</button>}
        <button type="button" class="btn small" onClick={onClose}>Fermer</button>
      </div>
    </div>
  );
}

/** Demande une confirmation avec une petite feuille. */
export function Confirm({ text, action = 'Supprimer', onYes, onNo }) {
  return (
    <Sheet title="Confirmer" onCancel={onNo}>
      <p style="margin:0;line-height:1.45">{text}</p>
      <button type="button" class="btn red" onClick={onYes}>{action}</button>
    </Sheet>
  );
}

/** Petite feuille avec un seul champ texte. */
export function Prompt({ title, label, value = '', placeholder, onSave, onCancel, extra }) {
  const [v, setV] = useState(value);
  const save = () => v.trim() && onSave(v.trim());
  return (
    <Sheet title={title} onCancel={onCancel} onSave={save}>
      <form class="field" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label for="prompt-in">{label}</label>
        <input id="prompt-in" class="input" value={v} placeholder={placeholder} maxLength={120} onInput={(e) => setV(e.target.value)} />
      </form>
      {extra}
    </Sheet>
  );
}

/** Préférences d'affichage gardées sur l'appareil. */
export function usePref(key, def) {
  const k = 'familist:' + key;
  const [v, setV] = useState(() => {
    try { const x = localStorage.getItem(k); return x === null ? def : JSON.parse(x); } catch (e) { return def; }
  });
  const set = (x) => { setV(x); try { localStorage.setItem(k, JSON.stringify(x)); } catch (e) { /* plein */ } };
  return [v, set];
}

/** Polices proposées pour son prénom. */
export const NAME_FONTS = [
  ['', 'Classique', null],
  ['caveat', 'Manuscrite', "'Caveat', cursive"],
  ['pacifico', 'Rétro', "'Pacifico', cursive"],
  ['playfair', 'Élégante', "'Playfair Display', serif"],
  ['fredoka', 'Ronde', "'Fredoka', sans-serif"],
  ['mono', 'Machine', "'Space Mono', monospace"],
  ['marker', 'Feutre', "'Permanent Marker', cursive"]
];
/** Couleurs proposées pour son prénom ('' = couleur du texte). */
export const NAME_COLORS = ['', '#2457FF', '#E5484D', '#F76B15', '#E5A000', '#30A46C', '#12A594', '#8E4EC6', '#D6409F', '#8D6E63'];

/** Style du prénom choisi par la personne (police nf, couleur nc). */
export function nameStyle(p) {
  if (!p) return null;
  const f = NAME_FONTS.find(([k]) => k && k === p.nf);
  const st = {};
  if (f) st.fontFamily = f[2];
  if (p.nc) st.color = p.nc;
  return f || p.nc ? st : null;
}

/** Prénom affiché avec sa police et sa couleur. */
export const Name = ({ p, children, ...rest }) => <span {...rest} class={'pname' + (rest.class ? ' ' + rest.class : '')} style={nameStyle(p)}>{children || (p && p.name)}</span>;
