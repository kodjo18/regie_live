import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import statique from '@fastify/static';
import { ZodError, type ZodType } from 'zod';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AFFICHE_MAX, type Utilisateur } from '../partage/modele.ts';
import type { Config } from './config.ts';
import { ouvrirBase, type Base } from './base.ts';
import { empreinte } from './securite.ts';
import { routesCompte } from './compte.ts';
import { routesUtilisateurs } from './utilisateurs.ts';
import { routesLives } from './lives.ts';
import { routesAffiches } from './affiches.ts';
import { Coffre } from './coffre.ts';
import { Liaison } from './regie.ts';
import { routesYouTube, YouTube } from './youtube.ts';

export interface Moi extends Utilisateur { provisoire: boolean }
declare module 'fastify' {
  interface FastifyRequest { moi: Moi | null }
  interface FastifyInstance { base: Base; reglage: Config }
  interface FastifyContextConfig { ouvert?: boolean; provisoire?: boolean; responsable?: boolean }
}

/** Erreur prévue, avec un message destiné à la personne qui utilise l'application. */
export class Refus extends Error {
  code: number;
  champ: string | undefined;
  constructor(code: number, message: string, champ?: string) { super(message); this.code = code; this.champ = champ; }
}
export const lire = <T>(schema: ZodType<T>, corps: unknown): T => schema.parse(corps ?? {});

export const COOKIE = 'regie';

export async function construireApp(config: Config, journal = false): Promise<FastifyInstance> {
  const app = Fastify({ logger: journal ? { level: 'warn' } : false, trustProxy: config.proxy, bodyLimit: 100 * 1024 });
  const base = ouvrirBase(config.donnees);
  app.decorate('base', base);
  app.decorate('reglage', config);
  app.decorateRequest('moi', null);
  app.addHook('onClose', async () => base.close());

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"],
        objectSrc: ["'none'"], frameAncestors: ["'none'"], upgradeInsecureRequests: null,
      },
    },
    strictTransportSecurity: config.proxy,
  });
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: AFFICHE_MAX, files: 1, fields: 0 } });

  const session = base.prepare(`SELECT u.id, u.nom, u.identifiant, u.role, u.provisoire FROM sessions s
    JOIN utilisateurs u ON u.id = s.utilisateurId WHERE s.jeton = ? AND s.expireLe > ?`);
  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/')) return;
    // Une autre page web ne doit pas pouvoir agir au nom de la personne connectée.
    const origine = req.headers.origin;
    if (req.method !== 'GET' && origine && (!URL.canParse(origine) || new URL(origine).host !== req.host)) throw new Refus(403, 'Demande refusée.');
    const jeton = req.cookies[COOKIE];
    const u = jeton ? session.get(empreinte(jeton), Date.now()) as (Utilisateur & { provisoire: number }) | undefined : undefined;
    req.moi = u ? { ...u, provisoire: !!u.provisoire } : null;
    const regle = req.routeOptions.config;
    if (regle.ouvert) return;
    if (!req.moi) throw new Refus(401, 'Connectez-vous pour continuer.');
    if (req.moi.provisoire && !regle.provisoire) throw new Refus(403, "Choisissez d'abord votre mot de passe.");
    if (regle.responsable && req.moi.role !== 'responsable') throw new Refus(403, 'Seule une personne responsable peut faire cela.');
  });
  app.addHook('onSend', async (req, rep) => {
    if (req.url.startsWith('/api/') && !rep.hasHeader('cache-control')) rep.header('cache-control', 'no-store');
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: unknown }, req: FastifyRequest, rep: FastifyReply) => {
    if (err instanceof Refus) return rep.code(err.code).send({ erreur: err.message, champ: err.champ });
    if (err instanceof ZodError) {
      const p = err.issues[0]!;
      // Les messages d'origine de la bibliothèque sont en anglais : on n'affiche que les nôtres.
      const clair = /[éèàêç'.]$|\.$/.test(p.message) && !/^(Invalid|Too|Unrecognized|Expected)/.test(p.message);
      return rep.code(400).send({ erreur: clair ? p.message : 'Une information manque ou est incorrecte.', champ: String(p.path[0] ?? '') });
    }
    if (err.code === 'FST_REQ_FILE_TOO_LARGE') return rep.code(413).send({ erreur: 'Cette image est trop lourde (20 Mo maximum). Choisissez-en une autre.', champ: 'affiche' });
    if (err.statusCode && err.statusCode < 500) return rep.code(err.statusCode).send({ erreur: "La demande n'a pas été comprise." });
    req.log.error(err);
    return rep.code(500).send({ erreur: "Un problème est survenu. Rien n'a été perdu ; réessayez dans un instant." });
  });

  routesCompte(app);
  routesUtilisateurs(app);
  const coffre = new Coffre(base, config.donnees), youtube = new YouTube(app, coffre);
  routesLives(app, new Liaison(app, coffre, youtube), youtube);
  routesYouTube(app, youtube);
  routesAffiches(app);

  const pages = resolve(import.meta.dirname, '../web/dist');
  const pretes = existsSync(join(pages, 'index.html'));
  if (pretes) await app.register(statique, { root: pages, cacheControl: false, setHeaders: (r, chemin) => {
    r.header('cache-control', /[\\/]assets[\\/]/.test(chemin) ? 'public, max-age=31536000, immutable' : 'no-cache');
  } });
  app.setNotFoundHandler({ }, (req, rep) => {
    if (req.url.startsWith('/api/')) return rep.code(404).send({ erreur: 'Introuvable.' });
    if (pretes && req.method === 'GET') return rep.header('cache-control', 'no-cache').sendFile('index.html');
    return rep.code(404).type('text/plain; charset=utf-8').send("Les pages ne sont pas encore construites : lancez « npm run build ».");
  });
  await app.ready();
  return app;
}
