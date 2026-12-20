import { useEffect, useState } from 'preact/hooks';
import { canInstall, install, onInstallChange, isStandalone, isIOS, isAndroid } from '../lib/install.js';
import { usePref } from './common.jsx';
import { Logo } from './icons.jsx';

const Share = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Partager" style="vertical-align:-3px">
    <path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8" />
  </svg>
);

/** Bandeau d'installation à l'ouverture, sur téléphone, tant que l'app n'est pas installée. */
export function InstallBanner() {
  const [hidden, setHidden] = usePref('install-hidden', false);
  const [, tick] = useState(0);
  useEffect(() => onInstallChange(() => tick((n) => n + 1)), []);
  if (hidden || isStandalone()) return null;
  const ios = isIOS();
  const android = isAndroid();
  if (!ios && !android && !canInstall()) return null;

  return (
    <section class="install" aria-label="Installer Familist">
      <div class="logo mini" aria-hidden="true"><Logo size={22} /></div>
      <div style="flex:1;min-width:0">
        <div style="font-weight:700">Installer Familist</div>
        {ios ? (
          <div class="small muted" style="line-height:1.45;margin-top:2px">Dans Safari, touchez <Share /> Partager, puis «&nbsp;Sur l’écran d’accueil&nbsp;».</div>
        ) : canInstall() ? (
          <div class="small muted" style="margin-top:2px">Ouvrez-la comme une application, même sans réseau.</div>
        ) : (
          <div class="small muted" style="line-height:1.45;margin-top:2px">Dans Chrome, ouvrez le menu ⋮ puis «&nbsp;Installer l’application&nbsp;».</div>
        )}
        {!ios && canInstall() && (
          <button type="button" class="btn small" style="margin-top:10px" onClick={async () => { if (await install()) setHidden(true); }}>Installer</button>
        )}
      </div>
      <button type="button" class="iconbtn" style="width:36px;height:36px;margin:-6px -8px 0 0;color:var(--muted)" aria-label="Fermer" onClick={() => setHidden(true)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </section>
  );
}
