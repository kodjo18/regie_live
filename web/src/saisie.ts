import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, useLocation, useNavigate } from 'react-router';
import { Erreur } from './api.ts';

const lire = <T,>(boite: Storage, cle: string): T | null => {
  try { return JSON.parse(boite.getItem(cle) ?? 'null') as T | null; } catch { return null; }
};
const ecrire = (boite: Storage, cle: string, v: unknown) => {
  try { if (v === null) boite.removeItem(cle); else boite.setItem(cle, JSON.stringify(v)); } catch { /* mémoire pleine ou interdite : la saisie reste à l'écran */ }
};

/**
 * Garde seulement ce qui a été changé par rapport aux valeurs enregistrées.
 * Avec une clé, la saisie survit à un rechargement de la page. Jamais de clé pour un mot de passe.
 */
export function useSaisie<T extends object>(initial: T, cle?: string) {
  const [changes, setChanges] = useState<Partial<T>>(() => (cle && lire<Partial<T>>(sessionStorage, cle)) || {});
  const utiles = Object.fromEntries(Object.entries(changes).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(initial[k as keyof T]))) as Partial<T>;
  const modifie = Object.keys(utiles).length > 0;
  useEffect(() => { if (cle) ecrire(sessionStorage, cle, modifie ? changes : null); }, [cle, changes, modifie]);
  const maj = useCallback((c: Partial<T>) => setChanges((a) => ({ ...a, ...c })), []);
  const oublier = useCallback(() => { if (cle) ecrire(sessionStorage, cle, null); }, [cle]);
  return { v: { ...initial, ...changes } as T, maj, changes: utiles, modifie, oublier };
}

/** Demande confirmation avant de quitter une page dont la saisie serait perdue. */
export function useGarde(modifie: boolean) {
  const libre = useRef(false);
  const blocage = useBlocker(({ currentLocation, nextLocation }) => modifie && !libre.current && currentLocation.pathname !== nextLocation.pathname);
  return { blocage, liberer: () => { libre.current = true; } };
}

/** Revient à la page d'où l'on vient, sans allonger l'historique du téléphone. */
export function useRevenir() {
  const aller = useNavigate(), { state } = useLocation();
  return (parent: string) => { if ((state as { interne?: boolean } | null)?.interne) void aller(-1); else void aller(parent, { replace: true }); };
}

/** Lance une action, bloque le double appui et garde l'erreur à afficher. */
export function useAction() {
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<Erreur | null>(null);
  const verrou = useRef(false);
  const lancer = async (action: () => Promise<unknown>) => {
    if (verrou.current) return;
    verrou.current = true; setOccupe(true); setErreur(null);
    try { await action(); }
    catch (e) {
      setErreur(e instanceof Erreur ? e : new Erreur("Un problème est survenu. Réessayez."));
      if (!(e instanceof Erreur)) console.error(e);
    } finally { verrou.current = false; setOccupe(false); }
  };
  return { occupe, erreur, setErreur, lancer };
}

// Live en préparation : gardé sur l'appareil, par personne.
export interface Brouillon<T> { etape: number; v: T }
const cleBrouillon = (id: string) => 'regie-brouillon-' + id;
export const lireBrouillon = <T,>(id: string) => lire<Brouillon<T>>(localStorage, cleBrouillon(id));
export const ecrireBrouillon = (id: string, b: Brouillon<unknown> | null) => ecrire(localStorage, cleBrouillon(id), b);
