// Types et valeurs partagés entre le serveur et les pages.
import type { Direct, Vmix } from './liaison.ts';

export type Role = 'responsable' | 'equipe';
export type Plateforme = 'yt' | 'fb' | 'tt';
export const PLATEFORMES: Plateforme[] = ['yt', 'fb', 'tt'];
export const NOMS: Record<Plateforme, string> = { yt: 'YouTube', fb: 'Facebook', tt: 'TikTok' };

/** Identifiants vMix des sources choisies dans une liste. */
export interface Cles { video?: string; son?: string; image?: string }

export interface Reglages {
  titre: string;
  description: string;
  visibilite: 'public' | 'non_repertorie' | 'prive';
  afficheId: string | null;
  cadre: 'entiere' | 'remplie';
  ou: Plateforme[];
  intro: boolean;
  video: string;
  son: string;
  image: string;
  transition: 'fondu' | 'direct';
  depart: 'debut' | 'fin';
  cles: Cles;
}
export const REGLAGES: Reglages = {
  titre: '', description: '', visibilite: 'public', afficheId: null, cadre: 'entiere', ou: ['yt'],
  intro: true, video: "Vidéo d'introduction", son: 'Console audio', image: 'Caméra principale',
  transition: 'fondu', depart: 'debut', cles: {},
};

export interface TypeLive extends Reglages {
  id: string;
  nom: string;
  defaut: boolean;
  /** 0 = dimanche ; null = pas de jour fixe */
  jour: number | null;
  heure: string;
  afficheNom: string | null;
}
export interface Live extends Reglages {
  id: string;
  typeId: string | null;
  typeNom: string;
  /** Jour et heure de l'église, par exemple 2026-12-27 et 09:30 */
  date: string;
  heure: string;
  passe: boolean;
  /** auto : démarre tout seul. main : quelqu'un appuie sur le bouton. tente : déjà essayé ou abandonné, ne repart jamais tout seul. */
  mode: 'auto' | 'main' | 'tente';
  /** Ce qui a empêché le démarrage automatique. */
  souci: string | null;
  afficheNom: string | null;
}
export interface Utilisateur {
  id: string;
  nom: string;
  identifiant: string;
  role: Role;
}
export interface ReglagePlateforme {
  id: Plateforme;
  /** TikTok : activé à la main. YouTube et Facebook : compte relié (étapes suivantes). */
  actif: boolean;
  sortie: number;
  enfants: boolean;
}
export interface Ordinateur {
  /** Un ordinateur a été relié avec un code. */
  lie: boolean;
  /** Il répond en ce moment. */
  relie: boolean;
  nom: string;
  vmix: Vmix | null;
}
export interface YouTubeDirect {
  /** Ce que voit le public, d'après YouTube. */
  etat: 'attente' | 'demarrage' | 'direct' | 'fini' | 'inconnu';
  recoit: boolean;
  /** vMix dit envoyer, mais YouTube ne reçoit rien depuis un moment. */
  muet: boolean;
  sante: 'good' | 'ok' | 'bad' | null;
  lien: string;
}
export interface YouTubeVue {
  relie: boolean;
  perdu: boolean;
  chaine: string;
  avis: string | null;
  direct: YouTubeDirect | null;
  aFinir: { titre: string; lien: string }[];
  lives: Record<string, { lien: string | null; erreur: string | null; avis: string | null }>;
}
/** Prochain live automatique, à l'approche de l'heure ou en retard. */
export interface Plan {
  id: string;
  titre: string;
  heure: string;
  /** Secondes avant l'heure prévue ; négatif si elle est passée. */
  dans: number;
  /** Heure à laquelle Régie Live cessera d'essayer. */
  jusqua: string;
  soucis: string[];
}
/** Ce qui bouge pendant un live, demandé souvent par les pages. */
export interface EtatRegie {
  ordinateur: Ordinateur;
  direct: Direct | null;
  /** Pourquoi le dernier démarrage n'a pas marché. */
  echec: string | null;
  youtube: YouTubeVue;
  plan: Plan | null;
}
/** Tout ce dont les pages ont besoin, en un seul appel. */
export interface Etat extends EtatRegie {
  moi: Utilisateur;
  maintenant: { date: string; heure: string };
  types: TypeLive[];
  lives: Live[];
  plateformes: ReglagePlateforme[];
  /** Réservé aux responsables */
  utilisateurs: Utilisateur[] | null;
}
export type Session =
  | { etat: 'installation' }
  | { etat: 'deconnecte' }
  | { etat: 'motDePasse'; moi: Utilisateur }
  | { etat: 'connecte'; moi: Utilisateur };
export const MDP_MIN = 8;
export const AFFICHE_MAX = 20 * 1024 * 1024;
