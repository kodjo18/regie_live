import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import type { Role } from '../../partage/modele.ts';
import { api } from './api.ts';
import { useDonnees } from './donnees.tsx';
import { Terminer } from './lives.tsx';
import { guillemets } from './outils.ts';
import { useAction, useGarde, useRevenir, useSaisie } from './saisie.ts';
import { Champ, ChampMdp, Dialogue, DialogueQuitter, Formulaire, Options, Recap, Retour, Vers } from './ui.tsx';

export const ROLES: Record<Role, [string, string]> = {
  responsable: ['Responsable', 'Peut tout faire, y compris gérer les utilisateurs'],
  equipe: ['Équipe de régie', 'Prépare, démarre et arrête les lives'],
};

export function Utilisateurs() {
  const { etat } = useDonnees();
  return <div className="moyen pile">
    <Retour vers="/parametres">Retour aux paramètres</Retour>
    <h1>Utilisateurs</h1>
    <p>Les personnes qui peuvent se connecter à Régie Live.</p>
    {etat.utilisateurs!.map((u) => <article key={u.id} className="carte fiche">
      <div className="infos">
        <div className="titre-badge"><h2>{u.nom}</h2>{u.id === etat.moi.id && <span className="badge">Vous</span>}</div>
        <span>{ROLES[u.role][0]}</span>
        <span className="gris" style={{ overflowWrap: 'anywhere' }}>Identifiant&nbsp;: {u.identifiant}</span>
      </div>
      <div className="actions"><Vers to={'/parametres/utilisateurs/' + u.id} className="contour" aria-label={'Modifier ' + u.nom}>Modifier</Vers></div>
    </article>)}
    <Vers to="/parametres/utilisateurs/nouveau" className="contour" style={{ minHeight: 60, fontSize: 20 }}>Ajouter un utilisateur</Vers>
  </div>;
}

const TITRES = { nom: 'Nom', identifiant: 'Identifiant', role: 'Rôle', 'mot-de-passe': 'Nouveau mot de passe' } as const;
type SujetUtilisateur = keyof typeof TITRES;
const TOUS = Object.keys(TITRES) as SujetUtilisateur[];

export function ModifierUtilisateur() {
  const { id = '', sujet } = useParams(), { etat, recharger, annoncer } = useDonnees(), aller = useNavigate();
  const [supprimer, setSupprimer] = useState(false), action = useAction();
  const base = '/parametres/utilisateurs/' + id;
  if (id === 'nouveau') return <FormUtilisateur sujets={TOUS} parent="/parametres/utilisateurs" />;
  const u = etat.utilisateurs!.find((x) => x.id === id), moi = id === etat.moi.id;
  if (!u) return supprimer ? null : <Navigate to="/parametres/utilisateurs" replace />;
  const permis = (s: string) => !moi || s === 'nom' || s === 'identifiant';
  if (sujet && TOUS.includes(sujet as SujetUtilisateur) && permis(sujet)) return <FormUtilisateur key={sujet} id={id} sujets={[sujet as SujetUtilisateur]} parent={base} />;
  const ligne = (nom: string, valeur: string, s: SujetUtilisateur) => ({ nom, valeur, vers: permis(s) ? `${base}/${s}` : undefined });
  return <div className="etroit pile">
    <Retour vers="/parametres/utilisateurs">Retour aux utilisateurs</Retour>
    <div className="pile serre"><h1>{u.nom}</h1><p>{moi ? "C'est vous. Une autre personne responsable peut changer votre rôle. Votre mot de passe se change dans Paramètres." : ROLES[u.role][0]}</p></div>
    <div className="carte"><Recap lignes={[ligne('Nom', u.nom, 'nom'), ligne('Identifiant', u.identifiant, 'identifiant'), ligne('Rôle', ROLES[u.role][0], 'role'), ligne('Mot de passe', 'Caché', 'mot-de-passe')]} /></div>
    <Terminer vers="/parametres/utilisateurs" />
    {!moi && <button className="lien rouge" onClick={() => setSupprimer(true)}>Supprimer cet utilisateur</button>}
    {supprimer && <Dialogue danger titre={`Supprimer ${guillemets(u.nom)}\u00a0?`} texte="Cette personne ne pourra plus se connecter. Les lives prévus ne changent pas." oui="Oui, supprimer" non="Non, garder"
      occupe={action.occupe} erreur={action.erreur?.message} fermer={() => setSupprimer(false)} valider={() => void action.lancer(async () => {
        await api('DELETE', '/utilisateurs/' + id);
        await recharger();
        annoncer(`${guillemets(u.nom)} est supprimé des utilisateurs.`);
        void aller('/parametres/utilisateurs', { replace: true });
      })} />}
  </div>;
}

function FormUtilisateur({ id, sujets, parent }: { id?: string; sujets: SujetUtilisateur[]; parent: string }) {
  const { etat, recharger, annoncer } = useDonnees(), revenir = useRevenir();
  const u = etat.utilisateurs!.find((x) => x.id === id), un = id ? sujets[0]! : null;
  const { v, maj, changes, modifie } = useSaisie({ nom: u?.nom ?? '', identifiant: u?.identifiant ?? '', role: u?.role ?? 'equipe' as Role, mdp: '' });
  const { blocage, liberer } = useGarde(modifie), { occupe, erreur, lancer } = useAction();
  const voit = (s: SujetUtilisateur) => sujets.includes(s);
  return <div className="etroit pile">
    <Retour vers={parent}>{un ? 'Retour sans changer' : 'Retour aux utilisateurs'}</Retour>
    <div className="pile serre"><h1>{un ? TITRES[un] : 'Nouvel utilisateur'}</h1><p>{u ? `Pour ${u.nom}.` : 'Cette personne pourra se connecter à Régie Live.'}</p></div>
    <Formulaire erreur={erreur} occupe={occupe} bouton={un ? 'Enregistrer' : 'Ajouter cette personne'} champs={['nom', 'identifiant', 'mdp']} envoyer={() => void lancer(async () => {
      const nom = v.nom.trim();
      if (!id) await api('POST', '/utilisateurs', v);
      else if (un === 'mot-de-passe') await api('PATCH', '/utilisateurs/' + id, { mdp: v.mdp });
      else if (modifie) await api('PATCH', '/utilisateurs/' + id, changes);
      await recharger();
      annoncer(!id ? `C'est enregistré. Donnez à ${nom} son identifiant (${v.identifiant.trim().toLowerCase()}) et son mot de passe provisoire.`
        : un === 'mot-de-passe' ? `C'est enregistré. Donnez à ${nom} son nouveau mot de passe provisoire.` : "C'est enregistré.");
      liberer(); revenir(parent);
    })}>
      {voit('nom') && <Champ nom="nom" label="Nom de la personne" autoComplete="off" maxLength={60} valeur={v.nom} changer={(nom) => maj({ nom })} />}
      {voit('identifiant') && <Champ nom="identifiant" label="Identifiant" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={60} valeur={v.identifiant} changer={(identifiant) => maj({ identifiant })}
        aide="Le mot à écrire pour se connecter, sans espace. Exemple&nbsp;: paul" />}
      {voit('role') && <Options titre="Que peut faire cette personne&nbsp;?" choix={(Object.keys(ROLES) as Role[]).map((r) => ({ cle: r, nom: ROLES[r][0], aide: ROLES[r][1], on: v.role === r, choisir: () => maj({ role: r }) }))} />}
      {voit('mot-de-passe') && <ChampMdp nom="mdp" label="Mot de passe provisoire" autoComplete="new-password" valeur={v.mdp} changer={(mdp) => maj({ mdp })}
        aide="Au moins 8 caractères. La personne choisira le sien à sa prochaine connexion." />}
    </Formulaire>
    <DialogueQuitter blocage={blocage} oublier={() => {}} />
  </div>;
}
