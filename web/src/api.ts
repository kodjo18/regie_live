import { AFFICHE_MAX } from '../../partage/modele.ts';

export class Erreur extends Error {
  champ: string;
  code: number;
  constructor(message: string, champ = '', code = 0) { super(message); this.champ = champ; this.code = code; }
}

/** Appelé quand la connexion a expiré ou a été retirée. */
export const surDeconnexion = { action: () => {} };

export async function api<T = unknown>(methode: string, url: string, corps?: unknown): Promise<T> {
  const fichier = corps instanceof FormData;
  let r: Response;
  try {
    r = await fetch('/api' + url, {
      method: methode,
      ...(corps === undefined ? {} : fichier ? { body: corps } : { body: JSON.stringify(corps), headers: { 'content-type': 'application/json' } }),
    });
  } catch {
    throw new Erreur('Pas de connexion internet. Vérifiez votre réseau, puis réessayez.');
  }
  const d = await r.json().catch(() => ({})) as { erreur?: string; champ?: string };
  if (r.ok) return d as T;
  if (r.status === 401 && url !== '/connexion') surDeconnexion.action();
  throw new Erreur(d.erreur ?? 'Le serveur ne répond pas. Réessayez dans un instant.', d.champ, r.status);
}

export function envoyerAffiche(f: File): Promise<{ id: string; nom: string }> {
  if (!f.type.startsWith('image/')) throw new Erreur("Ce fichier ne s'ouvre pas comme une image. Choisissez une photo JPG ou PNG.", 'affiche');
  if (f.size > AFFICHE_MAX) throw new Erreur('Cette image est trop lourde (20\u00a0Mo maximum). Choisissez-en une autre.', 'affiche');
  const d = new FormData();
  d.append('affiche', f);
  return api('POST', '/affiches', d);
}
