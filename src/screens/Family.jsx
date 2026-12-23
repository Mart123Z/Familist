import { useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { saveIdentity, updateMe, logOut, leaveFamily, removeMember, changeCode, randomCode } from '../lib/actions.js';
import { COLORS, initial } from '../lib/util.js';
import { SIZES, useSize } from '../lib/size.js';
import { FRAME_GROUPS, FRAMES } from '../lib/frames.js';
import { Avatar, Sheet, Confirm, Prompt, toast, PhotoInput, Name, NAME_FONTS, NAME_COLORS } from '../ui/common.jsx';

const frameName = (k) => (FRAMES.find(([x]) => x === k) || [])[1];
const EMOJIS = ['😀', '😎', '🥳', '🤓', '😺', '🐶', '🐻', '🐼', '🦊', '🐯', '🦁', '🐸', '🐵', '🦄', '🐙', '🐝', '🌸', '🌻', '⭐', '🔥', '⚽', '🎸', '🚀', '🍕'];
import { Next } from '../ui/icons.jsx';
import { canInstall, install, isIOS, isAndroid } from '../lib/install.js';
import { useDesktop, DeskHead } from '../ui/desk.jsx';
import { driveConfigured } from '../lib/driveAuth.js';
import { DriveSettings } from '../ui/Drive.jsx';
import { ImportData } from './ImportData.jsx';
import { TaskExport } from './TaskExport.jsx';

export function Family({ onJoin }) {
  const s = useStore();
  const uid = s.user.uid;
  const me = s.profile;
  const admin = s.family && s.family.admin === uid;
  const [editMe, setEditMe] = useState(false);
  const [conf, setConf] = useState(null);
  const [code, setCode] = useState(false);
  const [help, setHelp] = useState(false);
  const [imp, setImp] = useState(false);
  const [drv, setDrv] = useState(false);
  const [exp, setExp] = useState(false);
  const [size, setSize] = useSize(uid);
  const desk = useDesktop();
  const color = (s.member && s.member.color) || me.color;
  const taken = s.members.filter((m) => m.id !== uid).map((m) => m.color);

  const share = async () => {
    const url = `${location.origin}${location.pathname}?code=${encodeURIComponent(s.family.code)}`;
    const text = `Rejoins notre famille sur Familist ! Crée ton compte, puis entre le code : ${s.family.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Familist', text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Invitation copiée.'); }
    } catch (e) { /* partage annulé */ }
  };

  const invite = s.member && s.family && (
  <section class="card pad invite">
    <h2 style="margin:0;font-size:17px;font-weight:800">Inviter quelqu’un</h2>
    <p style="margin:0;font-size:14px" class="muted">Chacun crée son compte, puis entre ce code pour rejoindre la famille.</p>
    <div class="coderow">
      <span class="code">{s.family.code}</span>
      <button type="button" class="btn small" style="padding:0 16px" onClick={share}>Partager</button>
    </div>
    {admin && <button type="button" class="link" style="align-self:flex-start;padding:2px 0" onClick={() => setCode(true)}>Changer le code</button>}
  </section>
  );

  return (
    <>
      {desk
        ? <DeskHead title="Famille" sub={s.member && s.family ? `${s.members.length} membre${s.members.length > 1 ? 's' : ''} · code ${s.family.code}` : 'Votre compte'} />
        : <h1 class="title">Famille</h1>}
      <div class="famgrid">
      <div class="famcol">
      <section class="card" style="padding:16px;display:flex;align-items:center;gap:14px">
        <Avatar name={me.name} color={color} av={me.av} fr={me.fr} size="lg" />
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:18px"><Name p={me} /></div>
          <div class="muted" style="font-size:14px;overflow-wrap:anywhere">{s.user.email}{admin ? ' · administrateur' : ''}</div>
        </div>
        <button type="button" class="btn soft" onClick={() => setEditMe(true)}>Modifier</button>
      </section>

      {s.member ? (
        <>
          <section class="section">
            <h2 class="cap">Membres · {s.members.length}</h2>
            <div class="card">
              {s.members.map((m) => (
                <div class="row" key={m.id}>
                  <Avatar name={m.name} color={m.color} av={m.av} fr={m.fr} size="md" />
                  <Name p={m} style="flex:1;font-weight:600" />
                  <span class="muted" style="font-size:14px">{m.id === uid ? 'Vous' : 'Compte actif'}{s.family && s.family.admin === m.id ? ' · admin' : ''}</span>
                  {admin && m.id !== uid && (
                    <button type="button" class="link danger-text" onClick={() => setConf({
                      text: `Retirer ${m.name} de la famille ? Ses tâches perso et pro restent à lui.`, action: 'Retirer', yes: () => removeMember(m.id)
                    })}>Retirer</button>
                  )}
                </div>
              ))}
            </div>
          </section>
          {!desk && invite}
        </>
      ) : (
        <section class="card pad">
          <h2 style="margin:0;font-size:17px;font-weight:800">Pas encore de famille</h2>
          <p style="margin:0;font-size:14px" class="muted">Rejoignez votre famille avec son code, ou créez un espace famille, pour partager les courses, les menus et les tâches.</p>
          <button type="button" class="btn" onClick={onJoin}>Rejoindre ou créer une famille</button>
        </section>
      )}

      </div>
      <div class="famcol">
      {desk && invite}
      <section class="card">
        <div class="setting">
          <span>Ma couleur</span>
          <span class="colors" style="gap:6px" role="group" aria-label="Ma couleur">
            {COLORS.slice(0, 6).map((c) => (
              <button type="button" key={c} class="swatch" style={{ background: c, width: '28px', height: '28px' }} aria-label={'Couleur ' + c}
                aria-pressed={c === color ? 'true' : 'false'} disabled={taken.includes(c)} onClick={() => saveIdentity({ color: c })} />
            ))}
          </span>
        </div>
        <label class="setting">
          <span>Thème</span>
          <select value={me.theme || 'auto'} onChange={(e) => updateMe({ theme: e.target.value })}>
            <option value="auto">Automatique</option>
            <option value="light">Clair</option>
            <option value="dark">Sombre</option>
          </select>
        </label>
        <label class="setting">
          <span>Taille de l’interface<small class="setnote">Pour votre compte, sur cet appareil</small></span>
          <select value={size} onChange={(e) => setSize(e.target.value)}>
            {SIZES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <button type="button" class="setting" onClick={() => (canInstall() ? install() : setHelp(true))}>
          <span>{desk && !isIOS() && !isAndroid() ? 'Installer l’app sur l’ordinateur' : 'Installer sur l’écran d’accueil'}</span><Next style="color:var(--muted)" />
        </button>
        {driveConfigured && (
          <button type="button" class="setting" onClick={() => setDrv(true)}>
            <span>Google Drive{me.gd ? ' · relié' : ''}</span><Next style="color:var(--muted)" />
          </button>
        )}
        <button type="button" class="setting" onClick={() => setExp(true)}>
          <span>Exporter mes tâches</span><Next style="color:var(--muted)" />
        </button>
        <button type="button" class="setting" onClick={() => setImp(true)}>
          <span>Importer</span><Next style="color:var(--muted)" />
        </button>
      </section>
      <div style="display:flex;gap:20px;flex-wrap:wrap">
        <button type="button" class="textbtn" onClick={logOut}>Se déconnecter</button>
        {s.member && <button type="button" class="textbtn red" onClick={() => setConf({
          text: admin && s.members.length > 1
            ? 'Quitter la famille ? Le rôle d’administrateur passera au membre le plus ancien. Vos listes perso et pro restent à vous.'
            : 'Quitter la famille ? Vous ne verrez plus les courses, les menus ni les tâches de la famille.',
          action: 'Quitter la famille', yes: leaveFamily
        })}>Quitter la famille</button>}
      </div>
      <p class="note" style="margin:0">Familist · version {__APP_VERSION__}</p>
      </div>
      </div>

      {editMe && <EditMe me={me} color={color} taken={taken} onClose={() => setEditMe(false)} />}
      {conf && <Confirm text={conf.text} action={conf.action} onNo={() => setConf(null)} onYes={() => { conf.yes(); setConf(null); }} />}
      {code && (
        <Prompt title="Code de la famille" label="Nouveau code (au moins 8 caractères)" value={randomCode()} onCancel={() => setCode(false)}
          extra={<p class="note" style="margin:0">L’ancien code ne marchera plus. Les membres actuels restent dans la famille.</p>}
          onSave={async (v) => {
            try { await changeCode(v); setCode(false); toast('Code changé.'); } catch (e) { toast(e.message); }
          }} />
      )}
      {help && <InstallHelp onClose={() => setHelp(false)} />}
      {drv && <DriveSettings onClose={() => setDrv(false)} />}
      {exp && <TaskExport onClose={() => setExp(false)} />}
      {imp && <ImportData onClose={() => setImp(false)} />}
    </>
  );
}

function EditMe({ me, color, taken, onClose }) {
  const [name, setName] = useState(me.name);
  const [c, setC] = useState(color);
  const [av, setAv] = useState(me.av || '');
  const [still, setStill] = useState(''); // la même photo, sans mouvement
  const [nf, setNf] = useState(me.nf || '');
  const [nc, setNc] = useState(me.nc || '');
  const [fr, setFr] = useState(me.fr || '');
  const kind = av ? av.slice(0, 1) : 'l';
  const [mode, setMode] = useState(kind);
  const save = () => {
    if (!name.trim()) return;
    saveIdentity({ name, color: c, av, nf, nc, fr });
    onClose();
  };
  return (
    <Sheet title="Mon profil" onCancel={onClose} onSave={save}>
      <div class="field">
        <span class="lbl">Photo de profil</span>
        <div class="avpick">
          <Avatar name={name} color={c} av={av} fr={fr} size="xl" />
          <div class="seg" role="group" aria-label="Type d’avatar" style="flex:1">
            {[['l', 'Lettre'], ['e', 'Emoji'], ['p', 'Photo']].map(([k, l]) => (
              <button type="button" key={k} aria-pressed={mode === k ? 'true' : 'false'} onClick={() => setMode(k)}>{l}</button>
            ))}
          </div>
        </div>
        {mode === 'l' && (
          <input class="input" aria-label="Lettres de l’avatar" maxLength={2} placeholder={initial(name)} value={av.startsWith('l:') ? av.slice(2) : ''}
            onInput={(e) => { const v = e.target.value.trim().toUpperCase(); setAv(v ? 'l:' + v : ''); }} />
        )}
        {mode === 'e' && (
          <>
            <div class="emojis" role="group" aria-label="Choisir un emoji">
              {EMOJIS.map((x) => (
                <button type="button" key={x} aria-label={x} aria-pressed={av === 'e:' + x ? 'true' : 'false'} onClick={() => setAv('e:' + x)}>{x}</button>
              ))}
            </div>
            <input class="input" aria-label="Autre emoji" maxLength={8} placeholder="Ou tapez un emoji du clavier"
              onInput={(e) => { const v = e.target.value.trim(); if (v) setAv('e:' + [...v].slice(0, 2).join('')); }} />
          </>
        )}
        {mode === 'p' && (
          <div class="stack" style="gap:8px">
            <PhotoInput motion class="btn ghost" label="Choisir une photo de profil" onPhoto={(url, fixed) => { setAv('p:' + url); setStill(fixed || ''); }} size={256}>
              {av.startsWith('p:') ? 'Changer de photo' : 'Photo, GIF ou vidéo'}
            </PhotoInput>
            {still && av.startsWith('p:data:image/gif') && <button type="button" class="link" style="align-self:flex-start" onClick={() => setAv('p:' + still)}>Garder la photo sans mouvement</button>}
            {av.startsWith('p:') && <button type="button" class="link danger-text" style="align-self:flex-start" onClick={() => setAv('')}>Retirer la photo</button>}
          </div>
        )}
      </div>
      <div class="field">
        <span class="lbl">Cadre{fr && frameName(fr) ? ' : ' + frameName(fr) : ''}</span>
        <div class="framepick">
          <button type="button" class="none" aria-label="Aucun cadre" aria-pressed={fr ? 'false' : 'true'} onClick={() => setFr('')}>
            <Avatar name={name} color={c} av={av} size="md" />
          </button>
          {FRAME_GROUPS.map(([g, list]) => (
            <div class="fgroup" role="group" aria-label={'Cadres : ' + g} key={g}>
              <span class="ftitle">{g}</span>
              <div class="frames">
                {list.map(([k, l]) => (
                  <button type="button" key={k} aria-label={'Cadre ' + l} title={l} aria-pressed={fr === k ? 'true' : 'false'} onClick={() => setFr(k)}>
                    <Avatar name={name} color={c} av={av} fr={k} size="md" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div class="field">
        <label for="mn">Prénom</label>
        <input id="mn" class="input" value={name} maxLength={30} onInput={(e) => setName(e.target.value)} />
      </div>
      <div class="field">
        <span class="lbl">Mon prénom s’affiche ainsi</span>
        <div class="namepreview"><Name p={{ name: name || 'Prénom', nf, nc }} /></div>
        <div class="fontpick" role="group" aria-label="Police du prénom">
          {NAME_FONTS.map(([k, l, ff]) => (
            <button type="button" key={k || 'base'} aria-pressed={nf === k ? 'true' : 'false'} style={ff ? { fontFamily: ff } : null} onClick={() => setNf(k)}>{l}</button>
          ))}
        </div>
        <div class="colors" role="group" aria-label="Couleur du prénom" style="gap:10px">
          {NAME_COLORS.map((x) => (
            <button type="button" key={x || 'base'} class={'swatch' + (x ? '' : ' plain')} style={x ? { background: x } : null}
              aria-label={x ? 'Prénom en ' + x : 'Prénom couleur normale'} aria-pressed={nc === x ? 'true' : 'false'} onClick={() => setNc(x)}>{x ? '' : 'Aa'}</button>
          ))}
        </div>
      </div>
      <div class="field">
        <span class="lbl">Ma couleur</span>
        <div class="colors" style="gap:12px">
          {COLORS.slice(0, 6).map((x) => (
            <button type="button" key={x} class="swatch lg" style={{ background: x }} aria-label={'Couleur ' + x} aria-pressed={x === c ? 'true' : 'false'}
              disabled={taken.includes(x)} onClick={() => setC(x)} />
          ))}
        </div>
        {taken.length > 0 && <span class="note">Les couleurs pâles sont déjà prises.</span>}
      </div>
    </Sheet>
  );
}

function InstallHelp({ onClose }) {
  return (
    <Sheet title="Installer Familist" onCancel={onClose}>
      <div class="box" style="background:var(--bg)">
        <h2>iPhone et iPad</h2>
        <p style="margin:0;line-height:1.45">Ouvrez Familist dans Safari, touchez le bouton Partager (le carré avec une flèche), puis « Sur l’écran d’accueil ».</p>
      </div>
      <div class="box" style="background:var(--bg)">
        <h2>Android</h2>
        <p style="margin:0;line-height:1.45">Dans Chrome, ouvrez le menu (les trois points), puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</p>
      </div>
      <p class="note" style="margin:0">Une fois installée, Familist s’ouvre comme une application et marche aussi sans réseau.</p>
    </Sheet>
  );
}
