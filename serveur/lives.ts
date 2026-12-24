import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { PLATEFORMES, REGLAGES, type Etat, type Live, type Plateforme, type ReglagePlateforme, type Reglages, type TypeLive, type Utilisateur } from '../partage/modele.ts';
import { lire, Refus } from './app.ts';
import { transaction } from './base.ts';
import { maintenant } from './horloge.ts';
import { estPasse, Planificateur } from './planificateur.ts';
import { routesRegie, type Liaison } from './regie.ts';
import * as schemas from './schemas.ts';
import type { YouTube } from './youtube.ts';

type Params = { Params: { id: string } };
interface LigneType { id: string; nom: string; defaut: number; jour: number | null; heure: string; reglages: string }
interface LigneLive { id: string; typeId: string | null; typeNom: string; date: string; heure: string; reglages: string; mode: Live['mode']; souci: string | null }
type SaisieReglages = Omit<Reglages, 'cles'> & Record<string, unknown>;

const CHAMPS = ['titre', 'description', 'visibilite', 'afficheId', 'cadre', 'ou', 'intro', 'video', 'son', 'image', 'transition', 'depart', 'cles'] as const;
/** Ne garde que les réglages communs aux types et aux lives. */
const enregistrable = (d: SaisieReglages) => JSON.stringify(Object.fromEntries(CHAMPS.map((c) => [c, d[c]])));

export function routesLives(app: FastifyInstance, regie: Liaison, youtube: YouTube): void {
  const { base, reglage } = app;
  const nomAffiche = base.prepare('SELECT nom FROM affiches WHERE id = ?');
  const avecAffiche = (texte: string) => {
    const r = { ...REGLAGES, ...JSON.parse(texte) as Reglages };
    return { ...r, afficheNom: r.afficheId ? (nomAffiche.get(r.afficheId) as { nom: string } | undefined)?.nom ?? null : null };
  };
  const enType = (l: LigneType): TypeLive => ({ ...avecAffiche(l.reglages), id: l.id, nom: l.nom, defaut: !!l.defaut, jour: l.jour, heure: l.heure });
  const enLive = (l: LigneLive): Live => {
    return { ...avecAffiche(l.reglages), id: l.id, typeId: l.typeId, typeNom: l.typeNom, date: l.date, heure: l.heure, mode: l.mode, souci: l.souci, passe: estPasse(reglage.fuseau, l) };
  };
  const trouver = <T>(table: 'types' | 'lives', id: string): T => {
    const l = base.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    if (!l) throw new Refus(404, table === 'types' ? "Ce type de live n'existe plus." : "Ce live n'existe plus.");
    return l as T;
  };
  /** Règles qui dépendent de plusieurs réglages à la fois. */
  const verifier = (d: Omit<Reglages, 'cles'>) => {
    if (d.intro && !d.video) throw new Refus(400, 'Écrivez le nom de la vidéo.', 'video');
    if (!d.image) throw new Refus(400, "Écrivez le nom de l'image à montrer.", 'image');
    if (d.afficheId && !nomAffiche.get(d.afficheId)) throw new Refus(400, "L'affiche n'a pas été retrouvée. Choisissez-la de nouveau.", 'affiche');
  };
  const verifierMoment = (d: { date: string; heure: string }, sauf = '') => {
    const m = maintenant(reglage.fuseau);
    if (d.date < m.date) throw new Refus(400, 'Ce jour est déjà passé. Choisissez un autre jour.', 'date');
    if (d.date + d.heure <= m.date + m.heure) throw new Refus(400, 'Cette heure est déjà passée. Choisissez une heure plus tard.', 'date');
    if (base.prepare('SELECT 1 FROM lives WHERE date = ? AND heure = ? AND id <> ?').get(d.date, d.heure, sauf)) {
      throw new Refus(409, 'Un autre live est déjà prévu à ce moment-là.', 'date');
    }
  };
  const nomLibre = (nom: string, sauf = '') => {
    const autres = base.prepare('SELECT nom FROM types WHERE id <> ?').all(sauf) as { nom: string }[];
    if (autres.some((t) => t.nom.toLowerCase() === nom.toLowerCase())) throw new Refus(409, 'Un type de live porte déjà ce nom.', 'nom');
  };

  const plateformes = () => (base.prepare('SELECT * FROM plateformes').all() as unknown as ReglagePlateforme[])
    .map((p) => ({ ...p, actif: !!p.actif, enfants: !!p.enfants })).sort((a, b) => PLATEFORMES.indexOf(a.id) - PLATEFORMES.indexOf(b.id));
  routesRegie(app, regie, (id) => enLive(trouver<LigneLive>('lives', id)), plateformes);

  const lives = () => (base.prepare('SELECT * FROM lives ORDER BY date, heure').all() as unknown as LigneLive[]).map(enLive);
  youtube.lives = lives;
  new Planificateur(app, regie, lives, plateformes);

  app.get('/api/etat', async (req): Promise<Etat> => {
    const { provisoire: _, ...moi } = req.moi!;
    return {
      moi,
      maintenant: maintenant(reglage.fuseau),
      types: (base.prepare('SELECT * FROM types ORDER BY defaut DESC, nom COLLATE NOCASE').all() as unknown as LigneType[]).map(enType),
      lives: lives(),
      plateformes: plateformes(),
      ...regie.vue(),
      utilisateurs: moi.role === 'responsable'
        ? base.prepare('SELECT id, nom, identifiant, role FROM utilisateurs ORDER BY nom COLLATE NOCASE').all() as unknown as Utilisateur[] : null,
    };
  });

  app.post('/api/types', async (req) => {
    const d = lire(schemas.type, req.body), id = randomUUID();
    nomLibre(d.nom); verifier(d);
    base.prepare('INSERT INTO types VALUES (?, ?, 0, ?, ?, ?, ?)').run(id, d.nom, d.jour, d.heure, enregistrable(d), new Date().toISOString());
    return { id };
  });
  app.patch<Params>('/api/types/:id', async (req) => {
    const d = lire(schemas.type.partial(), req.body), { id } = req.params;
    transaction(base, () => {
      const n = { ...enType(trouver<LigneType>('types', id)), ...d };
      nomLibre(n.nom, id); verifier(n);
      base.prepare('UPDATE types SET nom = ?, jour = ?, heure = ?, reglages = ? WHERE id = ?').run(n.nom, n.jour, n.heure, enregistrable({ ...n }), id);
    });
    return {};
  });
  app.delete<Params>('/api/types/:id', async (req) => {
    if (trouver<LigneType>('types', req.params.id).defaut) throw new Refus(403, 'Ce type de live ne peut pas être supprimé.');
    base.prepare('DELETE FROM types WHERE id = ?').run(req.params.id);
    return {};
  });

  app.post('/api/lives', async (req) => {
    const immediat = !!(req.body as { maintenant?: unknown } | null)?.maintenant, id = randomUUID();
    const d = immediat ? { ...lire(schemas.liveMaintenant, req.body), ...maintenant(reglage.fuseau) } : lire(schemas.live, req.body);
    const t = trouver<LigneType>('types', d.typeId);
    verifier(d);
    if (!immediat) verifierMoment(d);
    else if (base.prepare('SELECT 1 FROM lives WHERE date = ? AND heure = ?').get(d.date, d.heure)) throw new Refus(409, 'Un autre live est prévu à cette minute. Démarrez-le depuis les lives prévus, ou attendez une minute.');
    base.prepare('INSERT INTO lives (id, typeId, typeNom, date, heure, reglages, creePar, creeLe, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, t.id, t.nom, d.date, d.heure, enregistrable(d), req.moi!.nom, new Date().toISOString(),
      // Un live « maintenant » attend encore la confirmation : il ne doit pas partir tout seul.
      immediat ? 'tente' : ('mode' in d && d.mode) || 'auto');
    if (!immediat) youtube.synchroniser();
    return { id };
  });
  app.patch<Params>('/api/lives/:id', async (req) => {
    const d = lire(schemas.live.partial(), req.body), { id } = req.params;
    transaction(base, () => {
      const ancien = enLive(trouver<LigneLive>('lives', id)), n = { ...ancien, ...d };
      if (d.typeId) n.typeNom = trouver<LigneType>('types', d.typeId).nom;
      verifier(n);
      const deplace = n.date !== ancien.date || n.heure !== ancien.heure, m = maintenant(reglage.fuseau);
      if (deplace) verifierMoment(n, id);
      // Un live raté puis reporté redémarre tout seul à sa nouvelle heure.
      if (deplace && !d.mode && ancien.mode === 'tente') n.mode = 'auto';
      if (!deplace && n.mode === 'auto' && ancien.mode !== 'auto' && n.date + n.heure <= m.date + m.heure) throw new Refus(400, "L'heure prévue est passée. Choisissez un autre moment, ou démarrez le live vous-même.");
      if (deplace || n.mode !== ancien.mode) n.souci = null;
      base.prepare('UPDATE lives SET typeId = ?, typeNom = ?, date = ?, heure = ?, reglages = ?, mode = ?, souci = ? WHERE id = ?')
        .run(n.typeId, n.typeNom, n.date, n.heure, enregistrable({ ...n }), n.mode, n.souci, id);
    });
    youtube.change(id);
    return {};
  });
  /** « J'ai compris » : un live manqué n'est plus signalé. */
  app.post<Params>('/api/lives/:id/vu', async (req) => {
    if (enLive(trouver<LigneLive>('lives', req.params.id)).passe) base.prepare("UPDATE lives SET mode = 'tente', souci = NULL WHERE id = ?").run(req.params.id);
    return {};
  });
  app.delete<Params>('/api/lives/:id', async (req) => {
    if (base.prepare('DELETE FROM lives WHERE id = ?').run(req.params.id).changes) youtube.annule(req.params.id);
    return {};
  });

  app.patch<Params>('/api/plateformes/:id', { config: { responsable: true } }, async (req) => {
    const id = req.params.id as Plateforme, d = lire(schemas.plateforme.partial(), req.body);
    if (!PLATEFORMES.includes(id)) throw new Refus(404, 'Introuvable.');
    if (d.actif && id !== 'tt') throw new Refus(409, "La connexion de ce compte n'est pas encore disponible.");
    transaction(base, () => {
      if (d.sortie && base.prepare('SELECT 1 FROM plateformes WHERE sortie = ? AND id <> ?').get(d.sortie, id)) {
        throw new Refus(409, `La sortie ${d.sortie} sert déjà ailleurs. Choisissez-en une autre.`, 'sortie');
      }
      base.prepare('UPDATE plateformes SET actif = coalesce(?, actif), sortie = coalesce(?, sortie), enfants = coalesce(?, enfants) WHERE id = ?')
        .run(d.actif === undefined ? null : Number(d.actif), d.sortie ?? null, d.enfants === undefined ? null : Number(d.enfants), id);
    });
    return {};
  });
}
