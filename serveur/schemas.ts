import { z } from 'zod';
import { MDP_MIN } from '../partage/modele.ts';

const vraieDate = (d: string) => {
  const j = new Date(d + 'T12:00:00Z');
  return !Number.isNaN(j.getTime()) && j.toISOString().slice(0, 10) === d;
};
const nomSource = z.string().trim().max(200);
export const heure = z.string('Choisissez une heure.').regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choisissez une heure.');
export const date = z.string('Choisissez un jour.').regex(/^\d{4}-\d{2}-\d{2}$/, 'Choisissez un jour.').refine(vraieDate, 'Choisissez un jour.');
export const mdp = z.string('Écrivez un mot de passe.').min(MDP_MIN, `Le mot de passe doit avoir au moins ${MDP_MIN} caractères.`).max(200);

const reglages = {
  titre: z.string().trim().max(100, 'Le titre est trop long (100 caractères au plus).'),
  description: z.string().trim().max(5000, 'La description est trop longue.'),
  visibilite: z.enum(['public', 'non_repertorie', 'prive']),
  afficheId: z.uuid().nullable(),
  cadre: z.enum(['entiere', 'remplie']),
  ou: z.array(z.enum(['yt', 'fb', 'tt'])).min(1, 'Choisissez au moins un endroit.').transform((l) => [...new Set(l)]),
  intro: z.boolean(),
  video: nomSource,
  son: nomSource,
  image: nomSource,
  transition: z.enum(['fondu', 'direct']),
  depart: z.enum(['debut', 'fin']),
  cles: z.strictObject({ video: z.string().max(100).optional(), son: z.string().max(100).optional(), image: z.string().max(100).optional() }).optional(),
};
export const type = z.strictObject({
  ...reglages,
  nom: z.string().trim().min(1, 'Donnez un nom à ce type de live.').max(40),
  jour: z.number().int().min(0).max(6).nullable(),
  heure,
});
export const live = z.strictObject({
  ...reglages,
  titre: reglages.titre.min(1, 'Écrivez un titre pour continuer.'),
  typeId: z.uuid(),
  date,
  heure,
  mode: z.enum(['auto', 'main']).optional(),
});
/** Un live lancé tout de suite n'a ni jour ni heure à choisir. */
export const liveMaintenant = live.omit({ date: true, heure: true }).extend({ maintenant: z.literal(true) });
const nom = z.string('Écrivez le nom de la personne.').trim().min(1, 'Écrivez le nom de la personne.').max(60);
const identifiant = z.string('Écrivez un identifiant.').trim().toLowerCase().min(1, 'Écrivez un identifiant.').max(60)
  .regex(/^\S+$/, "L'identifiant ne doit pas contenir d'espace.");
const role = z.enum(['responsable', 'equipe']);
export const utilisateur = z.strictObject({ nom, identifiant, role, mdp });
export const installation = z.strictObject({ code: z.string().trim(), nom, identifiant, mdp });
export const connexion = z.strictObject({ identifiant: z.string().max(200), mdp: z.string().max(200) });
export const changementMdp = z.strictObject({ actuel: z.string('Écrivez votre mot de passe actuel.').min(1, 'Écrivez votre mot de passe actuel.').max(200), mdp });
export const plateforme = z.strictObject({
  actif: z.boolean(),
  sortie: z.number().int().min(1).max(5),
  enfants: z.boolean(),
});
