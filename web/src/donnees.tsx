import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { Etat, EtatRegie } from '../../partage/modele.ts';
import { api, Erreur } from './api.ts';

interface Donnees {
  etat: Etat;
  recharger: () => Promise<void>;
  /** Met à jour seulement le live en cours et l'ordinateur de la chapelle. */
  suivre: () => Promise<void>;
  message: string;
  /** Message affiché en haut de la prochaine page. */
  annoncer: (texte: string) => void;
}
const Contexte = createContext<Donnees | null>(null);
export const useDonnees = () => use(Contexte)!;

export function FournirDonnees({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const attente = useRef('');
  const demande = useRef(0);
  const { key } = useLocation();
  const courant = useRef<Etat | null>(null);
  courant.current = etat;

  const recharger = useCallback(async () => {
    const n = ++demande.current;
    try {
      const e = await api<Etat>('GET', '/etat');
      if (n === demande.current) { setEtat(e); setErreur(''); } // une réponse en retard n'écrase pas la plus récente
    } catch (e) {
      if (n === demande.current) setErreur((e as Erreur).message);
    }
  }, []);

  const suivre = useCallback(async () => {
    const n = demande.current;
    try {
      const r = await api<EtatRegie>('GET', '/regie'), e = courant.current;
      if (!e || n !== demande.current) return;
      setErreur('');
      // Un live qui commence ou se termine change aussi la liste des lives prévus.
      if (r.direct?.live.id !== e.direct?.live.id || r.echec !== e.echec) return await recharger();
      const { ordinateur, direct, echec, youtube, plan } = e;
      if (JSON.stringify(r) !== JSON.stringify({ ordinateur, direct, echec, youtube, plan })) setEtat({ ...e, ...r });
    } catch (e) { setErreur((e as Erreur).message); }
  }, [recharger]);
  const rythme = etat?.direct ? 2000 : 5000;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, fini = false;
    const tour = async () => { if (document.visibilityState === 'visible') await suivre(); if (!fini) t = setTimeout(tour, rythme); };
    t = setTimeout(tour, rythme);
    return () => { fini = true; clearTimeout(t); };
  }, [rythme, suivre]);

  useEffect(() => {
    void recharger();
    const visible = () => { if (document.visibilityState === 'visible') void recharger(); };
    const t = setInterval(visible, 30_000);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', visible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible); };
  }, [recharger]);

  // Un message reste jusqu'à la page suivante.
  useEffect(() => { setMessage(attente.current); attente.current = ''; }, [key]);
  const annoncer = useCallback((texte: string) => { attente.current = texte; }, []);

  const valeur = useMemo(() => etat && { etat, recharger, suivre, message, annoncer }, [etat, recharger, suivre, message, annoncer]);
  if (!valeur) return (
    <main className="connexion pile" aria-live="polite">
      <h1>Régie Live</h1>
      {erreur ? <><p className="erreur">{erreur}</p><button className="principal" onClick={() => void recharger()}>Réessayer</button></> : <p>Chargement…</p>}
    </main>
  );
  return <Contexte value={valeur}>
    {erreur && <p role="status" className="alerte" style={{ borderRadius: 0 }}>{erreur}</p>}
    {children}
  </Contexte>;
}
