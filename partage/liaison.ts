// Ce que se disent le serveur et le programme de l'ordinateur de la chapelle.
import type { Cles, Live, Plateforme, Reglages } from './modele.ts';

export interface Source {
  /** Identifiant unique donné par vMix : il ne change pas si la source est renommée. */
  cle: string;
  numero: number;
  nom: string;
  video: boolean;
  audio: boolean;
}
export interface Vmix {
  etat: 'ok' | 'absent' | 'acces';
  version: string;
  port: number;
  /** vMix diffuse en ce moment. */
  diffuse?: boolean;
  sources: Source[];
}
export interface SortieDirect { id: Plateforme; sortie: number; etat: 'attente' | 'direct' | 'arret';
  /** La vidéo attend que le public voie le live à cet endroit. */
  attendrePublic?: boolean; public?: boolean }
export interface Direct {
  live: Live;
  phase: 'depart' | 'intro' | 'direct';
  sorties: SortieDirect[];
  /** Secondes depuis que vMix diffuse ; null si rien n'est encore parti. */
  depuis: number | null;
  /** Secondes de vidéo restantes, et durée totale. */
  reste: number;
  duree: number;
  son: 'coupe' | 'active' | 'inconnu';
}
/** Fin du dernier live : permet au serveur de comprendre ce qui s'est passé pendant une coupure. */
export interface Fin { id: string; diffuse: boolean; echec: string | null }
export interface EtatAgent { vmix: Vmix; direct: Direct | null; dernier: Fin | null }

/** Adresse et clé d'envoi, données juste avant le départ et jamais gardées sur l'ordinateur de la chapelle. */
export interface Depart { id: Plateforme; sortie: number; adresse?: string; cle?: string }

export type Ordre =
  | { action: 'demarrer'; live: Live; sorties: Depart[] }
  | { action: 'public'; id: string; ou: Plateforme }
  | { action: 'passer' | 'arreter'; id: string }
  | { action: 'relancer'; id: string; ou: Plateforme }
  | { action: 'port'; port: number };
export type VersServeur = { type: 'etat'; etat: EtatAgent } | { type: 'reponse'; n: number; erreur: string | null };
export type VersAgent = { type: 'recu' } | { type: 'ordre'; n: number; ordre: Ordre };

/** Codes de fermeture de la liaison. */
export const REFUSE = 4001;
export const REMPLACE = 4002;

/** Retrouve une source par son identifiant, sinon par son nom exact s'il n'y en a qu'une. */
export function trouverSource(sources: Source[], nom: string, cle?: string): Source | null {
  const parCle = cle ? sources.find((s) => s.cle === cle) : undefined;
  if (parCle) return parCle;
  const memes = sources.filter((s) => s.nom.trim().toLowerCase() === nom.trim().toLowerCase());
  return memes.length === 1 ? memes[0]! : null;
}
/** Ce qui manque dans vMix pour lancer ce live. */
export function manques(l: Reglages, sources: Source[]): { champ: keyof Cles; texte: string }[] {
  const chercher = (champ: keyof Cles, quoi: string) => {
    if (trouverSource(sources, l[champ], l.cles[champ])) return [];
    const memes = sources.filter((s) => s.nom.trim().toLowerCase() === l[champ].trim().toLowerCase()).length;
    return [{ champ, texte: memes > 1 ? `${quoi} «\u00a0${l[champ]}\u00a0» existe plusieurs fois dans vMix.` : `${quoi} «\u00a0${l[champ]}\u00a0» n'est pas dans vMix.` }];
  };
  return [
    ...(l.intro ? chercher('video', 'La vidéo') : []),
    ...(l.intro && l.son ? chercher('son', 'Le son') : []),
    ...chercher('image', "L'image"),
  ];
}
