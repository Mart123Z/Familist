import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore, setState } from '../lib/store.js';
import { compressImage, initial } from '../lib/util.js';
import { Check } from './icons.jsx';

/** Feuille qui monte du bas de l'écran. */
export function Sheet({ title, onCancel, onSave, saveLabel = 'Enregistrer', children, label }) {
  const ref = useRef();
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onCancel();
    addEventListener('keydown', k);
    const first = ref.current && ref.current.querySelector('input,textarea,select');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
    return () => removeEventListener('keydown', k);
  }, []);
  return (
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
    </div>
  );
}

export const Avatar = ({ name, color, size = '' }) => (
  <span class={'avatar ' + size} style={{ background: color || '#2f4bd8' }} aria-hidden="true">{initial(name)}</span>
);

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

/** Bouton « + » qui ouvre l'appareil photo ou la galerie. */
export function PhotoInput({ onPhoto, children, class: cls = 'addphoto', label = 'Ajouter une photo' }) {
  const [busy, setBusy] = useState(false);
  return (
    <label class={cls} aria-label={label}>
      <input type="file" accept="image/*" class="sr" disabled={busy} onChange={async (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        setBusy(true);
        try { onPhoto(await compressImage(f)); } catch (err) { toast(err.message); }
        setBusy(false);
      }} />
      {busy ? '…' : children}
    </label>
  );
}

/** Affiche une photo en grand, avec un bouton pour la retirer. */
export function PhotoViewer({ src, onClose, onRemove }) {
  return (
    <div class="viewer" role="dialog" aria-modal="true" aria-label="Photo" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <img src={src} alt="" />
      <div class="bar">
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
