// Bouton « Retour » d'Android (et du navigateur) : il ferme la fenêtre ouverte
// (feuille, fiche tâche, photo) au lieu de quitter l'application.
// Chaque fenêtre ajoute une entrée dans l'historique ; « Retour » la retire et ferme la fenêtre.
import { useEffect, useRef } from 'preact/hooks';

const stack = [];
let skip = 0; // retours lancés par nous-mêmes, à ignorer
let toUndo = 0; // fenêtres fermées par un bouton, dont l'entrée reste à retirer
let timer = 0;

addEventListener('popstate', () => {
  if (skip > 0) { skip--; return; }
  const top = stack.pop();
  if (top) top.close();
});

function undo() {
  timer = 0;
  const n = toUndo;
  toUndo = 0;
  if (!n) return;
  skip++;
  history.go(-n);
}

/** Ferme la fenêtre avec le bouton Retour. `onClose` est appelé seulement pour un retour. */
export function useBackClose(onClose, active = true) {
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    if (!active) return undefined;
    const entry = { close: () => { entry.done = true; cb.current(); } };
    stack.push(entry);
    // Une fenêtre vient d'être fermée par un bouton : on réutilise son entrée.
    if (toUndo > 0) toUndo--;
    else history.pushState({ familist: stack.length }, '');
    return () => {
      if (entry.done) return;
      // Fermée par un bouton : on retire son entrée d'historique (une seule navigation pour plusieurs).
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      toUndo++;
      if (!timer) timer = setTimeout(undo, 0);
    };
  }, [active]);
}
