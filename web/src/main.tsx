import '@fontsource/atkinson-hyperlegible/latin-400.css';
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import './style.css';
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, Navigate, Outlet, RouterProvider, ScrollRestoration, useLocation, useRouteError, useSearchParams } from 'react-router';
import type { Session } from '../../partage/modele.ts';
import { Accueil } from './accueil.tsx';
import { api, surDeconnexion, type Erreur } from './api.ts';
import { Connexion } from './connexion.tsx';
import { FournirDonnees, useDonnees } from './donnees.tsx';
import { Lives, ModifierLive, NouveauLive } from './lives.tsx';
import { Diffusion, ModifierType, MotDePasse, Parametres, ReglerPlateforme, Types } from './parametres.tsx';
import { Ordinateur } from './ordinateur.tsx';
import { dansMinutes, guillemets, manquesA } from './outils.ts';
import { useAction } from './saisie.ts';
import { Dialogue, Trace } from './ui.tsx';
import { ModifierUtilisateur, Utilisateurs } from './utilisateurs.tsx';

const MENU = [
  ['/', 'accueil', 'Accueil', 'M3 11l9-8 9 8v10h-6v-6H9v6H3z'],
  ['/lives', 'lives', 'Lives prévus', 'M4 6h16v15H4zM4 10.5h16M8 3v5M16 3v5'],
  ['/parametres', 'parametres', 'Paramètres', 'M4 7h8M20 7h-1M4 17h1M12 17h8M15.500 4v6M8.500 14v6'],
] as const;

/** Prévient sur toutes les pages, et dans l'onglet du navigateur, qu'un live automatique risque de ne pas partir. */
function useAlerte() {
  const { plan, lives, direct } = useDonnees().etat, manque = manquesA(lives)[0];
  const texte = plan?.soucis.length ? (plan.dans > 0 ? `${guillemets(plan.titre)} démarre ${dansMinutes(plan.dans)}. Un problème est à corriger.` : `${guillemets(plan.titre)} n'a pas encore pu démarrer.`)
    : manque ? `${guillemets(manque.titre)} n'a pas démarré.` : '';
  const titre = direct ? 'En direct' : texte ? 'À corriger' : '';
  useEffect(() => { document.title = (titre ? titre + ' – ' : '') + 'Régie Live'; }, [titre]);
  return texte;
}

function Cadre({ sortir }: { sortir: () => Promise<void> }) {
  const { message, etat } = useDonnees(), { pathname } = useLocation(), [q] = useSearchParams();
  const [demande, setDemande] = useState(false), { lancer, occupe, erreur } = useAction();
  const alerte = useAlerte(), creation = pathname.startsWith('/nouveau');
  const section = pathname.startsWith('/parametres') ? 'parametres' : q.get('de') ?? (pathname.startsWith('/lives') ? 'lives' : 'accueil');
  return <>
    <header className="entete"><div>
      <strong>Régie Live</strong>
      <nav className="menu" aria-label="Menu principal">
        {MENU.map(([url, cle, nom, icone]) => <Link key={cle} to={url} aria-current={section === cle ? 'page' : undefined}><Trace d={icone} epais={2} />{nom}</Link>)}
      </nav>
      <button className="lien" onClick={() => setDemande(true)}>Se déconnecter</button>
    </div></header>
    {etat.direct && pathname !== '/' && <Link to="/" className="rappel">Live en cours : {etat.direct.live.titre}. Revenir au live</Link>}
    {alerte && pathname !== '/' && <Link to="/" className="rappel attention">{alerte} Voir</Link>}
    <main className="zone">
      {message && <div role="status" className="succes">{message}</div>}
      <Outlet />
    </main>
    {!creation && <Link className="plus" to={'/nouveau?de=' + section}><Trace d="M12 4v16M4 12h16" taille={28} epais={3} />Nouveau live</Link>}
    {demande && <Dialogue titre="Se déconnecter&nbsp;?" texte={etat.direct ? "Le live continuera sans vous. Pour l'arrêter, il faudra vous reconnecter." : 'Il faudra votre mot de passe pour revenir. Les lives prévus sont gardés.'} oui="Oui, me déconnecter" non="Non, rester connecté"
      occupe={occupe} erreur={erreur?.message} fermer={() => setDemande(false)} valider={() => void lancer(sortir)} />}
    <ScrollRestoration />
  </>;
}

function Racine() {
  const [session, setSession] = useState<Session | null>(null), [erreur, setErreur] = useState('');
  const verifier = useCallback(async () => {
    try { setSession(await api<Session>('GET', '/session')); setErreur(''); } catch (e) { setErreur((e as Erreur).message); }
  }, []);
  useEffect(() => { surDeconnexion.action = () => setSession({ etat: 'deconnecte' }); void verifier(); }, [verifier]);
  if (!session) return <main className="connexion pile"><h1>Régie Live</h1>{erreur ? <><p role="alert" className="erreur">{erreur}</p><button className="principal" onClick={() => void verifier()}>Réessayer</button></> : <p>Chargement…</p>}</main>;
  if (session.etat !== 'connecte') return <Connexion key={session.etat} session={session} suite={verifier} />;
  return <FournirDonnees key={session.moi.id}><Cadre sortir={async () => { await api('POST', '/deconnexion', {}); sessionStorage.clear(); setSession({ etat: 'deconnecte' }); }} /></FournirDonnees>;
}

const Reserve = () => useDonnees().etat.moi.role === 'responsable' ? <Outlet /> : <Navigate to="/parametres" replace />;
function Probleme() {
  console.error(useRouteError());
  return <main className="connexion pile"><h1>Un problème est survenu</h1><p>Rechargez la page. Ce que vous avez enregistré n'est pas perdu.</p><a className="principal" href="/">Revenir à l'accueil</a></main>;
}

const routeur = createBrowserRouter([{
  path: '/', element: <Racine />, errorElement: <Probleme />, children: [
    { index: true, element: <Accueil /> },
    { path: 'nouveau/:etape?/:sujet?', element: <NouveauLive /> },
    { path: 'lives', element: <Lives /> },
    { path: 'lives/:id/:sujet?', element: <ModifierLive /> },
    { path: 'parametres', element: <Parametres /> },
    { path: 'parametres/types', element: <Types /> },
    { path: 'parametres/types/:id/:sujet?', element: <ModifierType /> },
    { path: 'parametres/mot-de-passe', element: <MotDePasse /> },
    { element: <Reserve />, children: [
      { path: 'parametres/utilisateurs', element: <Utilisateurs /> },
      { path: 'parametres/utilisateurs/:id/:sujet?', element: <ModifierUtilisateur /> },
      { path: 'parametres/diffusion', element: <Diffusion /> },
      { path: 'parametres/diffusion/:id/:sujet?', element: <ReglerPlateforme /> },
      { path: 'parametres/ordinateur/:sujet?', element: <Ordinateur /> },
    ] },
    { path: '*', element: <Navigate to="/" replace /> },
  ],
}]);
createRoot(document.getElementById('racine')!).render(<StrictMode><RouterProvider router={routeur} /></StrictMode>);
