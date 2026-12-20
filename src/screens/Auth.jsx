import { useState } from 'preact/hooks';
import { signIn, signUp, signInGoogle, resetPassword, authMessage } from '../lib/actions.js';
import { Logo } from '../ui/icons.jsx';

export function Auth() {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const su = mode === 'signup';

  const run = async (fn) => {
    setBusy(true);
    setMsg('');
    try { await fn(); } catch (e) { setMsg(authMessage(e)); }
    setBusy(false);
  };
  const submit = (e) => {
    e.preventDefault();
    if (su && !name.trim()) { setMsg('Saisissez votre prénom.'); return; }
    run(() => (su ? signUp(name, email, pw) : signIn(email, pw)));
  };
  const forgot = () => {
    if (!email.trim()) { setMsg('Saisissez d’abord votre e-mail, puis touchez « Mot de passe oublié ».'); return; }
    run(async () => { await resetPassword(email); setMsg(''); alertOk('Un e-mail pour changer le mot de passe vient d’être envoyé.'); });
  };
  const [ok, alertOk] = useState('');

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
    <form class="welcome" onSubmit={submit}>
      <div class="logo"><Logo /></div>
      <div>
        <h1>{su ? 'Créer votre compte' : 'Bon retour'}</h1>
        <p class="intro">{su ? 'Un compte par personne : chacun retrouve ses listes sur tous ses appareils.' : 'Connectez-vous pour retrouver vos listes et votre famille.'}</p>
      </div>
      <div class="seg" role="group" aria-label="Choix">
        <button type="button" aria-pressed={!su ? 'true' : 'false'} onClick={() => { setMode('login'); setMsg(''); }}>Se connecter</button>
        <button type="button" aria-pressed={su ? 'true' : 'false'} onClick={() => { setMode('signup'); setMsg(''); }}>Créer un compte</button>
      </div>
      {su && (
        <div class="field">
          <label for="an">Prénom</label>
          <input id="an" class="input" autocomplete="given-name" value={name} onInput={(e) => setName(e.target.value)} />
        </div>
      )}
      <div class="field">
        <label for="ae">E-mail</label>
        <input id="ae" class="input" type="email" autocomplete="email" inputmode="email" value={email} onInput={(e) => setEmail(e.target.value)} />
      </div>
      <div class="field">
        <label for="ap">Mot de passe</label>
        <input id="ap" class="input" type="password" style="font-weight:400" autocomplete={su ? 'new-password' : 'current-password'} value={pw} onInput={(e) => setPw(e.target.value)} />
        {!su && <button type="button" class="link" style="align-self:flex-end;padding:4px 0" onClick={forgot}>Mot de passe oublié ?</button>}
      </div>
      {msg && <div class="error" role="alert">{msg}</div>}
      {ok && <div class="info" role="status">{ok}</div>}
      <button class="btn" style="font-weight:800;padding:16px" disabled={busy}>{busy ? 'Un instant…' : su ? 'Créer mon compte' : 'Se connecter'}</button>
      <div class="or">ou</div>
      <button type="button" class="btn ghost" disabled={busy} onClick={() => run(signInGoogle)}>Continuer avec Google</button>
      <p class="foot">Vos tâches perso et pro restent privées. Seul ce que vous partagez est visible par la famille.</p>
    </form>
    </div>
  );
}
