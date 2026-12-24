import { useState, type ReactNode } from 'react';
import type { Session } from '../../partage/modele.ts';
import { api } from './api.ts';
import { useAction } from './saisie.ts';
import { Champ, ChampMdp, Formulaire } from './ui.tsx';

const Cadre = ({ texte, children }: { texte: string; children: ReactNode }) => <main className="connexion pile">
  <div className="pile serre"><h1>Régie Live</h1><p>{texte}</p></div>{children}
</main>;

export function Connexion({ session, suite }: { session: Exclude<Session, { etat: 'connecte' }>; suite: () => Promise<void> }) {
  const [v, setV] = useState({ code: '', nom: '', identifiant: '', mdp: '', actuel: '' });
  const maj = (c: Partial<typeof v>) => setV((a) => ({ ...a, ...c }));
  const { occupe, erreur, lancer } = useAction();
  const envoyer = (url: string, corps: object) => () => void lancer(async () => { await api('POST', url, corps); setV({ code: '', nom: '', identifiant: '', mdp: '', actuel: '' }); await suite(); });
  const { code, nom, identifiant, mdp, actuel } = v;

  if (session.etat === 'installation') return <Cadre texte="Première utilisation : créez le compte de la personne responsable.">
    <Formulaire erreur={erreur} occupe={occupe} bouton="Créer mon compte" champs={['code', 'nom', 'identifiant', 'mdp']} envoyer={envoyer('/installation', { code, nom, identifiant, mdp })}>
      <Champ nom="code" label="Code d'installation" inputMode="numeric" autoComplete="off" aide="8 chiffres, affichés au démarrage du serveur." valeur={code} changer={(x) => maj({ code: x })} />
      <Champ nom="nom" label="Votre nom" autoComplete="name" maxLength={60} valeur={nom} changer={(x) => maj({ nom: x })} />
      <Champ nom="identifiant" label="Identifiant" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={60} aide="Le mot à écrire pour vous connecter, sans espace." valeur={identifiant} changer={(x) => maj({ identifiant: x })} />
      <ChampMdp nom="mdp" label="Mot de passe" autoComplete="new-password" aide="Au moins 8 caractères." valeur={mdp} changer={(x) => maj({ mdp: x })} />
    </Formulaire>
  </Cadre>;

  if (session.etat === 'motDePasse') return <Cadre texte={`Bonjour ${session.moi.nom}. Choisissez maintenant votre propre mot de passe.`}>
    <Formulaire erreur={erreur} occupe={occupe} bouton="Enregistrer et continuer" champs={['actuel', 'mdp']} envoyer={envoyer('/mot-de-passe', { actuel, mdp })}
      apres={<button type="button" className="lien" onClick={envoyer('/deconnexion', {})}>Se déconnecter</button>}>
      <ChampMdp nom="actuel" label="Mot de passe provisoire" autoComplete="current-password" aide="Celui que l'on vous a donné." valeur={actuel} changer={(x) => maj({ actuel: x })} />
      <ChampMdp nom="mdp" label="Votre nouveau mot de passe" autoComplete="new-password" aide="Au moins 8 caractères." valeur={mdp} changer={(x) => maj({ mdp: x })} />
    </Formulaire>
  </Cadre>;

  return <Cadre texte="Connectez-vous pour piloter le live de l'église.">
    <Formulaire erreur={erreur} occupe={occupe} bouton="Se connecter" champs={[]} envoyer={envoyer('/connexion', { identifiant, mdp })}>
      <Champ nom="identifiant" label="Identifiant" autoComplete="username" autoCapitalize="none" spellCheck={false} valeur={identifiant} changer={(x) => maj({ identifiant: x })} />
      <ChampMdp nom="mdp" label="Mot de passe" autoComplete="current-password" valeur={mdp} changer={(x) => maj({ mdp: x })} />
    </Formulaire>
    <p className="gris">Mot de passe oublié&nbsp;? Demandez à une personne responsable.</p>
  </Cadre>;
}
