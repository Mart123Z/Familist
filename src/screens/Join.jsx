import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { joinFamily, createFamily, randomCode, logOut } from '../lib/actions.js';
import { COLORS } from '../lib/util.js';
import { Logo } from '../ui/icons.jsx';
import { toast } from '../ui/common.jsx';

const codeFromUrl = () => {
  try { return new URLSearchParams(location.search).get('code') || ''; } catch (e) { return ''; }
};

/** Rejoindre une famille avec son code, ou en créer une. */
export function Join({ onLater, removed }) {
  const s = useStore();
  const [mode, setMode] = useState('join');
  const [code, setCode] = useState(codeFromUrl());
  const [newCode, setNewCode] = useState(randomCode());
  const [color, setColor] = useState((s.profile && s.profile.color) || COLORS[0]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const name = (s.profile && s.profile.name) || '';

  const run = async (label, fn) => {
    setBusy(label);
    setMsg('');
    try {
      const changed = await fn();
      if (changed === true) toast('Votre couleur était déjà prise : une autre vous a été donnée.');
      if (codeFromUrl()) history.replaceState(null, '', location.pathname);
    } catch (e) {
      setMsg(e.code === 'permission-denied' ? 'Ce code n’est plus valable. Demandez le nouveau code.' : e.message);
    }
    setBusy('');
  };

  return (
    <div class="authwrap">
      <aside class="authintro" aria-hidden="true">
        <div class="brand light"><span class="logo xs"><Logo size={22} /></span><span>Familist</span></div>
        <div style="display:flex;flex-direction:column;gap:18px;max-width:460px">
          <h2>Les courses, les menus et les tâches de toute la famille.</h2>
          <p>Les mêmes listes sur le téléphone et sur l’ordinateur, synchronisées pour tout le monde.</p>
        </div>
        <p class="small">Application web : rien à télécharger depuis un store.</p>
      </aside>
    <form class="welcome" style="padding-top:calc(72px + env(safe-area-inset-top));gap:22px" onSubmit={(e) => {
      e.preventDefault();
      if (mode === 'join') run('join', () => joinFamily({ code, color }));
      else run('create', () => createFamily({ code: newCode, color }));
    }}>
      <div class="logo"><Logo /></div>
      <div>
        <h1 style="font-size:34px;letter-spacing:-0.6px">Bienvenue, {name}</h1>
        <p class="intro" style="font-size:17px">
          {removed ? 'Vous ne faites plus partie de cette famille. Entrez un nouveau code pour en rejoindre une.'
            : 'Votre compte est prêt. Rejoignez votre famille pour partager les courses, les menus et les tâches.'}
        </p>
      </div>
      {mode === 'join' ? (
        <div class="field">
          <label for="cc">Code de la famille</label>
          <input id="cc" class="input" autocapitalize="none" autocomplete="off" spellcheck={false} value={code} onInput={(e) => setCode(e.target.value)} />
          <span class="note">Demandez-le à la personne qui a créé l’espace famille.</span>
        </div>
      ) : (
        <div class="field">
          <label for="nc">Code de votre nouvelle famille</label>
          <input id="nc" class="input" autocapitalize="none" autocomplete="off" spellcheck={false} value={newCode} onInput={(e) => setNewCode(e.target.value)} />
          <span class="note">Les autres l’utiliseront pour vous rejoindre. Au moins 8 caractères, difficile à deviner.</span>
        </div>
      )}
      <div class="field">
        <span class="lbl">Votre couleur</span>
        <div class="colors" style="gap:12px" role="group" aria-label="Votre couleur">
          {COLORS.slice(0, 6).map((c) => (
            <button type="button" key={c} class="swatch lg" style={{ background: c }} aria-pressed={c === color ? 'true' : 'false'} aria-label={'Couleur ' + c} onClick={() => setColor(c)} />
          ))}
        </div>
        <span class="note">Si quelqu’un l’a déjà, une autre vous sera proposée.</span>
      </div>
      {msg && <div class="error" role="alert">{msg}</div>}
      <div class="stack" style="margin-top:auto">
        {mode === 'join' ? (
          <>
            <button class="btn" style="font-weight:800;padding:16px" disabled={!!busy || !code.trim()}>{busy === 'join' ? 'Connexion…' : 'Rejoindre ma famille'}</button>
            <button type="button" class="btn ghost" disabled={!!busy} onClick={() => { setMode('create'); setMsg(''); }}>Créer un espace famille</button>
          </>
        ) : (
          <>
            <button class="btn" style="font-weight:800;padding:16px" disabled={!!busy}>{busy === 'create' ? 'Création du catalogue…' : 'Créer l’espace famille'}</button>
            <button type="button" class="btn ghost" disabled={!!busy} onClick={() => { setMode('join'); setMsg(''); }}>J’ai déjà un code</button>
          </>
        )}
        <button type="button" class="btn plain" onClick={onLater}>Plus tard, seulement mes listes perso et pro</button>
        <button type="button" class="btn plain" style="font-size:14px" onClick={logOut}>Changer de compte</button>
      </div>
    </form>
    </div>
  );
}
