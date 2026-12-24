import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { REGLAGES, type Etat } from '../partage/modele.ts';
import { construireApp } from '../serveur/app.ts';
import { GOOGLE } from '../serveur/config.ts';
import { fichierCode } from '../serveur/compte.ts';
import { maintenant } from '../serveur/horloge.ts';

let app: FastifyInstance, donnees: string;
let chef = '', equipe = '', equipeId = '';
const config = () => ({ port: 0, hote: '127.0.0.1', donnees, fuseau: 'Africa/Lome', proxy: false, google: GOOGLE });
before(async () => { donnees = mkdtempSync(join(tmpdir(), 'regie-')); app = await construireApp(config()); });
after(async () => { await app.close(); rmSync(donnees, { recursive: true, force: true }); });

type Methode = 'GET' | 'POST' | 'PATCH' | 'DELETE';
async function appel(methode: Methode, url: string, cookie = '', corps?: object, entetes = {}) {
  const r = await app.inject({ method: methode, url, headers: { cookie, ...entetes }, ...(corps ? { payload: corps } : {}) });
  return { code: r.statusCode, corps: r.json() as Record<string, any>, cookie: r.cookies[0] ? `${r.cookies[0].name}=${r.cookies[0].value}` : '', brut: r };
}
const etat = async (c = chef) => (await appel('GET', '/api/etat', c)).corps as unknown as Etat;
const envoyer = (cookie: string, contenu: Buffer, nom = 'affiche.png') => {
  const b = 'limite', debut = `--${b}\r\nContent-Disposition: form-data; name="f"; filename="${nom}"\r\nContent-Type: image/png\r\n\r\n`;
  return app.inject({ method: 'POST', url: '/api/affiches', headers: { cookie, 'content-type': `multipart/form-data; boundary=${b}` },
    payload: Buffer.concat([Buffer.from(debut), contenu, Buffer.from(`\r\n--${b}--\r\n`)]) });
};
const jour = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

test('installation protégée par un code, une seule fois', async () => {
  assert.equal((await appel('GET', '/api/session')).corps.etat, 'installation');
  const d = { nom: 'Esther', identifiant: ' Esther ', mdp: 'motdepasse-test' };
  assert.equal((await appel('POST', '/api/installation', '', { ...d, code: '00000000' })).corps.champ, 'code');
  const code = readFileSync(fichierCode(donnees), 'utf8');
  const r = await appel('POST', '/api/installation', '', { ...d, code });
  assert.equal(r.code, 200);
  chef = r.cookie;
  assert.match(String(r.brut.headers['set-cookie']), /HttpOnly; SameSite=Strict/);
  assert.equal((await appel('POST', '/api/installation', '', { ...d, code })).code, 409);
  assert.equal((await appel('GET', '/api/session', chef)).corps.moi.identifiant, 'esther');
});

test('rien sans connexion, rien depuis un autre site', async () => {
  for (const [m, u] of [['GET', '/api/etat'], ['POST', '/api/lives'], ['PATCH', '/api/plateformes/tt'], ['POST', '/api/utilisateurs'], ['POST', '/api/affiches'], ['GET', '/api/affiches/x']] as [Methode, string][]) {
    assert.equal((await appel(m, u)).code, 401, u);
  }
  assert.equal((await appel('PATCH', '/api/plateformes/tt', chef, { actif: true }, { origin: 'https://ailleurs.test' })).code, 403);
  assert.equal((await appel('GET', '/api/inconnu', chef)).code, 404);
});

test('utilisateurs : création, mot de passe provisoire, droits', async () => {
  const d = { nom: 'Paul', identifiant: 'paul', role: 'equipe', mdp: 'provisoire-1' };
  assert.equal((await appel('POST', '/api/utilisateurs', chef, { ...d, mdp: 'court' })).corps.champ, 'mdp');
  assert.equal((await appel('POST', '/api/utilisateurs', chef, { ...d, identifiant: 'pa ul' })).corps.champ, 'identifiant');
  assert.equal((await appel('POST', '/api/utilisateurs', chef, { ...d, identifiant: 'ESTHER' })).code, 409);
  equipeId = (await appel('POST', '/api/utilisateurs', chef, d)).corps.id;
  equipe = (await appel('POST', '/api/connexion', '', { identifiant: 'Paul', mdp: 'provisoire-1' })).cookie;
  assert.equal((await appel('GET', '/api/session', equipe)).corps.etat, 'motDePasse');
  assert.equal((await appel('GET', '/api/etat', equipe)).code, 403);
  assert.equal((await appel('POST', '/api/mot-de-passe', equipe, { actuel: 'faux', mdp: 'definitif-1' })).corps.champ, 'actuel');
  assert.equal((await appel('POST', '/api/mot-de-passe', equipe, { actuel: 'provisoire-1', mdp: 'provisoire-1' })).corps.champ, 'mdp');
  assert.equal((await appel('POST', '/api/mot-de-passe', equipe, { actuel: 'provisoire-1', mdp: 'definitif-1' })).code, 200);
  const e = await etat(equipe);
  assert.equal(e.utilisateurs, null);
  assert.ok(!JSON.stringify(await etat()).includes('"mdp"'));
  assert.equal((await appel('POST', '/api/utilisateurs', equipe, d)).code, 403);
  assert.equal((await appel('PATCH', '/api/plateformes/tt', equipe, { actif: true })).code, 403);
  assert.equal((await appel('DELETE', '/api/utilisateurs/' + e.moi.id, equipe)).code, 403);
});

test("utilisateurs : on ne se bloque pas soi-même, et une réinitialisation déconnecte", async () => {
  const moi = (await etat()).moi.id;
  assert.equal((await appel('DELETE', '/api/utilisateurs/' + moi, chef)).code, 403);
  assert.equal((await appel('PATCH', '/api/utilisateurs/' + moi, chef, { role: 'equipe' })).code, 403);
  assert.equal((await appel('PATCH', '/api/utilisateurs/' + moi, chef, { nom: 'Esther K.' })).code, 200);
  assert.equal((await appel('PATCH', '/api/utilisateurs/' + equipeId, chef, { mdp: 'provisoire-2' })).code, 200);
  assert.equal((await appel('GET', '/api/etat', equipe)).code, 401);
  equipe = (await appel('POST', '/api/connexion', '', { identifiant: 'paul', mdp: 'provisoire-2' })).cookie;
  assert.equal((await appel('GET', '/api/session', equipe)).corps.etat, 'motDePasse');
  await appel('POST', '/api/mot-de-passe', equipe, { actuel: 'provisoire-2', mdp: 'definitif-2' });
});

test('affiches : conversion, refus des faux fichiers', async () => {
  const png = await sharp({ create: { width: 3000, height: 4000, channels: 3, background: '#a00' } }).png().toBuffer();
  const r = await envoyer(equipe, png);
  assert.equal(r.statusCode, 200);
  const { id } = r.json() as { id: string };
  const image = await app.inject({ url: '/api/affiches/' + id, headers: { cookie: chef } });
  const m = await sharp(image.rawPayload).metadata();
  assert.deepEqual([m.format, m.width, m.height], ['jpeg', 1920, 2560]);
  assert.equal((await envoyer(equipe, Buffer.from('pas une image'))).statusCode, 400);
  assert.equal((await envoyer(equipe, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).statusCode, 400);
  assert.equal((await envoyer(equipe, Buffer.alloc(21 * 1024 * 1024))).statusCode, 413);
  assert.equal((await appel('GET', '/api/affiches/..%2F..%2Fregie.db', chef)).code, 404);
});

test('types de live', async () => {
  const culte = (await etat()).types[0]!;
  assert.deepEqual([culte.nom, culte.defaut, culte.jour], ['Culte', true, 0]);
  assert.equal((await appel('DELETE', '/api/types/' + culte.id, chef)).code, 403);
  const d = { ...REGLAGES, nom: 'Veillée', jour: null, heure: '19:00' };
  assert.equal((await appel('POST', '/api/types', equipe, { ...d, nom: 'culte' })).corps.champ, 'nom');
  assert.equal((await appel('POST', '/api/types', equipe, { ...d, ou: [] })).corps.champ, 'ou');
  assert.equal((await appel('POST', '/api/types', equipe, { ...d, video: ' ' })).corps.champ, 'video');
  const { id } = (await appel('POST', '/api/types', equipe, d)).corps;
  await appel('PATCH', '/api/types/' + id, equipe, { video: 'Compte à rebours' });
  const v = (await etat()).types.find((t) => t.id === id)!;
  assert.deepEqual([v.video, v.nom, v.jour, v.son], ['Compte à rebours', 'Veillée', null, 'Console audio']);
});

test('lives : création, conflits, modification partielle, annulation', async () => {
  const [culte, veillee] = (await etat()).types as [any, any];
  const d = { ...REGLAGES, titre: 'Culte de Noël', typeId: culte.id, date: jour(5), heure: '10:00' };
  assert.equal((await appel('POST', '/api/lives', equipe, { ...d, titre: '  ' })).corps.champ, 'titre');
  assert.equal((await appel('POST', '/api/lives', equipe, { ...d, date: jour(-1) })).corps.champ, 'date');
  assert.equal((await appel('POST', '/api/lives', equipe, { ...d, date: '2030-02-31' })).corps.champ, 'date');
  assert.equal((await appel('POST', '/api/lives', equipe, { ...d, afficheId: crypto.randomUUID() })).corps.champ, 'affiche');
  const { id } = (await appel('POST', '/api/lives', equipe, d)).corps;
  assert.equal((await appel('POST', '/api/lives', equipe, d)).code, 409);
  // Deux personnes changent deux choses différentes : rien n'est perdu.
  await appel('PATCH', '/api/lives/' + id, equipe, { titre: 'Culte du 25' });
  await appel('PATCH', '/api/lives/' + id, chef, { visibilite: 'prive' });
  await appel('PATCH', '/api/lives/' + id, chef, { typeId: veillee.id });
  let l = (await etat()).lives[0]!;
  assert.deepEqual([l.titre, l.visibilite, l.typeNom, l.passe], ['Culte du 25', 'prive', 'Veillée', false]);
  // Supprimer un type ne touche pas les lives prévus.
  await appel('DELETE', '/api/types/' + veillee.id, chef);
  l = (await etat()).lives[0]!;
  assert.deepEqual([l.typeId, l.typeNom], [null, 'Veillée']);
  await appel('DELETE', '/api/lives/' + id, equipe);
  assert.equal((await etat()).lives.length, 0);
  assert.equal((await appel('PATCH', '/api/lives/' + id, equipe, { titre: 'x' })).code, 404);
});

test('plateformes : sorties sans doublon', async () => {
  assert.equal((await appel('PATCH', '/api/plateformes/tt', chef, { sortie: 1 })).code, 409);
  assert.equal((await appel('PATCH', '/api/plateformes/tt', chef, { sortie: 6 })).code, 400);
  assert.equal((await appel('PATCH', '/api/plateformes/yt', chef, { actif: true })).code, 409);
  await appel('PATCH', '/api/plateformes/tt', chef, { actif: true, sortie: 4 });
  assert.deepEqual((await etat()).plateformes.map((p) => [p.id, p.actif, p.sortie]), [['yt', false, 1], ['fb', false, 2], ['tt', true, 4]]);
});

test('suppression : la personne est déconnectée aussitôt', async () => {
  await appel('DELETE', '/api/utilisateurs/' + equipeId, chef);
  assert.equal((await appel('GET', '/api/etat', equipe)).code, 401);
});

test("trop d'essais de mot de passe", async () => {
  for (let i = 0; i < 8; i++) assert.equal((await appel('POST', '/api/connexion', '', { identifiant: 'esther', mdp: 'faux' })).code, 401);
  assert.equal((await appel('POST', '/api/connexion', '', { identifiant: 'esther', mdp: 'motdepasse-test' })).code, 429);
});

test("heure de l'église, changement d'heure compris", () => {
  assert.deepEqual(maintenant('Europe/Paris', new Date('2026-12-31T23:30:00Z')), { date: '2027-01-01', heure: '00:30' });
  assert.deepEqual(maintenant('Europe/Paris', new Date('2026-07-01T22:00:00Z')), { date: '2026-07-02', heure: '00:00' });
});

test('les données survivent à un redémarrage', async () => {
  await app.close();
  app = await construireApp(config());
  const e = await etat();
  assert.deepEqual([e.moi.nom, e.types.length], ['Esther K.', 1]);
});
