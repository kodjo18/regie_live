import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { NOMS, REGLAGES, type Plateforme, type TypeLive } from '../../partage/modele.ts';
import { api } from './api.ts';
import { useDonnees } from './donnees.tsx';
import { Terminer } from './lives.tsx';
import { guillemets, heureFr, JOURS, reglagesDe, VISIBILITES } from './outils.ts';
import { useAction, useGarde, useRevenir, useSaisie } from './saisie.ts';
import { AlertePublic, BlocSujet, estSujet, lignesReglages, pourLesProchains, SUJETS, type Maj, type Sujet } from './sujets.tsx';
import { AccesGoogle, ReglerYouTube } from './youtube.tsx';
import { ChampMdp, Dialogue, DialogueQuitter, Err, Formulaire, Liste, Options, Recap, Retour, Trace, Vers } from './ui.tsx';

export function Parametres() {
  const { etat } = useDonnees(), chef = etat.moi.role === 'responsable', n = etat.utilisateurs?.length ?? 0;
  const relies = etat.plateformes.filter((p) => p.actif).map((p) => NOMS[p.id]);
  const rubriques: [string, string, string, string][] = [
    ['types', 'Types de live', etat.types.map((t) => t.nom).join(', '), 'M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5'],
    ...(chef ? [
      ['diffusion', 'Où diffuser', relies.length ? relies.join(', ') : 'Aucun compte relié', 'M12 12h.01M8.5 15.5a5 5 0 0 1 0-7M15.500 8.500a5 5 0 0 1 0 7M5.500 18.500a9.200 9.200 0 0 1 0-13M18.500 5.500a9.200 9.200 0 0 1 0 13'],
      ['ordinateur', 'Ordinateur et vMix', !etat.ordinateur.lie ? 'Pas encore relié' : etat.ordinateur.vmix?.etat === 'ok' ? 'Connecté' : etat.ordinateur.relie ? 'vMix ne répond pas' : 'Ne répond pas', 'M3 5h18v12H3zM8 21h8M12 17v4'],
      ['utilisateurs', 'Utilisateurs', `${n} ${n > 1 ? 'personnes peuvent' : 'personne peut'} se connecter`, 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2.300.8 3.500 2.800 3.500 5.500'],
    ] as [string, string, string, string][] : []),
    ['mot-de-passe', 'Mon mot de passe', 'Changer le mot de passe de votre compte', 'M5 11h14v10H5zM8 11V7.500a4 4 0 0 1 8 0V11M12 15v2'],
  ];
  return <div className="moyen pile">
    <h1>Paramètres</h1>
    {rubriques.map(([url, nom, aide, icone]) => <Vers key={url} to={url} className="rubrique">
      <Trace d={icone} taille={34} epais={2} /><span><strong>{nom}</strong><span className="gris">{aide}</span></span><Trace d="M9 5l7 7-7 7" />
    </Vers>)}
  </div>;
}

export function Types() {
  const { etat } = useDonnees();
  return <div className="moyen pile">
    <Retour vers="/parametres">Retour aux paramètres</Retour>
    <h1>Types de live</h1>
    <p>Réglez chaque type une seule fois. Un nouveau live reprendra ces réglages tout seul.</p>
    {etat.types.map((t) => <article key={t.id} className="carte fiche">
      <div className="infos">
        <div className="titre-badge"><h2>{t.nom}</h2>{t.defaut && <span className="badge">Par défaut</span>}</div>
        <span><strong>Vidéo&nbsp;:</strong> {t.intro ? t.video : 'aucune'}</span>
        <span className="gris">{t.jour === null ? 'Pas de jour fixe' : `${JOURS[t.jour]} à ${heureFr(t.heure)}`}, {VISIBILITES[t.visibilite][0].toLowerCase()}</span>
      </div>
      <div className="actions"><Vers to={'/parametres/types/' + t.id} className="contour" aria-label={'Modifier le type ' + t.nom}>Modifier</Vers></div>
    </article>)}
    <Vers to="/parametres/types/nouveau" className="contour" style={{ minHeight: 60, fontSize: 20 }}>Ajouter un type de live</Vers>
  </div>;
}

type SaisieType = Omit<TypeLive, 'id' | 'defaut'>;
const SUJETS_TYPE: readonly Sujet[] = ['nom', 'affiche', 'jour', 'video', 'ou', 'detail'];
const NOUVEAU: SaisieType = { ...REGLAGES, afficheNom: null, nom: '', jour: null, heure: '09:30' };
const enSaisie = (t: TypeLive): SaisieType => ({ ...reglagesDe(t), afficheNom: t.afficheNom, nom: t.nom, jour: t.jour, heure: t.heure });

export function ModifierType() {
  const { id = '', sujet } = useParams(), { etat, recharger, annoncer } = useDonnees(), aller = useNavigate();
  const [supprimer, setSupprimer] = useState(false), action = useAction();
  const t = etat.types.find((x) => x.id === id), base = '/parametres/types/' + id;
  if (id === 'nouveau') return <SujetType sujet="nom" initial={NOUVEAU} cle="regie-type-nouveau" parent="/parametres/types" nouveau
    enregistrer={async (_, { afficheNom: __, ...v }) => {
      const r = await api<{ id: string }>('POST', '/types', v);
      await recharger();
      annoncer(`C'est enregistré. Réglez maintenant la vidéo et le reste pour ${guillemets(v.nom.trim())}.`);
      return '/parametres/types/' + r.id;
    }} />;
  if (!t) return supprimer ? null : <Navigate to="/parametres/types" replace />;
  if (estSujet(sujet, SUJETS_TYPE)) return <SujetType key={sujet} sujet={sujet} initial={enSaisie(t)} cle={`regie-type-${id}-${sujet}`} parent={base} enregistrer={async ({ afficheNom: _, ...c }) => {
    await api('PATCH', '/types/' + id, c);
    await recharger();
    annoncer(`C'est enregistré. Les prochains lives ${guillemets(c.nom?.trim() ?? t.nom)} utiliseront ces réglages.`);
  }} />;
  const v = enSaisie(t), r = lignesReglages(v, base);
  return <div className="etroit pile">
    <Retour vers="/parametres/types">Retour aux types de live</Retour>
    <div className="pile serre"><h1>Type {guillemets(t.nom)}</h1><p>Ces réglages seront repris à chaque nouveau live. Les lives déjà prévus ne changent pas.</p></div>
    <AlertePublic v={v} />
    <div className="carte"><Recap lignes={[
      { nom: 'Nom', valeur: t.nom, vers: base + '/nom' }, r.video,
      { nom: 'Jour et heure habituels', valeur: `${t.jour === null ? 'Pas de jour fixe' : JOURS[t.jour]}, ${heureFr(t.heure)}`, vers: base + '/jour' },
      r.ou, { nom: 'Titre proposé', valeur: t.titre || 'Aucun', vers: base + '/nom' }, r.affiche, r.visible, r.description,
    ]} /></div>
    <Terminer vers="/parametres/types" />
    {!t.defaut && <button className="lien rouge" onClick={() => setSupprimer(true)}>Supprimer ce type de live</button>}
    {supprimer && <Dialogue danger titre="Supprimer ce type de live&nbsp;?" texte={`${guillemets(t.nom)} ne sera plus proposé. Les lives déjà prévus ne changent pas.`} oui="Oui, supprimer" non="Non, le garder"
      occupe={action.occupe} erreur={action.erreur?.message} fermer={() => setSupprimer(false)} valider={() => void action.lancer(async () => {
        await api('DELETE', '/types/' + id);
        await recharger();
        annoncer(`Le type ${guillemets(t.nom)} est supprimé.`);
        void aller('/parametres/types', { replace: true });
      })} />}
  </div>;
}
function SujetType({ sujet, initial, cle, parent, nouveau, enregistrer }: {
  sujet: Sujet; initial: SaisieType; cle: string; parent: string; nouveau?: boolean; enregistrer: (c: Partial<SaisieType>, v: SaisieType) => Promise<string | void>;
}) {
  const { etat } = useDonnees(), revenir = useRevenir(), aller = useNavigate();
  const { v, maj, changes, modifie, oublier } = useSaisie(initial, cle), { blocage, liberer } = useGarde(modifie), { occupe, erreur, lancer } = useAction();
  return <div className="etroit pile">
    <Retour vers={parent}>{nouveau ? 'Retour aux types de live' : 'Retour sans changer'}</Retour>
    <div className="pile serre"><h1>{nouveau ? 'Nouveau type de live' : SUJETS[sujet].titre}</h1><p>{nouveau ? 'Donnez-lui un nom. Vous réglerez la vidéo juste après.' : pourLesProchains(initial.nom)}</p></div>
    <Formulaire erreur={erreur} occupe={occupe} bouton="Enregistrer" champs={[...SUJETS[sujet].champs]} envoyer={() => void lancer(async () => {
      const suite = modifie || nouveau ? await enregistrer(changes, v) : undefined;
      oublier(); liberer();
      if (suite) void aller(suite, { replace: true }); else revenir(parent);
    })}>
      <BlocSujet pourType sujet={sujet} v={v} maj={maj as Maj} etat={etat} />
    </Formulaire>
    <DialogueQuitter blocage={blocage} oublier={oublier} />
  </div>;
}

const BESOINS = {
  fb: ['Être administrateur de la Page', 'Un compte Facebook ouvert depuis au moins 60\u00a0jours', 'Au moins 100\u00a0abonnés sur la Page'],
  tt: ['Avoir 18\u00a0ans ou plus', "Avoir assez d'abonnés\u00a0: souvent 1\u00a0000, selon le pays", 'Que TikTok ait autorisé votre compte à utiliser un logiciel de streaming'],
};
export function Diffusion() {
  const { etat } = useDonnees(), y = etat.youtube;
  return <div className="moyen pile">
    <Retour vers="/parametres">Retour aux paramètres</Retour>
    <h1>Où diffuser</h1>
    <p>Les comptes de l'église. Vous choisissez où passe chaque live dans ses réglages, ou dans son type.</p>
    {etat.plateformes.map((p) => <article key={p.id} className="carte fiche">
      <div className="infos">
        <div className="titre-badge"><h2>{NOMS[p.id]}</h2>{p.id === 'yt' && y.relie ? <span className={'badge' + (y.perdu ? ' attention' : '')}>{y.perdu ? 'À reconnecter' : 'Connecté'}</span> : <span className="badge neutre">Pas encore connecté</span>}</div>
        {p.id === 'yt' && y.relie && <strong>{y.chaine}</strong>}
        <span>{p.id === 'tt' ? 'Une personne devra lancer le live dans TikTok' : p.id === 'yt' && y.relie ? 'Départ et arrêt automatiques' : 'Tout sera automatique'}</span>
      </div>
      <div className="actions"><Vers to={'/parametres/diffusion/' + p.id} className="contour" aria-label={'Régler ' + NOMS[p.id]}>Régler</Vers></div>
    </article>)}
  </div>;
}
export function ReglerPlateforme() {
  const { id, sujet } = useParams(), { etat } = useDonnees(), p = etat.plateformes.find((x) => x.id === id), base = '/parametres/diffusion/' + id;
  if (!p) return <Navigate to="/parametres/diffusion" replace />;
  if (sujet === 'sortie' || (sujet === 'enfants' && p.id === 'yt')) return <SujetPlateforme key={sujet} id={p.id} sujet={sujet} parent={base} />;
  if (p.id === 'yt') return sujet === 'acces' ? <AccesGoogle /> : <ReglerYouTube />;
  return <div className="etroit pile">
    <Retour vers="/parametres/diffusion">Retour à {guillemets('Où diffuser')}</Retour>
    <div className="pile serre"><h1>{NOMS[p.id]}</h1><p>Pas encore connecté.</p></div>
    <div className="carte pile">
      <Recap lignes={[{ nom: 'Sortie de vMix', valeur: 'Sortie ' + p.sortie, vers: base + '/sortie' }]} />
      <strong>Pour pouvoir le connecter, il faudra&nbsp;:</strong>
      <ul className="liste">{BESOINS[p.id].map((b) => <li key={b}>{b}</li>)}</ul>
      <p className="note">La connexion à {NOMS[p.id]} arrivera dans une prochaine version de Régie Live.{p.id !== 'tt' && ` En attendant, Régie Live utilise la sortie ${p.sortie} telle qu'elle est réglée dans vMix.`}</p>
    </div>
    <Terminer vers="/parametres/diffusion" />
  </div>;
}
function SujetPlateforme({ id, sujet, parent }: { id: Plateforme; sujet: 'sortie' | 'enfants'; parent: string }) {
  const { etat, recharger, annoncer } = useDonnees(), revenir = useRevenir(), p = etat.plateformes.find((x) => x.id === id)!;
  const { v, maj, changes, modifie, oublier } = useSaisie({ sortie: p.sortie, enfants: p.enfants }, `regie-pf-${id}-${sujet}`), { blocage, liberer } = useGarde(modifie), { occupe, erreur, lancer } = useAction();
  return <div className="etroit pile">
    <Retour vers={parent}>Retour sans changer</Retour>
    <div className="pile serre"><h1>{sujet === 'sortie' ? 'Sortie de vMix' : 'Vidéos pour enfants'}</h1><p>Pour {NOMS[id]}.</p></div>
    <Formulaire erreur={erreur} occupe={occupe} bouton="Enregistrer" champs={['sortie']} envoyer={() => void lancer(async () => {
      if (modifie) { await api('PATCH', '/plateformes/' + id, changes); await recharger(); annoncer("C'est enregistré."); }
      oublier(); liberer(); revenir(parent);
    })}>
      {sujet === 'sortie' ? <><Liste label="Numéro de sortie dans vMix" valeur={String(v.sortie)} changer={(x) => maj({ sortie: Number(x) })} options={[1, 2, 3, 4, 5].map((n) => [String(n), 'Sortie ' + n] as const)}
        aide={`Ce sont les boutons 1 à 5 en haut de la fenêtre ${guillemets('Streaming')} de vMix. Chaque endroit doit avoir le sien.`} /><Err champ="sortie" /></>
        : <><Options titre="Vos lives sont-ils faits pour les enfants&nbsp;?" choix={[
          { cle: 'non', nom: 'Non', aide: 'Le bon choix pour un culte', on: !v.enfants, choisir: () => maj({ enfants: false }) },
          { cle: 'oui', nom: 'Oui', aide: 'YouTube coupe alors les commentaires', on: v.enfants, choisir: () => maj({ enfants: true }) },
        ]} /><span className="petit">YouTube oblige à répondre à cette question. Les lives déjà créés sur YouTube ne changent pas.</span></>}
    </Formulaire>
    <DialogueQuitter blocage={blocage} oublier={oublier} />
  </div>;
}

export function MotDePasse() {
  const { annoncer } = useDonnees(), revenir = useRevenir();
  const { v, maj, modifie } = useSaisie({ actuel: '', mdp: '' }), { blocage, liberer } = useGarde(modifie), { occupe, erreur, lancer } = useAction();
  return <div className="etroit pile">
    <Retour vers="/parametres">Retour aux paramètres</Retour>
    <h1>Changer mon mot de passe</h1>
    <Formulaire erreur={erreur} occupe={occupe} bouton="Enregistrer" champs={['actuel', 'mdp']} envoyer={() => void lancer(async () => {
      await api('POST', '/mot-de-passe', v);
      annoncer('Votre mot de passe est changé. Vos autres appareils devront se reconnecter.');
      liberer(); revenir('/parametres');
    })}>
      <ChampMdp nom="actuel" label="Mot de passe actuel" autoComplete="current-password" valeur={v.actuel} changer={(actuel) => maj({ actuel })} />
      <ChampMdp nom="mdp" label="Nouveau mot de passe" autoComplete="new-password" aide="Au moins 8 caractères." valeur={v.mdp} changer={(mdp) => maj({ mdp })} />
    </Formulaire>
    <DialogueQuitter blocage={blocage} oublier={() => {}} />
  </div>;
}
