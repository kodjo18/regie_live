import { NOMS, REGLAGES, type Etat, type Live, type Plateforme, type Reglages, type TypeLive } from '../../partage/modele.ts';

export const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
export const maj1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const guillemets = (s: string) => `«\u00a0${s}\u00a0»`;
export const heureFr = (h: string) => h.replace(':', '\u00a0h\u00a0');
const midi = (d: string) => new Date(d + 'T12:00:00Z');

export function quand(l: { date: string; heure: string }, aujourdhui: string): string {
  if (!l.date || !l.heure) return '';
  const j = midi(l.date).toLocaleDateString('fr-FR', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', ...(l.date.slice(0, 4) === aujourdhui.slice(0, 4) ? {} : { year: 'numeric' as const }),
  });
  return `${j} à ${heureFr(l.heure)}`;
}
export const noms = (ids: Plateforme[]) => new Intl.ListFormat('fr').format(ids.map((x) => NOMS[x]));
export const minSec = (n: number) => `${Math.floor(n / 60)}\u00a0min\u00a0${String(n % 60).padStart(2, '0')}\u00a0s`;
export const hms = (n: number) => [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map((x) => String(x).padStart(2, '0')).join(':');
export const resumeVideo = (l: Reglages) => l.intro ? `La vidéo ${guillemets(l.video)} passera en premier.` : "L'image de la chapelle s'affichera directement.";
/** Temps restant avant l'heure prévue, en mots. */
export const dansMinutes = (s: number) => s < 60 ? "dans moins d'une minute" : `dans ${Math.floor(s / 60)}\u00a0minute${s < 120 ? '' : 's'}`;
export const VISIBILITES = {
  public: ['Public', 'Tout le monde peut le trouver sur YouTube'],
  non_repertorie: ['Non répertorié', 'Seulement les personnes qui ont le lien'],
  prive: ['Privé', 'Seulement vous, idéal pour un essai'],
} as const;

/** Un live en préparation, avant son enregistrement. */
export type SaisieLive = Reglages & { maintenant?: boolean; typeId: string; typeNom: string; date: string; heure: string; afficheNom: string | null; mode?: Live['mode'] };

export function prochaineDate(t: TypeLive, etat: Etat): string {
  if (t.jour === null) return '';
  const { date, heure } = etat.maintenant, d = midi(date);
  for (let n = 0; n < 60; n++, d.setUTCDate(d.getUTCDate() + 1)) {
    const jour = d.toISOString().slice(0, 10);
    if (d.getUTCDay() !== t.jour || (jour === date && t.heure <= heure)) continue;
    if (!etat.lives.some((l) => l.date === jour && l.heure === t.heure)) return jour;
  }
  return '';
}
export function reglagesDe(t: Reglages): Reglages {
  return Object.fromEntries(Object.keys(REGLAGES).map((k) => [k, t[k as keyof Reglages]])) as unknown as Reglages;
}
export function liveDepuisType(t: TypeLive, etat: Etat): SaisieLive {
  return { ...reglagesDe(t), afficheNom: t.afficheNom, typeId: t.id, typeNom: t.nom, date: prochaineDate(t, etat), heure: t.heure };
}
/** Lives automatiques qui n'ont pas pu démarrer. */
export const manquesA = (lives: Live[]) => lives.filter((l) => l.passe && l.mode === 'auto');
export const prochains = (lives: Live[]) => lives.filter((l) => !l.passe);
