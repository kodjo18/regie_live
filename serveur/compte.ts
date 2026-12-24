import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Session } from '../partage/modele.ts';
import { COOKIE, lire, Refus, type Moi } from './app.ts';
import { empreinte, Frein, hacher, nouveauJeton, verifier } from './securite.ts';
import * as schemas from './schemas.ts';

const DUREE = 30 * 24 * 3600 * 1000;
const public_ = ({ provisoire: _, ...u }: Moi) => u;

export const fichierCode = (donnees: string) => join(donnees, 'code-installation.txt');
/** Tant qu'aucun compte n'existe, un code écrit sur le serveur protège la création du premier responsable. */
export function codeInstallation(app: FastifyInstance): string | null {
  const chemin = fichierCode(app.reglage.donnees);
  if (app.base.prepare('SELECT 1 FROM utilisateurs LIMIT 1').get()) { rmSync(chemin, { force: true }); return null; }
  if (!existsSync(chemin)) writeFileSync(chemin, String(randomInt(10_000_000, 100_000_000)), { mode: 0o600 });
  return readFileSync(chemin, 'utf8').trim();
}

export function routesCompte(app: FastifyInstance): void {
  const { base } = app;
  const parCompte = new Frein(8, 5 * 60_000), parAdresse = new Frein(40, 5 * 60_000);
  const freiner = (cles: [Frein, string][]) => {
    if (cles.some(([f, c]) => f.bloque(c))) throw new Refus(429, "Trop d'essais. Attendez 5 minutes, puis réessayez.");
  };
  const ouvrir = (req: FastifyRequest, rep: FastifyReply, id: string) => {
    const jeton = nouveauJeton();
    base.prepare('DELETE FROM sessions WHERE expireLe <= ?').run(Date.now());
    base.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(empreinte(jeton), id, Date.now() + DUREE);
    rep.setCookie(COOKIE, jeton, { path: '/', httpOnly: true, sameSite: 'strict', secure: req.protocol === 'https', maxAge: DUREE / 1000 });
  };

  app.get('/api/session', { config: { ouvert: true } }, async (req): Promise<Session> => {
    if (req.moi) return { etat: req.moi.provisoire ? 'motDePasse' : 'connecte', moi: public_(req.moi) };
    return { etat: codeInstallation(app) ? 'installation' : 'deconnecte' };
  });

  app.post('/api/installation', { config: { ouvert: true } }, async (req, rep) => {
    freiner([[parAdresse, req.ip]]);
    const d = lire(schemas.installation, req.body);
    const code = codeInstallation(app);
    if (!code) throw new Refus(409, "L'application est déjà installée. Connectez-vous.");
    const recu = Buffer.from(d.code.replace(/\s/g, '')), attendu = Buffer.from(code);
    if (recu.length !== attendu.length || !timingSafeEqual(recu, attendu)) {
      parAdresse.echec(req.ip);
      throw new Refus(400, "Ce code n'est pas le bon.", 'code');
    }
    const id = randomUUID(), mdp = await hacher(d.mdp);
    // Vérifié et écrit en une seule fois : deux installations simultanées ne peuvent pas réussir toutes les deux.
    const { changes } = base.prepare(`INSERT INTO utilisateurs SELECT ?, ?, ?, 'responsable', ?, 0, ?
      WHERE NOT EXISTS (SELECT 1 FROM utilisateurs)`).run(id, d.nom, d.identifiant, mdp, new Date().toISOString());
    if (!changes) throw new Refus(409, "L'application est déjà installée. Connectez-vous.");
    codeInstallation(app);
    ouvrir(req, rep, id);
    return {};
  });

  app.post('/api/connexion', { config: { ouvert: true } }, async (req, rep) => {
    const d = lire(schemas.connexion, req.body);
    const identifiant = d.identifiant.trim().toLowerCase(), cle = req.ip + ' ' + identifiant;
    freiner([[parCompte, cle], [parAdresse, req.ip]]);
    const u = base.prepare('SELECT id, mdp FROM utilisateurs WHERE identifiant = ?').get(identifiant) as { id: string; mdp: string } | undefined;
    // Compté avant le calcul, pour que des essais simultanés ne passent pas entre les mailles.
    parCompte.echec(cle); parAdresse.echec(req.ip);
    if (!(await verifier(d.mdp, u?.mdp))) throw new Refus(401, "L'identifiant ou le mot de passe n'est pas le bon.");
    parCompte.oublier(cle);
    ouvrir(req, rep, u!.id);
    return {};
  });

  app.post('/api/deconnexion', { config: { ouvert: true } }, async (req, rep) => {
    const jeton = req.cookies[COOKIE];
    if (jeton) base.prepare('DELETE FROM sessions WHERE jeton = ?').run(empreinte(jeton));
    rep.clearCookie(COOKIE, { path: '/' });
    return {};
  });

  app.post('/api/mot-de-passe', { config: { provisoire: true } }, async (req) => {
    const moi = req.moi!, cle = 'mdp ' + moi.id;
    freiner([[parCompte, cle]]);
    const d = lire(schemas.changementMdp, req.body);
    const { mdp } = base.prepare('SELECT mdp FROM utilisateurs WHERE id = ?').get(moi.id) as { mdp: string };
    parCompte.echec(cle);
    if (!(await verifier(d.actuel, mdp))) throw new Refus(400, "Le mot de passe actuel n'est pas le bon.", 'actuel');
    if (d.mdp === d.actuel) throw new Refus(400, "Choisissez un mot de passe différent de l'actuel.", 'mdp');
    parCompte.oublier(cle);
    base.prepare('UPDATE utilisateurs SET mdp = ?, provisoire = 0 WHERE id = ?').run(await hacher(d.mdp), moi.id);
    // Les autres téléphones et ordinateurs devront se reconnecter.
    base.prepare('DELETE FROM sessions WHERE utilisateurId = ? AND jeton <> ?').run(moi.id, empreinte(req.cookies[COOKIE]!));
    return {};
  });
}
