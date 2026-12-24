import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api, Erreur } from './api.ts';
import { useDonnees } from './donnees.tsx';
import { Terminer } from './lives.tsx';
import { guillemets } from './outils.ts';
import { useAction, useGarde, useRevenir, useSaisie } from './saisie.ts';
import { Champ, Dialogue, DialogueQuitter, Formulaire, Recap, Retour, Vers } from './ui.tsx';

const BASE = '/parametres/ordinateur';
export function Ordinateur() {
  const { sujet } = useParams(), { etat, recharger, annoncer, suivre } = useDonnees(), aller = useNavigate();
  const [delier, setDelier] = useState(false), action = useAction(), test = useAction(), [resultat, setResultat] = useState('');
  const { lie, relie, nom, vmix } = etat.ordinateur;
  if (sujet === 'relier') return <Relier />;
  if (sujet === 'port' && vmix) return <Port port={vmix.port} />;
  const probleme = !lie ? "L'ordinateur de la chapelle n'est pas encore relié." : !relie ? "L'ordinateur de la chapelle ne répond pas. Vérifiez qu'il est allumé, relié à internet, et que le programme Régie Live est ouvert."
    : vmix?.etat === 'acces' ? `vMix refuse l'accès. Dans vMix, ouvrez Settings, puis Web Controller, et cochez ${guillemets('Allow software on this computer access without login')}.`
    : vmix?.etat !== 'ok' ? 'vMix ne répond pas. Ouvrez vMix, et vérifiez le numéro de port ci-dessous.' : '';
  const n = vmix?.sources.length ?? 0;
  return <div className="etroit pile">
    <Retour vers="/parametres">Retour aux paramètres</Retour>
    <h1>Ordinateur et vMix</h1>
    <p role="status" className={probleme ? 'alerte' : 'succes'} style={{ margin: 0 }}>{probleme || "Tout fonctionne\u00a0: l'ordinateur et vMix répondent."}</p>
    {lie ? <>
      <div className="carte"><Recap lignes={[
        { nom: 'Ordinateur relié', valeur: nom, vers: BASE + '/relier' },
        { nom: 'Port de vMix', valeur: vmix ? String(vmix.port) : 'Inconnu', vers: vmix ? BASE + '/port' : undefined },
        { nom: 'Version de vMix', valeur: vmix?.version || 'Inconnue' },
        { nom: 'Vidéos, images et sons trouvés', valeur: vmix?.etat === 'ok' ? `${n}${n ? '\u00a0: ' + vmix.sources.map((s) => s.nom).join(', ') : ''}` : 'Inconnu' },
      ]} /></div>
      <button className="contour" disabled={test.occupe} onClick={() => void test.lancer(async () => { setResultat(''); await suivre(); setResultat("L'état affiché en haut est à jour."); })}>Vérifier maintenant</button>
      {resultat && <p role="status">{resultat}</p>}
    </> : <div className="carte pile">
      <p>Un petit programme sur l'ordinateur de la chapelle permet à Régie Live de commander vMix. Il faut l'installer une seule fois.</p>
      <Vers to={BASE + '/relier'} className="principal">Relier un ordinateur</Vers>
    </div>}
    <Terminer vers="/parametres" />
    {lie && <button className="lien rouge" onClick={() => setDelier(true)}>Ne plus utiliser cet ordinateur</button>}
    {delier && <Dialogue danger titre="Ne plus utiliser cet ordinateur&nbsp;?" texte={`${guillemets(nom)} ne pourra plus être commandé par Régie Live. Pour le relier de nouveau, il faudra un nouveau code.`} oui="Oui, le retirer" non="Non, le garder"
      occupe={action.occupe} erreur={action.erreur?.message} fermer={() => { setDelier(false); action.setErreur(null); }} valider={() => void action.lancer(async () => {
        await api('DELETE', '/ordinateur'); await recharger();
        annoncer("L'ordinateur est retiré."); setDelier(false);
        void aller(BASE, { replace: true });
      })} />}
  </div>;
}

function Relier() {
  const { etat, recharger, annoncer } = useDonnees(), revenir = useRevenir(), { lancer, occupe, erreur } = useAction();
  const [code, setCode] = useState(''), [depart] = useState(() => ({ nom: etat.ordinateur.nom, lie: etat.ordinateur.lie })), [absent, setAbsent] = useState(false);
  // Le code a servi quand la liaison s'établit après l'avoir affiché.
  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => void api<{ utilise: boolean }>('GET', '/ordinateur/code').then(async ({ utilise }) => {
      if (!utilise) return;
      clearInterval(t);
      await recharger(); annoncer("L'ordinateur de la chapelle est relié."); revenir(BASE);
    }).catch(() => {}), 2000);
    return () => clearInterval(t);
  }, [code]);
  return <div className="etroit pile">
    <Retour vers={BASE}>Retour à Ordinateur et vMix</Retour>
    <div className="pile serre"><h1>Relier un ordinateur</h1><p>À faire sur l'ordinateur de la chapelle, celui où vMix est installé.</p></div>
    <div className="carte pile">
      <h2>1. Installer le programme</h2>
      <p>Sur l'ordinateur de la chapelle, téléchargez le programme et ouvrez-le. Windows peut afficher un avertissement, car le programme est nouveau et n'est pas signé&nbsp;: choisissez {guillemets('Informations complémentaires')}, puis {guillemets('Exécuter quand même')}.</p>
      <button className="contour" onClick={() => void fetch('/api/ordinateur/programme', { method: 'HEAD' }).then((r) => { setAbsent(!r.ok); if (r.ok) location.href = '/api/ordinateur/programme'; })}>Télécharger le programme</button>
      {absent && <p role="alert" className="erreur">Le programme n'a pas encore été préparé sur le serveur.</p>}
    </div>
    <div className="carte pile">
      <h2>2. Recopier l'adresse et le code</h2>
      {code ? <>
        <p>Dans la page qui s'ouvre sur l'ordinateur de la chapelle, écrivez cette adresse&nbsp;:</p>
        <p className="note adresse">{location.origin}</p>
        <p>Puis ce code&nbsp;:</p>
        <div className="code" aria-label={'Code ' + code.split('').join(' ')}>{code.slice(0, 3)}&nbsp;{code.slice(3)}</div>
        <p className="petit">Ce code marche une seule fois, pendant 10 minutes. {depart.lie && `L'ordinateur ${guillemets(depart.nom)} sera remplacé. `}Cette page avancera toute seule.</p>
      </> : <p>Quand le programme est ouvert, demandez un code.</p>}
      {erreur && <p role="alert" className="erreur">{erreur.message}</p>}
      <button className={code ? 'contour' : 'principal'} disabled={occupe} onClick={() => void lancer(async () => setCode((await api<{ code: string }>('POST', '/ordinateur/code', {})).code))}>{code ? 'Demander un autre code' : 'Afficher un code'}</button>
    </div>
  </div>;
}

function Port({ port }: { port: number }) {
  const { recharger, annoncer } = useDonnees(), revenir = useRevenir();
  const { v, maj, modifie } = useSaisie({ port: String(port) }), { blocage, liberer } = useGarde(modifie), { occupe, erreur, lancer } = useAction();
  return <div className="etroit pile">
    <Retour vers={BASE}>Retour sans changer</Retour>
    <h1>Port de vMix</h1>
    <Formulaire erreur={erreur} occupe={occupe} bouton="Enregistrer" champs={['port']} envoyer={() => void lancer(async () => {
      if (!/^\d{1,5}$/.test(v.port.trim())) throw new Erreur('Écrivez un numéro entre 1 et 65535.', 'port');
      if (modifie) { await api('PATCH', '/ordinateur', { port: Number(v.port) }); await recharger(); annoncer("C'est enregistré."); }
      liberer(); revenir(BASE);
    })}>
      <Champ nom="port" label="Numéro de port de vMix" inputMode="numeric" autoComplete="off" valeur={v.port} changer={(x) => maj({ port: x })} aide="Il est affiché dans vMix : Settings, puis Web Controller. C'est presque toujours 8088." />
    </Formulaire>
    <DialogueQuitter blocage={blocage} oublier={() => {}} />
  </div>;
}
