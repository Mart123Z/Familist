// Sur téléphone, ajoute la classe « typing » au body tant qu'un champ de texte a le focus
// (le clavier est ouvert) : la barre du bas et le bouton flottant laissent la place au champ.
const NOT_TEXT = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'date', 'time', 'datetime-local', 'month', 'week']);

const isText = (el) => !!el && (el.tagName === 'TEXTAREA' && !el.readOnly
  || (el.tagName === 'INPUT' && !el.readOnly && !NOT_TEXT.has(el.type)));

export function watchTyping() {
  if (typeof document === 'undefined') return;
  const update = () => document.body.classList.toggle('typing', isText(document.activeElement));
  addEventListener('focusin', update);
  // Au passage d'un champ à l'autre, focusout arrive avant focusin : on attend un instant.
  addEventListener('focusout', () => setTimeout(update, 50));
}
