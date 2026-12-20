// Installation sur l'écran d'accueil.
// Android (Chrome, Edge, Samsung) : le navigateur fournit un vrai bouton « Installer ».
// iPhone et iPad : pas de bouton possible, on explique la marche à suivre dans Safari.
let deferred = null;
const subs = new Set();
const emit = () => subs.forEach((f) => f());
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e;
  emit();
});
addEventListener('appinstalled', () => { deferred = null; emit(); });

export const onInstallChange = (f) => { subs.add(f); return () => subs.delete(f); };
export const canInstall = () => !!deferred;
export async function install() {
  if (!deferred) return false;
  deferred.prompt();
  const r = await deferred.userChoice;
  deferred = null;
  emit();
  return r && r.outcome === 'accepted';
}

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isAndroid = () => /Android/.test(navigator.userAgent);
