// Connexion à Google Drive, sans serveur.
// L'application ne demande que « drive.file » : elle ne voit que les fichiers qu'elle a créés,
// ou que la personne lui a ouverts elle-même (sélecteur de Google).
// L'accès donné par Google dure environ une heure ; ensuite il faut un appui pour le renouveler.
import { driveClientId } from '../config.js';
import { getState } from './store.js';
import { isIOS, isStandalone } from './install.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN = 'familist:drive-token';
const REQ = 'familist:drive-request';
const REPLY = 'familist:drive-reply';

export const driveConfigured = !!driveClientId;

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* plein */ } };
const drop = (k) => { try { localStorage.removeItem(k); } catch (e) { /* indisponible */ } };

const myUid = () => (getState().user ? getState().user.uid : '');

/** Accès encore valable pour la personne connectée, sinon ''. */
export function driveToken() {
  const t = read(TOKEN);
  return t && t.uid === myUid() && t.exp > Date.now() ? t.token : '';
}
export const forgetToken = () => drop(TOKEN);

// Dans l'app installée sur iPhone, les fenêtres surgissantes ne savent pas répondre : on change de page.
export const needsFullPage = () => isIOS() && isStandalone();

/* Écrans avec une saisie en cours : à enregistrer avant de quitter la page. */
const guards = new Set();
export const addLeaveGuard = (f) => { guards.add(f); return () => guards.delete(f); };

let onReply = () => {};
/** `f({ ok, picked, resume, error })` est appelé à chaque réponse de Google. */
export const onDriveReply = (f) => { onReply = f; };

/** Lit la réponse déposée par drive.html, si elle correspond bien à notre demande. */
export function readReply() {
  const r = read(REPLY);
  if (!r) return;
  const req = read(REQ);
  if (req && !myUid()) return; // compte pas encore chargé : on relira
  drop(REPLY);
  if (!req || req.state !== r.state || req.uid !== myUid()) return;
  drop(REQ);
  const granted = !!r.access_token && (r.scope || '').split(' ').includes(SCOPE);
  if (granted) write(TOKEN, { uid: req.uid, token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000 });
  const res = { ok: granted, picked: (r.picked_file_ids || '').split(',').filter(Boolean), resume: /^page\./.test(r.state) ? req.resume : '', error: r.error || '' };
  onReply(res);
}

export function listenReplies() {
  try { new BroadcastChannel('familist-drive').onmessage = readReply; } catch (e) { /* ancien navigateur */ }
  addEventListener('storage', (e) => e.key === REPLY && readReply());
}

/**
 * Ouvre Google. À appeler directement dans un appui, sinon la fenêtre est bloquée.
 * `pick` : identifiants de photos des autres à ouvrir à l'application ; `resume` : photo à rouvrir au retour.
 * La réponse arrive par onDriveReply. Renvoie faux si la page va changer : ne rien fermer à l'écran,
 * car retirer une entrée de l'historique annulerait le départ.
 */
export function connectDrive({ pick, resume } = {}) {
  const full = needsFullPage();
  const saved = () => [...guards].every((g) => g() !== false);
  if (full && !saved()) return true;
  const s = getState();
  const rnd = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const start = (mode) => {
    const state = `${mode}.${rnd}`;
    write(REQ, { state, uid: myUid(), resume: resume || '' });
    const q = new URLSearchParams({
      client_id: driveClientId, redirect_uri: new URL('drive.html', location.origin + import.meta.env.BASE_URL).href,
      response_type: 'token', scope: SCOPE, state
    });
    const hint = (s.profile && s.profile.gd) || (s.user.providerData.find((p) => p.providerId === 'google.com') || {}).email;
    if (hint) q.set('login_hint', hint);
    if (pick) { q.set('prompt', 'consent'); q.set('trigger_onepick', 'true'); q.set('allow_multiple', 'true'); q.set('file_ids', pick.join(',')); }
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
  };
  const win = full ? null : window.open(start('popup'), 'familist-drive', 'width=520,height=680');
  if (win) return true;
  if (!full && !saved()) return true;
  // Laisse à la base locale le temps d'écrire ce qui vient d'être enregistré.
  const url = start('page');
  setTimeout(() => location.assign(url), guards.size ? 400 : 0);
  return false;
}
