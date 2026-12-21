// Petit retour haptique (vibration) pour les gestes.
// Android : navigator.vibrate. iPhone (iOS 18 et plus) : Safari ne connaît pas
// vibrate, mais basculer un interrupteur natif <input type="checkbox" switch>
// produit un « tic » ; on en garde un caché et on le bascule via son <label>.
// Rien n'est envoyé sur le réseau.

let label = null;
function iosSwitch() {
  if (label) return label;
  label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.appendChild(input);
  // Ces clics restent entre nous : rien d'autre dans la page ne doit les voir.
  label.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('click', (e) => e.stopPropagation());
  document.body.appendChild(label);
  return label;
}

/** Un « tic » ; ms : durée sur Android. */
export function haptic(ms = 12) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
      return;
    }
    if (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) iosSwitch().click();
  } catch (e) { /* sans vibration */ }
}
