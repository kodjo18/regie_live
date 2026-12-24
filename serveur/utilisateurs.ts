import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { lire, Refus } from './app.ts';
import { transaction } from './base.ts';
import { hacher } from './securite.ts';
import * as schemas from './schemas.ts';

export function routesUtilisateurs(app: FastifyInstance): void {
  const { base } = app, config = { responsable: true };
  const libre = (identifiant: string, sauf = '') => {
    if (base.prepare('SELECT 1 FROM utilisateurs WHERE identifiant = ? AND id <> ?').get(identifiant, sauf)) {
      throw new Refus(409, 'Cet identifiant est déjà utilisé. Choisissez-en un autre.', 'identifiant');
    }
  };
  const garderUnResponsable = () => {
    if (!base.prepare("SELECT 1 FROM utilisateurs WHERE role = 'responsable'").get()) throw new Refus(409, 'Il faut garder au moins une personne responsable.');
  };

  app.post('/api/utilisateurs', { config }, async (req) => {
    const d = lire(schemas.utilisateur, req.body);
    libre(d.identifiant);
    const mdp = await hacher(d.mdp), id = randomUUID();
    libre(d.identifiant);
    base.prepare('INSERT INTO utilisateurs VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, d.nom, d.identifiant, d.role, mdp, new Date().toISOString());
    return { id };
  });

  app.patch<{ Params: { id: string } }>('/api/utilisateurs/:id', { config }, async (req) => {
    const { id } = req.params, d = lire(schemas.utilisateur.partial(), req.body);
    if (id === req.moi!.id && (d.role || d.mdp)) throw new Refus(403, 'Une autre personne responsable doit faire ce changement.');
    const mdp = d.mdp ? await hacher(d.mdp) : null;
    transaction(base, () => {
      if (!base.prepare('SELECT 1 FROM utilisateurs WHERE id = ?').get(id)) throw new Refus(404, "Cette personne n'existe plus.");
      if (d.identifiant) libre(d.identifiant, id);
      base.prepare('UPDATE utilisateurs SET nom = coalesce(?, nom), identifiant = coalesce(?, identifiant), role = coalesce(?, role) WHERE id = ?')
        .run(d.nom ?? null, d.identifiant ?? null, d.role ?? null, id);
      if (mdp) {
        base.prepare('UPDATE utilisateurs SET mdp = ?, provisoire = 1 WHERE id = ?').run(mdp, id);
        base.prepare('DELETE FROM sessions WHERE utilisateurId = ?').run(id);
      }
      garderUnResponsable();
    });
    return {};
  });

  app.delete<{ Params: { id: string } }>('/api/utilisateurs/:id', { config }, async (req) => {
    if (req.params.id === req.moi!.id) throw new Refus(403, 'Vous ne pouvez pas supprimer votre propre compte.');
    transaction(base, () => {
      base.prepare('DELETE FROM utilisateurs WHERE id = ?').run(req.params.id);
      garderUnResponsable();
    });
    return {};
  });
}
