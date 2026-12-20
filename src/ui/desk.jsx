// Outils de la version ordinateur : détection de la taille d'écran et en-tête commun.
import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { Plus, Search } from './icons.jsx';

const MQ = '(min-width: 1024px)';

/** Vrai sur un grand écran (ordinateur, tablette en paysage). */
export function useDesktop() {
  const [d, setD] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(MQ).matches);
  useEffect(() => {
    const m = matchMedia(MQ);
    const f = () => setD(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return d;
}

/** Donne aux écrans la recherche globale et le bouton « Nouveau » de l'en-tête. */
export const DeskCtx = createContext(null);

/** En-tête d'un écran sur ordinateur : titre à gauche, recherche et boutons à droite. */
export function DeskHead({ title, sub, actions }) {
  const ctx = useContext(DeskCtx);
  return (
    <header class="deskhead">
      <div style="min-width:0">
        <h1 class="title">{title}</h1>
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
