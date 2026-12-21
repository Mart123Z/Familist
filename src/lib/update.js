import { registerSW } from 'virtual:pwa-register';

// Mise à jour automatique : sur iPhone, l'app installée est souvent reprise
// sans rechargement. On vérifie donc s'il y a une nouvelle version à chaque
// retour sur l'app (et toutes les heures), puis on recharge.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  }
});
