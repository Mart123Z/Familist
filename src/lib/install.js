// Installation sur l'écran d'accueil (Android, Chrome, Edge). Sur iPhone, on affiche la marche à suivre.
let deferred = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e;
});
addEventListener('appinstalled', () => { deferred = null; });

export const canInstall = () => !!deferred;
export async function install() {
  if (!deferred) return false;
  deferred.prompt();
  await deferred.userChoice;
  deferred = null;
  return true;
}
