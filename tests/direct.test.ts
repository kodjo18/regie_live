import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { adressePropre, lancerAgent } from '../agent/index.ts';
import { Regie, type Memoire } from '../agent/regie.ts';
import { ClientVmix, lireXml } from '../agent/vmix.ts';
import { FauxVmix } from '../outils/faux-vmix.ts';
import { REGLAGES, type Etat, type Live } from '../partage/modele.ts';
import { construireApp } from '../serveur/app.ts';
import { GOOGLE } from '../serveur/config.ts';
import { fichierCode } from '../serveur/compte.ts';

const live = (c: Partial<Live> = {}): Live => ({ ...REGLAGES, titre: 'Culte', id: crypto.randomUUID(), typeId: null, typeNom: 'Culte', date: '2030-01-01', heure: '09:30', passe: false, mode: 'auto', souci: null, afficheNom: null, ...c });
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function jusqua(quoi: string, f: () => boolean | Promise<boolean>, max = 8000) {
  const fin = Date.now() + max;
  while (!(await f())) { if (Date.now() > fin) assert.fail('Pas arrivé : ' + quoi); await attendre(40); }
}
/** Une régie seule, avec son faux vMix, qui avance vite. */
async function monter(duree = 1200) {
  const faux = new FauxVmix(duree), client = new ClientVmix(await faux.ouvrir());
  const garde = { m: { direct: null, dernier: null } as Memoire }, delais = { depart: 900, groupe: 400, arret: 700, fondu: 200, public: 500 };
  const creer = () => new Regie(client, structuredClone(garde.m), (m) => { garde.m = structuredClone(m); }, delais);
  const x = { faux, regie: creer(), garde, redemarrer: () => { x.regie = creer(); }, fini: false, fermer: async () => { x.fini = true; await faux.fermer(); } };
  void (async () => { while (!x.fini) { await x.regie.tic(); await attendre(40); } })();
  return x;
}
const YT = [{ id: 'yt' as const, sortie: 1 }], DEUX = [...YT, { id: 'fb' as const, sortie: 2 }];
const phase = (x: { regie: Regie }) => x.regie.etat().direct?.phase;

test('lecture du XML de vMix', () => {
  const l = lireXml(`<vmix><version>28.0.0.1</version><inputs><input key="a" number="1" type="Video" title="L&apos;&#233;t&#xe9; &amp; &quot;1 > 0&quot;" state="Running" position="5" duration="10" muted="True" volume="80">x</input>
    <input key="b" number="2" type="Colour" title="Noir" state="Paused" position="0" duration="0"/></inputs><active>2</active><streaming channel2="True">True</streaming></vmix>`);
  assert.equal(l.entrees[0]!.nom, `L'été & "1 > 0"`);
  assert.deepEqual([l.entrees.length, l.entrees[0]!.muet, l.entrees[1]!.audio, l.actif, l.diffuse(1), l.diffuse(2)], [2, true, false, 2, false, true]);
  assert.ok(lireXml('<vmix><streaming>True</streaming></vmix>').diffuse(3));
  assert.throws(() => lireXml('<html>login</html>'));
});

test('vidéo, puis chapelle, dans le bon ordre', async () => {
  const x = await monter();
  await x.regie.executer({ action: 'demarrer', live: live(), sorties: DEUX });
  await jusqua('vidéo', () => phase(x) === 'intro');
  assert.equal(x.regie.etat().direct!.son, 'coupe');
  assert.deepEqual(x.faux.journal, ["Pause Vidéo d'introduction", "LoopOff Vidéo d'introduction", "Restart Vidéo d'introduction", "AudioOn Vidéo d'introduction", 'AudioOff Console audio',
    "CutDirect Vidéo d'introduction", 'StartStreaming 0', 'StartStreaming 1', "Play Vidéo d'introduction"]);
  await jusqua('chapelle', () => phase(x) === 'direct');
  await jusqua('vidéo rangée', () => x.faux.journal.at(-1) === "Pause Vidéo d'introduction");
  assert.deepEqual(x.faux.journal.slice(9), ['AudioOn Console audio', 'Fade Caméra principale', "Pause Vidéo d'introduction"]);
  assert.equal(x.faux.actif, 3);
  const d = x.regie.etat().direct!;
  assert.deepEqual([d.son, d.sorties.map((s) => s.etat), d.depuis !== null], ['active', ['direct', 'direct'], true]);
  const { id } = d.live;
  await x.regie.executer({ action: 'arreter', id });
  assert.equal(x.faux.sorties.size, 0);
  assert.deepEqual(x.regie.etat().dernier, { id, diffuse: true, echec: null });
  await x.fermer();
});

test('sans vidéo, puis diffusion à la fin de la vidéo, puis passage manuel', async () => {
  const x = await monter();
  await x.regie.executer({ action: 'demarrer', live: live({ intro: false, transition: 'direct' }), sorties: YT });
  await jusqua('direct', () => phase(x) === 'direct');
  assert.deepEqual(x.faux.journal, ['AudioOn Console audio', 'CutDirect Caméra principale', 'StartStreaming 0']);
  await x.regie.executer({ action: 'arreter', id: x.regie.etat().direct!.live.id });
  x.faux.journal.length = 0;
  await x.regie.executer({ action: 'demarrer', live: live({ depart: 'fin' }), sorties: YT });
  assert.equal(phase(x), 'intro');
  assert.ok(!x.faux.journal.some((l) => l.startsWith('StartStreaming')));
  assert.equal(x.regie.etat().direct!.depuis, null);
  await attendre(200);
  await x.regie.executer({ action: 'passer', id: x.regie.etat().direct!.live.id });
  assert.equal(phase(x), 'direct');
  assert.ok(x.faux.journal.indexOf('StartStreaming 0') < x.faux.journal.indexOf('Fade Caméra principale'));
  await jusqua('en ligne', () => x.regie.etat().direct!.sorties[0]!.etat === 'direct');
  await x.fermer();
});

test('refus avant de toucher à vMix', async () => {
  const x = await monter(), d = (l: Live) => x.regie.executer({ action: 'demarrer', live: l, sorties: YT });
  await assert.rejects(d(live({ video: 'Inconnue' })), /La vidéo «\u00a0Inconnue\u00a0» n'est pas dans vMix/);
  await assert.rejects(d(live({ image: 'x' })), /image/);
  // Une source renommée dans vMix est retrouvée grâce à son identifiant.
  x.faux.sorties.add(3);
  await assert.rejects(d(live({ image: 'Ancien nom', cles: { image: x.faux.entrees[2]!.cle } })), /diffuse déjà/);
  assert.deepEqual([x.faux.journal.length, x.regie.enCours], [0, false]);
  await x.fermer();
});

test("la diffusion ne part pas : tout est remis en place", async () => {
  const x = await monter(), l = live();
  x.faux.enPanne.add(0);
  await x.regie.executer({ action: 'demarrer', live: l, sorties: YT });
  await jusqua('abandon', () => !x.regie.enCours);
  assert.equal(x.regie.etat().dernier!.diffuse, false);
  assert.match(x.regie.etat().dernier!.echec!, /pas réussi/);
  assert.equal(x.faux.entree('Console audio')!.muet, false);
  await x.fermer();
});

test("une sortie en panne n'arrête pas les autres, et se relance seule", async () => {
  const x = await monter();
  x.faux.enPanne.add(1);
  await x.regie.executer({ action: 'demarrer', live: live({ intro: false }), sorties: DEUX });
  await jusqua('panne signalée', () => x.regie.etat().direct?.sorties[1]!.etat === 'arret');
  assert.equal(x.regie.etat().direct!.sorties[0]!.etat, 'direct');
  x.faux.enPanne.clear(); x.faux.journal.length = 0;
  await x.regie.executer({ action: 'relancer', id: x.regie.etat().direct!.live.id, ou: 'fb' });
  await jusqua('relancée', () => x.regie.etat().direct!.sorties[1]!.etat === 'direct');
  assert.deepEqual(x.faux.journal, ['StartStreaming 1']);
  x.faux.sorties.delete(0);
  await jusqua('coupure vue', () => x.regie.etat().direct!.sorties[0]!.etat === 'arret');
  await x.fermer();
});

test('le programme redémarre pendant la vidéo : le live reprend et passe à la chapelle', async () => {
  const x = await monter(1500);
  await x.regie.executer({ action: 'demarrer', live: live(), sorties: YT });
  await jusqua('vidéo', () => phase(x) === 'intro');
  x.redemarrer();
  await jusqua('chapelle', () => phase(x) === 'direct');
  assert.equal(x.faux.actif, 3);
  assert.equal(x.faux.entree('Console audio')!.muet, false);
  await x.fermer();
});

test("arrêt : jamais annoncé si vMix ne le confirme pas ; vMix fermé compte comme arrêté", async () => {
  const x = await monter();
  await x.regie.executer({ action: 'demarrer', live: live({ intro: false }), sorties: YT });
  await jusqua('direct', () => phase(x) === 'direct');
  const { id } = x.regie.etat().direct!.live, vrai = x.faux.executer.bind(x.faux);
  x.faux.executer = (q) => (q.get('Function') === 'StopStreaming' ? true : vrai(q));
  await assert.rejects(x.regie.executer({ action: 'arreter', id }), /pas confirmé/);
  assert.ok(x.regie.enCours);
  await x.faux.fermer();
  await x.regie.executer({ action: 'arreter', id });
  assert.equal(x.regie.enCours, false);
  await x.fermer();
});

test('adresses acceptées par le programme', () => {
  assert.equal(adressePropre(' regie.exemple.org/x '), 'https://regie.exemple.org');
  assert.equal(adressePropre('192.168.1.5:3000'), 'http://192.168.1.5:3000');
  assert.throws(() => adressePropre('http://regie.exemple.org'), /https/);
  assert.throws(() => adressePropre('http://10.exemple.org'), /https/);
  assert.throws(() => adressePropre(''));
});

// ---- Le tout ensemble : serveur, programme de la chapelle, faux vMix
let app: Awaited<ReturnType<typeof construireApp>>, agent: Awaited<ReturnType<typeof lancerAgent>>, dossier: string, faux: FauxVmix, adresse = '', chef = '', portVmix = 0;
const appel = async (methode: string, url: string, corps?: object, cookie = chef) => {
  const r = await fetch(adresse + '/api' + url, { method: methode, headers: { cookie, ...(corps ? { 'content-type': 'application/json' } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
  return { code: r.status, corps: await r.json() as Record<string, any>, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
};
const etat = async () => (await appel('GET', '/etat')).corps as unknown as Etat;
const page = (u: string, corps: object, entetes = {}) => fetch(`http://127.0.0.1:${agent.portPage}${u}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${agent.portPage}`, ...entetes }, body: JSON.stringify(corps) });
const ouvrirAgent = async () => { agent = await lancerAgent({ donnees: join(dossier, 'chapelle'), portPage: 0, port: portVmix }); };

before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'regie-direct-'));
  app = await construireApp({ port: 0, hote: '127.0.0.1', donnees: join(dossier, 'serveur'), fuseau: 'Africa/Lome', proxy: false, google: GOOGLE });
  adresse = await app.listen({ port: 0, host: '127.0.0.1' });
  await appel('GET', '/session');
  chef = (await appel('POST', '/installation', { code: readFileSync(fichierCode(join(dossier, 'serveur')), 'utf8'), nom: 'Esther', identifiant: 'esther', mdp: 'motdepasse-test' })).cookie;
  faux = new FauxVmix(1500); portVmix = await faux.ouvrir();
  await ouvrirAgent();
});
after(async () => { await agent.fermer(); await app.close(); await faux.fermer(); rmSync(dossier, { recursive: true, force: true }); });

test("relier l'ordinateur avec un code à usage unique", async () => {
  assert.equal((await appel('POST', '/ordinateur/code', {}, '')).code, 401);
  assert.equal((await page('/lier', { adresse, code: '123456' })).status, 400);
  const { code } = (await appel('POST', '/ordinateur/code', {})).corps;
  assert.match(code, /^\d{6}$/);
  assert.equal((await page('/lier', { adresse, code }, { origin: 'https://ailleurs.test' })).status, 403);
  const faussaire = code === '000000' ? '000001' : '000000';
  assert.equal((await appel('POST', '/ordinateur/lier', { code: faussaire, nom: 'x' }, '')).code, 400);
  assert.equal((await page('/lier', { adresse, code: code.slice(0, 3) + ' ' + code.slice(3) })).status, 200);
  assert.equal((await appel('POST', '/ordinateur/lier', { code, nom: 'x' }, '')).code, 400);
  await jusqua('relié', async () => (await etat()).ordinateur.vmix?.etat === 'ok');
  assert.equal((await etat()).ordinateur.vmix!.sources.length, 6);
  assert.ok(!JSON.stringify(await etat()).includes('jeton'));
  // Au bout de cinq erreurs, le code ne vaut plus rien.
  const autre = (await appel('POST', '/ordinateur/code', {})).corps.code as string, tort = autre === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) await appel('POST', '/ordinateur/lier', { code: tort, nom: 'x' }, '');
  assert.equal((await appel('POST', '/ordinateur/lier', { code: autre, nom: 'x' }, '')).code, 400);
});

test('liaison refusée sans bon jeton ou depuis un navigateur', async () => {
  const essayer = (headers: Record<string, string>) => new Promise<string>((r) => {
    const w = new WebSocket(adresse.replace('http', 'ws') + '/api/ordinateur/liaison', { headers });
    w.on('close', (c) => r(String(c))); w.on('error', () => r('erreur'));
  });
  assert.equal(await essayer({ authorization: 'Bearer faux' }), '4001');
  assert.equal(await essayer({ origin: adresse }), 'erreur');
  assert.ok((await etat()).ordinateur.relie);
});

const creer = async (c = {}) => {
  const t = (await etat()).types[0]!, { cles: _, ...r } = REGLAGES;
  const x = await appel('POST', '/lives', { ...r, titre: 'Culte', typeId: t.id, maintenant: true, ...c });
  return x.corps.id as string;
};
test("un live entier, avec coupure d'internet pendant la vidéo", async () => {
  assert.equal((await appel('POST', '/direct/arreter')).code, 409);
  const id = await creer();
  assert.equal((await appel('POST', `/lives/${id}/demarrer`)).code, 200);
  let e = await etat();
  assert.deepEqual([e.direct?.live.id, e.lives.length], [id, 0]);
  assert.equal((await appel('POST', '/ordinateur/code', {})).code, 409);
  await jusqua('vidéo', async () => (await etat()).direct?.phase === 'intro');
  await agent.fermer(); // coupure : le serveur ne voit plus rien
  await jusqua('perdu', async () => !(await etat()).ordinateur.relie);
  assert.ok((await etat()).direct);
  assert.equal((await appel('POST', '/direct/arreter')).code, 503);
  await ouvrirAgent();
  await jusqua('chapelle', async () => (await etat()).direct?.phase === 'direct');
  assert.equal((await appel('POST', '/direct/arreter')).code, 200);
  e = await etat();
  assert.deepEqual([e.direct, e.echec, e.lives.length, faux.sorties.size], [null, null, 0, 0]);
});

test('un live qui ne part pas revient dans les lives prévus', async () => {
  const id = await creer({ video: 'Absente' });
  const r = await appel('POST', `/lives/${id}/demarrer`);
  assert.deepEqual([r.code, (await etat()).lives.length], [409, 1]);
  await appel('PATCH', '/lives/' + id, { intro: false });
  assert.equal((await appel('POST', `/lives/${id}/demarrer`)).code, 200);
  await jusqua('direct', async () => (await etat()).direct?.phase === 'direct');
  // Le serveur oublie le live pendant une coupure : il réapparaît, car il continue vraiment.
  assert.equal((await appel('POST', '/direct/oublier')).code, 409);
  await agent.fermer();
  await jusqua('perdu', async () => !(await etat()).ordinateur.relie);
  assert.equal((await appel('POST', '/direct/oublier')).code, 200);
  assert.equal((await etat()).direct, null);
  await ouvrirAgent();
  await jusqua('revenu', async () => (await etat()).direct?.live.id === id);
  assert.equal((await appel('POST', '/direct/arreter')).code, 200);
});

test('changer le port, puis délier', async () => {
  assert.equal((await appel('PATCH', '/ordinateur', { port: 70000 })).code, 400);
  assert.equal((await appel('PATCH', '/ordinateur', { port: 1 })).code, 200);
  assert.equal((await etat()).ordinateur.vmix!.etat, 'absent');
  await appel('PATCH', '/ordinateur', { port: portVmix });
  assert.equal((await etat()).ordinateur.vmix!.etat, 'ok');
  assert.equal((await appel('DELETE', '/ordinateur')).code, 200);
  assert.deepEqual([(await etat()).ordinateur.lie, (await etat()).ordinateur.relie], [false, false]);
});
