import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { lancerAgent } from '../agent/index.ts';
import { FauxVmix } from '../outils/faux-vmix.ts';
import { brancher, FauxYouTube } from '../outils/faux-youtube.ts';
import { REGLAGES, type Etat } from '../partage/modele.ts';
import { construireApp } from '../serveur/app.ts';
import { fichierCode } from '../serveur/compte.ts';
import { fauxGoogle } from '../serveur/config.ts';
import { instant } from '../serveur/horloge.ts';

const faux = new FauxYouTube(), vmix = new FauxVmix(1500);
let app: Awaited<ReturnType<typeof construireApp>>, agent: Awaited<ReturnType<typeof lancerAgent>>, dossier = '', adresse = '', chef = '';
const appel = async (methode: string, url: string, corps?: object, cookie = chef) => {
  const r = await fetch(adresse + '/api' + url, { method: methode, redirect: 'manual', headers: { cookie, ...(corps ? { 'content-type': 'application/json' } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
  return { code: r.status, corps: await r.json().catch(() => ({})) as Record<string, any>, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', vers: r.headers.get('location') ?? '' };
};
const etat = async () => (await appel('GET', '/etat')).corps as unknown as Etat;
async function jusqua(quoi: string, f: () => unknown, max = 8000) {
  const fin = Date.now() + max;
  while (!(await f())) { if (Date.now() > fin) assert.fail('Pas arrivé : ' + quoi); await new Promise((r) => setTimeout(r, 30)); }
}
const ouvrirServeur = async () => { app = await construireApp({ port: 0, hote: '127.0.0.1', donnees: join(dossier, 's'), fuseau: 'Africa/Lome', proxy: false, google: fauxGoogle(faux.adresse, 100) }); };
before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'regie-yt-'));
  brancher(faux, vmix); await faux.ouvrir(); const port = await vmix.ouvrir();
  await ouvrirServeur(); adresse = await app.listen({ port: 0, host: '127.0.0.1' });
  await appel('GET', '/session');
  chef = (await appel('POST', '/installation', { code: readFileSync(fichierCode(join(dossier, 's')), 'utf8'), nom: 'Esther', identifiant: 'esther', mdp: 'motdepasse-test' })).cookie;
  agent = await lancerAgent({ donnees: join(dossier, 'c'), portPage: 0, port, delais: { depart: 3000, public: 50000 } });
  const { code } = (await appel('POST', '/ordinateur/code', {})).corps, page = `http://127.0.0.1:${agent.portPage}`;
  await fetch(page + '/lier', { method: 'POST', headers: { 'content-type': 'application/json', origin: page }, body: JSON.stringify({ adresse, code }) });
  await jusqua('relié', async () => (await etat()).ordinateur.vmix?.etat === 'ok');
});
after(async () => { await agent.fermer(); await app.close(); await faux.fermer(); await vmix.fermer(); rmSync(dossier, { recursive: true, force: true }); });

const fichier = (c = {}) => ({ fichier: JSON.stringify({ web: { client_id: 'client-essai', client_secret: 'secret-essai', redirect_uris: [adresse + '/api/youtube/retour'], ...c } }) });
/** Fait le tour complet : demande, accord chez Google, retour. */
async function connecter(cookieRetour?: string) {
  const d = await appel('POST', '/youtube/connexion', {});
  const accord = await fetch(d.corps.url, { redirect: 'manual' }), u = new URL(accord.headers.get('location')!);
  return (await appel('GET', u.pathname.slice(4) + u.search, undefined, cookieRetour ?? d.cookie)).vers.split('google=')[1];
}
const demain = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
const creer = async (c = {}) => {
  const { cles: _, ...r } = REGLAGES, e = await etat();
  const x = await appel('POST', '/lives', { ...r, titre: 'Culte', typeId: e.types[0]!.id, date: demain, heure: '10:00', ...c });
  assert.equal(x.code, 200, JSON.stringify(x.corps));
  return x.corps.id as string;
};
const surYt = async (id: string) => (await etat()).youtube.lives[id];
const video = (l: string | null | undefined) => faux.diffusions.get(l?.split('=')[1] ?? '');

test('heure de l’église convertie en instant réel', () => {
  assert.equal(instant('Africa/Lome', '2026-12-27', '09:30').toISOString(), '2026-12-27T09:30:00.000Z');
  assert.equal(instant('Europe/Paris', '2026-07-05', '09:30').toISOString(), '2026-07-05T07:30:00.000Z');
  assert.equal(instant('Europe/Paris', '2026-10-25', '09:30').toISOString(), '2026-10-25T08:30:00.000Z');
});

test('fichier d’accès Google vérifié', async () => {
  assert.equal((await appel('POST', '/youtube/connexion', {})).code, 409);
  for (const f of ['pas du json', '{"installed":{}}', '{"web":{}}', 'null']) assert.equal((await appel('PUT', '/youtube/acces', { fichier: f })).code, 400, f);
  assert.match((await appel('PUT', '/youtube/acces', fichier({ redirect_uris: ['https://ailleurs.test/x'] }))).corps.erreur, /adresse de retour/);
  assert.equal((await appel('PUT', '/youtube/acces', fichier())).code, 200);
  assert.equal((await appel('GET', '/youtube', undefined, '')).code, 401);
});

test('connexion de la chaîne : refus, mauvais navigateur, puis réussite', async () => {
  faux.refuser = true; assert.equal(await connecter(), 'refus'); faux.refuser = false;
  assert.equal(await connecter('regie-google=autre'), 'expire');
  faux.portee = 'openid'; assert.equal(await connecter(), 'incomplet'); faux.portee = 'https://www.googleapis.com/auth/youtube';
  assert.equal((await etat()).youtube.relie, false);
  assert.equal(await connecter(), 'ok');
  const e = await etat();
  assert.deepEqual([e.youtube.relie, e.youtube.chaine, e.plateformes[0]!.actif], [true, 'Chapelle (essai)', true]);
  // Les secrets ne sortent jamais, et sont chiffrés dans la base.
  const base = app.base.prepare('SELECT valeur FROM regie').all().map((l) => l.valeur).join();
  for (const s of ['secret-essai', 'renouveler"', 'cle-essai']) assert.ok(!base.includes(`:"${s}`) && !JSON.stringify(e).includes('cle-essai'));
});

test('un live prévu est créé, modifié avec son affiche, puis supprimé de YouTube', async () => {
  const id = await creer({ titre: 'Culte <spécial>', visibilite: 'non_repertorie' });
  await jusqua('créé', async () => (await surYt(id))?.lien);
  const v = video((await surYt(id))!.lien)!;
  assert.deepEqual([v.titre, v.visibilite, v.prevu, v.enfants, v.etat], ['Culte ‹spécial›', 'unlisted', demain + 'T10:00:00.000Z', false, 'created']);
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#a00' } }).png().toBuffer(), f = new FormData();
  f.append('affiche', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'a.png');
  const { id: afficheId } = await (await fetch(adresse + '/api/affiches', { method: 'POST', headers: { cookie: chef }, body: f })).json() as { id: string };
  await appel('PATCH', '/lives/' + id, { titre: 'Culte de Noël', visibilite: 'prive', afficheId });
  await jusqua('modifié', () => v.titre === 'Culte de Noël' && v.affiche > 0);
  assert.equal(v.visibilite, 'private');
  assert.equal(faux.diffusions.size, 1);
  await appel('DELETE', '/lives/' + id);
  await jusqua('supprimé', () => faux.diffusions.size === 0);
});

test('affiche refusée : simple avis ; YouTube en panne : nouvel essai ; YouTube décoché : supprimé', async () => {
  faux.pannes.set('POST thumbnails', [403, 'forbidden']); faux.pannes.set('POST liveBroadcasts', [503, 'backendError']);
  const id = await creer();
  await jusqua('erreur dite', async () => (await surYt(id))?.erreur);
  faux.pannes.delete('POST liveBroadcasts');
  await jusqua('créé après la panne', async () => (await surYt(id))?.lien && !(await surYt(id))!.erreur);
  const a = app.base.prepare('SELECT id FROM affiches').get() as { id: string };
  await appel('PATCH', '/lives/' + id, { afficheId: a.id });
  await jusqua('avis', async () => /verify/.test((await surYt(id))?.avis ?? ''));
  faux.pannes.clear();
  await appel('PATCH', '/lives/' + id, { ou: ['fb'] });
  await jusqua('retiré', () => faux.diffusions.size === 0);
  await appel('DELETE', '/lives/' + id);
});

test('live entier : la vidéo attend le public, la fin est confirmée', async () => {
  const id = await creer();
  await jusqua('créé', async () => (await surYt(id))?.lien);
  // Supprimé à la main dans YouTube juste avant le départ : il est recréé.
  faux.diffusions.clear();
  vmix.journal.length = 0;
  assert.equal((await appel('POST', `/lives/${id}/demarrer`)).code, 200);
  assert.deepEqual(vmix.journal.slice(0, 2), ['StreamingSetURL 0,rtmp://essai.invalid/live2', 'StreamingSetKey 0,cle-essai']);
  const [v] = [...faux.diffusions.values()];
  await jusqua('YouTube reçoit', () => v!.etat === 'liveStarting');
  assert.ok(!vmix.journal.some((l) => l.startsWith('Play')));
  await jusqua('vidéo', () => vmix.journal.some((l) => l.startsWith('Play')));
  assert.equal(v!.etat, 'live');
  assert.ok(!JSON.stringify(await etat()).includes('cle-essai') && !readFileSync(join(dossier, 'c', 'live.json'), 'utf8').includes('cle-essai'));
  await jusqua('public', async () => (await etat()).youtube.direct?.etat === 'direct');
  await jusqua('chapelle', async () => (await etat()).direct?.phase === 'direct');
  assert.equal((await appel('DELETE', '/youtube')).code, 409);
  faux.pannes.set('POST liveBroadcasts/transition', [503, 'backendError']);
  assert.equal((await appel('POST', '/direct/arreter')).code, 200);
  await jusqua('fin en attente', async () => (await etat()).youtube.aFinir.length === 1);
  assert.equal(v!.etat, 'live');
  faux.pannes.clear();
  await jusqua('fin confirmée', async () => v!.etat === 'complete' && (await etat()).youtube.aFinir.length === 0);
  assert.ok(faux.diffusions.has(v!.id)); // la rediffusion reste
});

test('perte de contact avec l’ordinateur : YouTube n’est pas terminé', async () => {
  const id = await creer({ intro: false });
  await appel('POST', `/lives/${id}/demarrer`);
  await jusqua('public', async () => (await etat()).youtube.direct?.etat === 'direct');
  const v = [...faux.diffusions.values()].at(-1)!;
  app.base.prepare("DELETE FROM regie WHERE cle = 'direct'").run(); // comme « Retirer ce live de l'écran »
  await jusqua('revenu', async () => (await etat()).direct?.live.id === id);
  assert.equal(v.etat, 'live');
  assert.equal((await appel('POST', '/direct/arreter')).code, 200);
  await jusqua('terminé', () => v.etat === 'complete');
});

test('départ raté puis autre live : seul le bon live est diffusé', async () => {
  const rate = await creer({ titre: 'Raté', intro: false, heure: '06:00' }), bon = await creer({ titre: 'Bon', intro: false, heure: '14:00' });
  await jusqua('créés', async () => (await surYt(rate))?.lien && (await surYt(bon))?.lien);
  const a = video((await surYt(rate))!.lien)!, b = video((await surYt(bon))!.lien)!;
  vmix.enPanne.add(0);
  const deux = await Promise.all([1, 2].map(() => appel('POST', `/lives/${rate}/demarrer`)));
  assert.deepEqual(deux.map((r) => r.code).sort(), [200, 409]); // deux appuis en même temps : un seul départ
  await jusqua('échec du départ', async () => { const e = await etat(); return !e.direct && e.echec && e.lives.some((l) => l.id === rate); }, 15_000);
  assert.equal(a.etat, 'ready');
  vmix.enPanne.clear();
  await appel('POST', `/lives/${bon}/demarrer`);
  await jusqua('public', async () => (await etat()).youtube.direct?.etat === 'direct');
  assert.deepEqual([a.flux, a.etat, b.etat], [null, 'created', 'live']);
  await appel('POST', '/direct/arreter');
  await jusqua('terminé', () => b.etat === 'complete');
  await appel('DELETE', '/lives/' + rate);
  await jusqua('retiré', () => !faux.diffusions.has(a.id));
});

test('live annulé pendant que YouTube se prépare : rien ne part', async () => {
  const avant = faux.diffusions.size, id = await creer({ intro: false, heure: '18:00' });
  await jusqua('créé', async () => (await surYt(id))?.lien);
  vmix.journal.length = 0; faux.lenteur = 150;
  const depart = appel('POST', `/lives/${id}/demarrer`);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await appel('DELETE', '/lives/' + id)).code, 200);
  assert.equal((await depart).code, 404);
  faux.lenteur = 0;
  assert.deepEqual([vmix.journal.length, (await etat()).direct], [0, null]);
  await jusqua('retiré de YouTube', async () => faux.diffusions.size === avant && !(await surYt(id)));
});

test('YouTube refuse : le live ne part pas et vMix n’est pas touché', async () => {
  const id = await creer();
  faux.pannes.set('POST liveBroadcasts', [403, 'liveStreamingNotEnabled']);
  vmix.journal.length = 0;
  const r = await appel('POST', `/lives/${id}/demarrer`);
  assert.equal(r.code, 503);
  assert.match(r.corps.erreur, /pas activée/);
  assert.deepEqual([vmix.journal.length, (await etat()).lives.length], [0, 1]);
  faux.pannes.clear();
});

test('accès retiré chez Google, reconnexion, puis déconnexion', async () => {
  const [l] = (await etat()).lives;
  await appel('PATCH', '/lives/' + l!.id, { titre: 'Bis' });
  await jusqua('créé', async () => (await surYt(l!.id))?.lien);
  faux.revoque = true;
  await appel('PATCH', '/lives/' + l!.id, { titre: 'Ter' });
  await jusqua('perte vue', async () => (await etat()).youtube.perdu);
  assert.match((await appel('POST', `/lives/${l!.id}/demarrer`)).corps.erreur, /reconnecter/);
  assert.equal(await connecter(), 'ok');
  await jusqua('rattrapé', async () => video((await surYt(l!.id))?.lien)?.titre === 'Ter');
  const n = faux.diffusions.size;
  assert.equal((await appel('DELETE', '/youtube')).code, 200);
  const e = await etat();
  assert.deepEqual([faux.diffusions.size, faux.revoque, e.youtube.relie, e.plateformes[0]!.actif, e.lives.length], [n - 1, true, false, false, 1]);
});
