import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api, Erreur } from './api.ts';
import { useDonnees } from './donnees.tsx';
import { Terminer } from './lives.tsx';
import { guillemets } from './outils.ts';
import { useAction, useRevenir } from './saisie.ts';
import { Dialogue, Recap, Retour, Vers } from './ui.tsx';

const BASE = '/parametres/diffusion/yt';
const Lien = ({ a, children }: { a: string; children: string }) => <a href={a} target="_blank" rel="noreferrer">{children}</a>;

const RESULTATS: Record<string, string> = {
  refus: "Vous n'avez pas donné l'accord. La chaîne n'est pas connectée.",
  expire: 'La demande a expiré. Appuyez de nouveau sur «\u00a0Connecter YouTube\u00a0».',
  incomplet: "Il manque l'autorisation de gérer YouTube. Recommencez, et cochez la case YouTube si Google la montre.",
  sanschaine: "Ce compte n'a pas de chaîne YouTube. Recommencez et choisissez le compte de la chaîne de l'église.",
  service: "Le service YouTube n'est pas activé dans le projet Google. Activez «\u00a0YouTube Data API v3\u00a0» (étape 2 du guide), attendez quelques minutes, puis recommencez.",
  reseau: 'Google ne répond pas. Vérifiez la connexion internet, puis recommencez.',
  erreur: "Google n'a pas accepté la connexion. Vérifiez le fichier d'accès, puis recommencez.",
};
interface Acces { configure: boolean; retour: string }
function useAcces() {
  const [a, setA] = useState<Acces | null>(null);
  useEffect(() => { void api<Acces>('GET', '/youtube').then(setA).catch(() => {}); }, []);
  return a;
}

/** Page YouTube de Paramètres > Où diffuser. */
export function ReglerYouTube() {
  const { etat, recharger, annoncer } = useDonnees(), aller = useNavigate(), [q] = useSearchParams(), acces = useAcces();
  const { lancer, occupe, erreur } = useAction(), retrait = useAction(), [retirer, setRetirer] = useState(false);
  const y = etat.youtube, p = etat.plateformes.find((x) => x.id === 'yt')!, google = q.get('google');
  useEffect(() => {
    if (google !== 'ok') return;
    void recharger(); annoncer('La chaîne YouTube est connectée.');
    void aller(BASE, { replace: true });
  }, [google]);
  const connecter = () => void lancer(async () => { location.href = (await api<{ url: string }>('POST', '/youtube/connexion', {})).url; });
  const n = etat.lives.filter((l) => l.ou.includes('yt') && !l.passe).length;
  const vmix = <p className="note"><strong>Dans vMix, une seule fois&nbsp;:</strong> ouvrez les réglages de diffusion (roue dentée à côté de {guillemets('Stream')}), choisissez la sortie {p.sortie}, puis la destination {guillemets('Custom RTMP Server')}. Régie Live y mettra l'adresse et la clé à chaque live.</p>;
  return <div className="etroit pile">
    <Retour vers="/parametres/diffusion">Retour à {guillemets('Où diffuser')}</Retour>
    <h1>YouTube</h1>
    {google && google !== 'ok' && <p role="alert" className="alerte">{RESULTATS[google] ?? RESULTATS.erreur}</p>}
    {y.relie && !y.perdu && <p role="status" className="succes" style={{ margin: 0 }}>{guillemets(y.chaine)} est connectée.</p>}
    {y.perdu && <p role="alert" className="alerte"><strong>La chaîne {guillemets(y.chaine)} est à reconnecter.</strong> L'accès a expiré ou a été retiré.</p>}
    {y.avis && <p role="alert" className="alerte">{y.avis}</p>}
    {!y.relie && <div className="carte pile">
      <p>Une fois la chaîne connectée, Régie Live crée les lives sur YouTube, envoie le titre et l'affiche, et montre si le public voit vraiment le live.</p>
      <strong>Avant de commencer, il faut&nbsp;:</strong>
      <ul className="liste">
        <li>être propriétaire ou gestionnaire de la chaîne&nbsp;;</li>
        <li>avoir activé la diffusion en direct sur <Lien a="https://www.youtube.com/features">youtube.com/features</Lien> (la première fois, YouTube peut demander 24&nbsp;heures)&nbsp;;</li>
        <li>avoir validé la chaîne sur <Lien a="https://www.youtube.com/verify">youtube.com/verify</Lien>, pour pouvoir envoyer une affiche.</li>
      </ul>
      {acces && !acces.configure && <Vers to={BASE + '/acces'} className="principal">Commencer</Vers>}
    </div>}
    {erreur && <p role="alert" className="erreur">{erreur.message}</p>}
    {acces?.configure && (!y.relie || y.perdu) && <>
      <p>Google va vous demander votre accord. Choisissez le compte de la chaîne. Régie Live ne verra jamais votre mot de passe.</p>
      <button className="principal" disabled={occupe} onClick={connecter}>{y.perdu ? 'Reconnecter YouTube' : 'Connecter YouTube'}</button>
    </>}
    <div className="carte pile"><Recap lignes={[
      ...(y.relie ? [{ nom: 'Chaîne', valeur: y.chaine }] : []),
      { nom: 'Sortie de vMix', valeur: 'Sortie ' + p.sortie, vers: BASE + '/sortie' },
      { nom: 'Vidéos pour enfants', valeur: p.enfants ? 'Oui' : 'Non', vers: BASE + '/enfants' },
      ...(acces?.configure ? [{ nom: "Fichier d'accès Google", valeur: 'Enregistré', vers: BASE + '/acces' }] : []),
    ]} />{y.relie && vmix}</div>
    <Terminer vers="/parametres/diffusion" />
    {y.relie && <button className="lien rouge" onClick={() => setRetirer(true)}>Déconnecter YouTube</button>}
    {retirer && <Dialogue danger titre="Déconnecter YouTube&nbsp;?" oui={retrait.occupe ? 'Un instant…' : 'Oui, déconnecter'} non="Non, garder" occupe={retrait.occupe} erreur={retrait.erreur?.message}
      texte={`${n ? (n > 1 ? `Les ${n} lives prévus seront retirés de YouTube, mais gardés ici. ` : 'Le live prévu sera retiré de YouTube, mais gardé ici. ') : ''}Les anciens lives restent sur la chaîne. Vous pourrez la reconnecter plus tard.`}
      fermer={() => { if (!retrait.occupe) setRetirer(false); }} valider={() => void retrait.lancer(async () => {
        await api('DELETE', '/youtube'); await recharger(); setRetirer(false);
        annoncer('YouTube est déconnecté.'); void aller(BASE, { replace: true });
      })} />}
  </div>;
}

/** Guide pour créer l'accès Google, puis choix du fichier. */
export function AccesGoogle() {
  const acces = useAcces(), { annoncer } = useDonnees(), revenir = useRevenir(), { lancer, occupe, erreur } = useAction(), [copie, setCopie] = useState(false);
  return <div className="etroit pile">
    <Retour vers={BASE}>Retour à YouTube</Retour>
    <div className="pile serre"><h1>Accès Google</h1><p>À faire une seule fois, sur un ordinateur, avec le compte Google de la chaîne. C'est gratuit. Comptez une quinzaine de minutes. Les noms peuvent changer un peu sur le site de Google.</p></div>
    <div className="carte pile">
      <h2>1. Créer un projet</h2>
      <p>Ouvrez <Lien a="https://console.cloud.google.com/projectcreate">console.cloud.google.com</Lien>, connectez-vous, écrivez {guillemets('Regie Live')} comme nom, puis créez le projet.</p>
      <h2>2. Activer YouTube</h2>
      <p>Ouvrez <Lien a="https://console.cloud.google.com/apis/library/youtube.googleapis.com">YouTube Data API v3</Lien>, vérifiez que le bon projet est choisi en haut, puis appuyez sur {guillemets('Activer')}.</p>
      <h2>3. Dire qui utilise l'application</h2>
      <p>Ouvrez <Lien a="https://console.cloud.google.com/auth/overview">Google Auth Platform</Lien> et commencez.</p>
      <ul className="liste">
        <li>Si Google propose {guillemets('Personnel')} et que la chaîne appartient à ce compte, choisissez-le&nbsp;: c'est le plus simple.</li>
        <li>Sinon, choisissez {guillemets('Externe')}. Ensuite, dans {guillemets('Audience')}, appuyez sur {guillemets("Publier l'application")}. Sans cela, il faudrait reconnecter la chaîne tous les 7&nbsp;jours.</li>
      </ul>
      <h2>4. Créer l'accès</h2>
      <p>Dans {guillemets('Clients')}, créez un client de type {guillemets('Application Web')}. Dans {guillemets('URI de redirection autorisés')}, collez exactement&nbsp;:</p>
      <p className="note adresse">{acces?.retour ?? '…'}</p>
      <button className="contour" disabled={!acces} onClick={() => void navigator.clipboard.writeText(acces!.retour).then(() => setCopie(true), () => {})}>{copie ? 'Adresse copiée' : "Copier l'adresse"}</button>
      <h2>5. Choisir le fichier</h2>
      <p>Téléchargez le fichier JSON proposé par Google, puis choisissez-le ici. Il est secret&nbsp;: ne l'envoyez à personne. Régie Live le garde chiffré.</p>
      {erreur && <p role="alert" className="erreur">{erreur.message}</p>}
      <label className="principal choix-image">{occupe ? 'Un instant…' : 'Choisir le fichier'}
        <input type="file" accept="application/json,.json" aria-label="Choisir le fichier d'accès Google" disabled={occupe} onChange={(e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (f) void lancer(async () => {
            if (f.size > 20_000) throw new Erreur("Ce n'est pas le bon fichier. Choisissez le fichier JSON téléchargé depuis Google.");
            await api('PUT', '/youtube/acces', { fichier: await f.text() });
            annoncer("L'accès Google est enregistré. Vous pouvez connecter la chaîne."); revenir(BASE);
          });
        }} />
      </label>
      <p className="petit">Ensuite, si Google affiche {guillemets("Google n'a pas validé cette application")}, c'est normal&nbsp;: c'est votre propre accès. Choisissez {guillemets('Paramètres avancés')}, puis continuez.</p>
    </div>
  </div>;
}

/** Ce que YouTube sait d'un live prévu. */
export function SurYouTube({ id }: { id: string }) {
  const { youtube: y, lives } = useDonnees().etat, l = y.lives[id], live = lives.find((x) => x.id === id);
  if (!y.relie || !live?.ou.includes('yt')) return null;
  if (y.perdu) return <p className="alerte">YouTube est à reconnecter&nbsp;: ce live n'y est pas à jour.</p>;
  return <>
    {l?.erreur ? <p className="alerte"><strong>Pas encore à jour sur YouTube.</strong> {l.erreur} Régie Live réessaie tout seul.</p>
      : l?.lien ? <p><Lien a={l.lien}>Voir la page du live sur YouTube</Lien></p> : !live.passe && <p className="petit">Envoi à YouTube en cours…</p>}
    {l?.avis && <p className="alerte">{l.avis}</p>}
  </>;
}
