// Outils de la version ordinateur : détection de la taille d'écran et en-tête commun.
import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { onZoom, scaleQuery } from '../lib/size.js';
import { Back, Next, Plus, Search } from './icons.jsx';

// Ordinateur et iPad (portrait compris). Un téléphone couché est large mais peu haut : il garde la version téléphone.
// Les mêmes seuils sont dans styles.css.
const BIG = '(min-width: 1024px), (min-width: 700px) and (min-height: 600px)';
const WIDE = '(min-width: 1024px)';

/** Suit un seuil d'écran. Un seul écouteur prévient tous les composants en même temps : quand l'iPad tourne,
 *  aucun écran ne s'affiche avec l'ancienne disposition autour de lui. */
function watch(query) {
  const subs = new Set();
  const tell = () => subs.forEach((f) => f(m.matches));
  const open = () => {
    const x = typeof matchMedia !== 'undefined' ? matchMedia(scaleQuery(query)) : { matches: false, addEventListener() {}, removeEventListener() {} };
    x.addEventListener('change', tell);
    return x;
  };
  let m = open();
  // La taille d'interface choisie déplace le seuil.
  onZoom(() => { m.removeEventListener('change', tell); m = open(); tell(); });
  return () => {
    const [d, setD] = useState(m.matches);
    useEffect(() => {
      subs.add(setD);
      setD(m.matches);
      return () => subs.delete(setD);
    }, []);
    return d;
  };
}

/** Vrai sur un grand écran (ordinateur, tablette). */
export const useDesktop = watch(BIG);
/** Vrai si l'écran est assez large pour la semaine en grille et la fiche à côté des tâches (pas un iPad en portrait). */
export const useWide = watch(WIDE);

/** « Touchez » sur un écran tactile, « Cliquez » à la souris. */
export const tapWord = () => (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 'Touchez' : 'Cliquez sur');

/** Donne aux écrans la recherche globale et le bouton « Nouveau » de l'en-tête. */
export const DeskCtx = createContext(null);

/** Bouton « < » qui replie une barre de gauche, « > » qui la rouvre (caché sur iPad, où les barres sont déjà resserrées). */
export function FoldBtn({ shut, what, kind, onClick }) {
  const label = (shut ? 'Déplier ' : 'Replier ') + what;
  return (
    <button type="button" class={'foldbtn ' + kind} aria-expanded={shut ? 'false' : 'true'} aria-label={label} title={label} onClick={onClick}>
      {shut ? <Next size={18} /> : <Back size={18} />}
    </button>
  );
}

/** En-tête d'un écran sur ordinateur : titre à gauche (avec `fold`, le bouton qui replie la colonne dessous), recherche et boutons à droite. */
export function DeskHead({ title, sub, actions, fold }) {
  const ctx = useContext(DeskCtx) || { query: '', setQuery() {} };
  return (
    <header class="deskhead">
      <div style="min-width:0">
        {fold ? <div class="titlefold"><h1 class="title">{title}</h1>{fold}</div> : <h1 class="title">{title}</h1>}
        {sub && <div class="sub">{sub}</div>}
      </div>
      <div class="deskactions">
        <label class="search desksearch">
          <Search style="color:var(--muted)" />
          <input id="global-search" type="search" placeholder="Chercher partout" aria-label="Chercher partout" value={ctx.query}
            onInput={(e) => ctx.setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && ctx.setQuery('')} />
        </label>
        {actions}
        {ctx.newLabel && (
          <button type="button" class="btn small deskbtn" onClick={ctx.onNew}><Plus size={18} />{ctx.newLabel}</button>
        )}
      </div>
    </header>
  );
}
