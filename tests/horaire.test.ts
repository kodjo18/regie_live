import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { lancerAgent } from '../agent/index.ts';
import { FauxVmix } from '../outils/faux-vmix.ts';
import { REGLAGES, type Etat, type Live } from '../partage/modele.ts';
import { construireApp } from '../serveur/app.ts';
import { ouvrirBase } from '../serveur/base.ts';
import { fichierCode } from '../serveur/compte.ts';
import { GOOGLE } from '../serveur/config.ts';
import { maintenant } from '../serveur/horloge.ts';

const vmix = new FauxVmix(1000), dossier = mkdtempSync(join(tmpdir(), 'regie-h-')), fuseau = 'Africa/Lome';
let app: Awaited<ReturnType<typeof construireApp>>, agent: Awaited<ReturnType<typeof lancerAgent>> | null = null, adresse = '', chef = '', port = 0;
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function jusqua(quoi: string, f: () => unknown, max = 8000) {
  const fin = Date.now() + max;
  while (!(await f())) { if (Date.now() > fin) assert.fail('Pas arrivé : ' + quoi); await attendre(30); }
}
const appel = async (methode: string, url: string, corps?: object) => {
  const r = await fetch(adresse + '/api' + url, { method: methode, headers: { cookie: chef, ...(corps ? { 'content-type': 'application/json' } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
  return { code: r.status, corps: await r.json().catch(() => ({})) as Record<string, any>, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
};
const etat = async () => (await appel('GET', '/etat')).corps as unknown as Etat;
const demarrerAgent = async () => { agent = await lancerAgent({ donnees: join(dossier, 'c'), portPage: 0, port }); };
/** Range directement un live à tant de minutes de maintenant : l'application refuserait une heure passée. */
let n = 0;
function poser(minutes: number, c: Partial<Live> = {}): string {
  const { mode = 'auto', ...r } = c, id = crypto.randomUUID(), m = maintenant(fuseau, new Date(Date.now() + minutes * 60_000));
  app.base.prepare('INSERT INTO lives (id, typeId, typeNom, date, heure, reglages, creeLe, mode) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)')
    .run(id, 'Culte', m.date, m.heure, JSON.stringify({ ...REGLAGES, titre: 'Live ' + ++n, intro: false, transition: 'direct', ...r }), '', mode);
  return id;
}
const lancements = () => vmix.journal.filter((l) => l.startsWith('StartStreaming')).length;
const trouver = async (id: string) => (await etat()).lives.find((l) => l.id === id);

before(async () => {
  port = await vmix.ouvrir();
  app = await construireApp({ port: 0, hote: '127.0.0.1', donnees: join(dossier, 's'), fuseau, proxy: false, google: GOOGLE, rythme: 80 });
  adresse = await app.listen({ port: 0, host: '127.0.0.1' });
  await appel('GET', '/session');
  chef = (await appel('POST', '/installation', { code: readFileSync(fichierCode(join(dossier, 's')), 'utf8'), nom: 'Esther', identifiant: 'esther', mdp: 'motdepasse-test' })).cookie;
  await demarrerAgent();
  const { code } = (await appel('POST', '/ordinateur/code', {})).corps, page = `http://127.0.0.1:${agent!.portPage}`;
  await fetch(page + '/lier', { method: 'POST', headers: { 'content-type': 'application/json', origin: page }, body: JSON.stringify({ adresse, code }) });
});
beforeEach(async () => { await jusqua('vMix prêt', async () => { const e = await etat(); return e.ordinateur.vmix?.etat === 'ok' && !e.direct; }); app.base.exec('DELETE FROM lives'); vmix.journal.length = 0; });
after(async () => { await agent?.fermer(); await app.close(); await vmix.fermer(); rmSync(dossier, { recursive: true, force: true }); });

test('un live démarre tout seul à l’heure, une seule fois', async () => {
  const id = poser(0);
  await jusqua('en direct', async () => { const d = (await etat()).direct; return d?.live.id === id && d.phase === 'direct' && d.depuis !== null; });
  await attendre(400);
  assert.equal(lancements(), 1);
  await appel('POST', '/direct/arreter');
  await attendre(500);
  const e = await etat();
  assert.deepEqual([e.direct, e.lives.length, lancements()], [null, 0, 1]);
});

test('un live arrêté avant d’être diffusé ne repart pas', async () => {
  vmix.enPanne.add(0);
  const id = poser(0);
  await jusqua('parti', async () => (await etat()).direct?.live.id === id);
  await appel('POST', '/direct/arreter');
  await attendre(600);
  assert.deepEqual([(await trouver(id))?.mode, (await etat()).direct, lancements()], ['tente', null, 1]);
  vmix.enPanne.clear();
});

test('ordinateur éteint à l’heure : alerte, puis départ dès son retour', async () => {
  await agent!.fermer(); agent = null;
  await jusqua('perdu', async () => !(await etat()).ordinateur.relie);
  const id = poser(-3);
  await jusqua('cause notée', async () => /chapelle ne répond pas/.test((await trouver(id))?.souci ?? ''));
  const { plan } = await etat();
  assert.ok(plan!.dans < 0 && plan!.soucis.some((s) => /chapelle/.test(s)) && plan!.id === id);
  assert.equal((await trouver(id))!.passe, false);
  await demarrerAgent();
  await jusqua('parti', async () => (await etat()).direct?.live.id === id, 15_000);
  await appel('POST', '/direct/arreter');
});

test('plus de 15 minutes de retard : jamais démarré, mais signalé', async () => {
  const id = poser(-16);
  await attendre(400);
  const l = (await trouver(id))!, e = await etat();
  assert.deepEqual([l.passe, l.mode, e.direct, e.plan, lancements()], [true, 'auto', null, null, 0]);
  await appel('POST', `/lives/${id}/vu`, {});
  assert.deepEqual([(await trouver(id))!.mode, (await trouver(id))!.passe], ['tente', true]);
  // Reporté à demain, il redevient automatique.
  const demain = maintenant(fuseau, new Date(Date.now() + 864e5)).date;
  assert.equal((await appel('PATCH', '/lives/' + id, { date: demain, heure: '10:00' })).code, 200);
  assert.deepEqual([(await trouver(id))!.mode, (await trouver(id))!.passe], ['auto', false]);
});

test('live à démarrer à la main', async () => {
  const id = poser(-2, { mode: 'main' }), futur = poser(20, {});
  await attendre(400);
  assert.deepEqual([(await etat()).direct, (await trouver(id))!.passe, lancements()], [null, false, 0]);
  assert.equal((await appel('PATCH', '/lives/' + id, { mode: 'auto' })).code, 400);
  assert.equal((await appel('PATCH', '/lives/' + id, { mode: 'tente' })).code, 400);
  assert.equal((await appel('PATCH', '/lives/' + futur, { mode: 'main' })).code, 200);
  assert.equal((await etat()).plan, null);
  assert.equal((await appel('PATCH', '/lives/' + futur, { mode: 'auto', titre: 'Autre' })).code, 200);
  assert.equal((await etat()).plan?.titre, 'Autre');
});

test('vérifications 30 minutes avant', async () => {
  const id = poser(40, { image: 'Absente' });
  assert.equal((await etat()).plan, null);
  app.base.exec('DELETE FROM lives');
  const proche = poser(20, { image: 'Absente' });
  assert.notEqual(id, proche);
  assert.match((await etat()).plan!.soucis.join(), /«\u00a0Absente\u00a0» n'est pas dans vMix/);
  await appel('PATCH', '/lives/' + proche, { image: 'Caméra principale' });
  assert.deepEqual((await etat()).plan!.soucis, []);
  vmix.sorties.add(3);
  await jusqua('diffusion vue', async () => /diffuse déjà/.test((await etat()).plan!.soucis.join()));
  vmix.sorties.clear();
  await jusqua('diffusion finie', async () => !(await etat()).plan!.soucis.length);
});

test('deux lives qui se suivent : le second attend la fin du premier', async () => {
  const a = poser(-1);
  await jusqua('premier', async () => (await etat()).direct?.live.id === a);
  const b = poser(0);
  await jusqua('second en attente', async () => /encore en cours/.test((await etat()).plan?.soucis.join() ?? ''));
  assert.equal((await etat()).direct!.live.id, a);
  await appel('POST', '/direct/arreter');
  await jusqua('second', async () => (await etat()).direct?.live.id === b);
  await appel('POST', '/direct/arreter');
});

test('un live « maintenant » pas encore confirmé ne part pas tout seul', async () => {
  const { cles: _, ...r } = REGLAGES, { types } = await etat();
  const x = await appel('POST', '/lives', { ...r, titre: 'Essai', typeId: types[0]!.id, maintenant: true });
  assert.equal(x.code, 200);
  await attendre(400);
  assert.deepEqual([(await etat()).direct, (await trouver(x.corps.id))!.mode], [null, 'tente']);
});

test('mise à jour d’une base de l’étape 3', () => {
  const d = join(dossier, 'v3'), base = ouvrirBase(d);
  base.exec('ALTER TABLE lives DROP COLUMN souci'); base.exec('CREATE TABLE l2 AS SELECT id, typeId, typeNom, date, heure, reglages, creePar, creeLe FROM lives; DROP TABLE lives; ALTER TABLE l2 RENAME TO lives');
  base.exec("INSERT INTO lives VALUES ('a', NULL, 'Culte', '2020-01-01', '10:00', '{}', NULL, ''), ('b', NULL, 'Culte', '2090-01-01', '10:00', '{}', NULL, ''); PRAGMA user_version = 3");
  base.close();
  ouvrirBase(d).close();
  const b = new DatabaseSync(join(d, 'regie.db'));
  assert.deepEqual(b.prepare('SELECT mode FROM lives ORDER BY id').all().map((l) => l.mode), ['tente', 'auto']);
  b.close();
});
