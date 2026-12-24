// Programme de l'ordinateur de la chapelle : relie vMix à Régie Live.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { isIPv4 } from 'node:net';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { isSea } from 'node:sea';
import { parseArgs } from 'node:util';
import { Liaison } from './liaison.ts';
import { PAGE } from './page.ts';
import { Regie, type Memoire, type Delais } from './regie.ts';
import { ClientVmix } from './vmix.ts';

interface Reglage { adresse: string; jeton: string; port: number }
class Refus extends Error {}

export interface Options { donnees: string; portPage: number; port?: number; adresse?: string; demarrage?: string | null; delais?: Partial<Delais> }

/** L'adresse doit être chiffrée, sauf sur cet ordinateur ou sur le réseau local. */
export function adressePropre(saisie: string): string {
  const s = saisie.trim(), brute = /^https?:\/\//i.test(s) ? s : (/^(localhost|[\d.]+)(:|\/|$)/i.test(s) ? 'http://' : 'https://') + s;
  if (!s || !URL.canParse(brute)) throw new Refus("Cette adresse n'est pas correcte. Recopiez-la telle qu'elle est affichée dans Régie Live.");
  const u = new URL(brute), local = u.hostname === 'localhost' || (isIPv4(u.hostname) && /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(u.hostname));
  if (u.protocol === 'http:' && !local) throw new Refus('Cette adresse doit commencer par https://');
  return u.origin;
}

export async function lancerAgent(o: Options) {
  mkdirSync(o.donnees, { recursive: true });
  const chemin = (n: string) => join(o.donnees, n);
  const lire = <T>(n: string, defaut: T): T => { try { return { ...defaut, ...JSON.parse(readFileSync(chemin(n), 'utf8')) as T }; } catch { return defaut; } };
  // Écrit à côté puis renommé : une coupure de courant ne laisse pas un fichier à moitié écrit.
  const ecrire = (n: string, v: unknown) => { writeFileSync(chemin(n + '.tmp'), JSON.stringify(v), { mode: 0o600 }); renameSync(chemin(n + '.tmp'), chemin(n)); };

  let reglage = lire<Reglage>('reglages.json', { adresse: '', jeton: '', port: o.port ?? 8088 });
  const vmix = new ClientVmix(reglage.port);
  const regie = new Regie(vmix, lire<Memoire>('live.json', { direct: null, dernier: null }), (m) => ecrire('live.json', m), o.delais);
  let liaison: Liaison | null = null;
  const relier = () => {
    liaison?.fermer();
    liaison = reglage.jeton ? new Liaison(regie, reglage.adresse, reglage.jeton, () => { reglage = { ...reglage, jeton: '' }; ecrire('reglages.json', reglage); }) : null;
  };

  const corps = async (req: IncomingMessage) => {
    let t = '';
    for await (const m of req) { t += m; if (t.length > 5000) throw new Refus('Demande refusée.'); }
    return JSON.parse(t) as Record<string, unknown>;
  };
  const page = createServer((req, rep) => void (async () => {
    const dire = (code: number, d: unknown) => rep.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(d));
    // Un site web ouvert sur cet ordinateur ne doit pas pouvoir commander le programme.
    const hote = req.headers.host ?? '', origine = req.headers.origin;
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(hote) || (req.method === 'POST' && (origine !== 'http://' + hote || !req.headers['content-type']?.startsWith('application/json')))) return dire(403, { erreur: 'Demande refusée.' });
    try {
      if (req.method === 'GET' && req.url === '/') return rep.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY' }).end(PAGE);
      if (req.method === 'GET' && req.url === '/etat') {
        return dire(200, { programme: 'regie-live', lie: !!reglage.jeton, adresse: reglage.adresse || (o.adresse ?? ''), liaison: liaison?.etat ?? null, vmix: regie.etat().vmix.etat, port: vmix.port, enCours: regie.enCours, auto: o.demarrage ? existsSync(o.demarrage) : null });
      }
      if (req.method === 'POST' && req.url === '/lier') {
        if (regie.enCours) throw new Refus("Un live est en cours. Attendez qu'il soit terminé.");
        const d = await corps(req), adresse = adressePropre(String(d.adresse ?? '')), code = String(d.code ?? '').replace(/\D/g, '');
        if (code.length !== 6) throw new Refus('Le code a 6 chiffres. Vérifiez-le dans Régie Live.');
        let r: Response, j: { jeton?: string; erreur?: string };
        try {
          r = await fetch(adresse + '/api/ordinateur/lier', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, nom: hostname() }), signal: AbortSignal.timeout(15_000) });
          j = await r.json() as typeof j;
        } catch { throw new Refus("Régie Live ne répond pas à cette adresse. Vérifiez l'adresse et la connexion internet."); }
        if (!r.ok || !j.jeton) throw new Refus(j.erreur ?? "Régie Live n'a pas accepté ce code.");
        reglage = { ...reglage, adresse, jeton: j.jeton };
        ecrire('reglages.json', reglage); relier();
        return dire(200, {});
      }
      if (req.method === 'POST' && req.url === '/auto' && o.demarrage) {
        if ((await corps(req)).oui) writeFileSync(o.demarrage, `@chcp 65001 >nul\r\n@start "" /min "${process.execPath}" --discret\r\n`);
        else rmSync(o.demarrage, { force: true });
        return dire(200, {});
      }
      return dire(404, { erreur: 'Introuvable.' });
    } catch (e) {
      if (!(e instanceof Refus)) console.error(e);
      return dire(400, { erreur: e instanceof Refus ? e.message : 'Un problème est survenu. Réessayez.' });
    }
  })());
  const portPage = await new Promise<number>((ok, ko) => page.once('error', ko).listen(o.portPage, '127.0.0.1', () => ok((page.address() as { port: number }).port)));

  relier();
  let fini = false, minuterie: NodeJS.Timeout | undefined;
  const boucle = async () => {
    await regie.tic().catch((e: unknown) => console.error(e));
    if (vmix.port !== reglage.port) { reglage = { ...reglage, port: vmix.port }; ecrire('reglages.json', reglage); }
    liaison?.envoyer();
    if (!fini) minuterie = setTimeout(boucle, regie.rythme);
  };
  void boucle();
  return { portPage, regie, fermer: async () => { fini = true; clearTimeout(minuterie); liaison?.fermer(); page.closeAllConnections(); await new Promise((r) => page.close(r)); } };
}

const ouvrirPage = (port: number) => {
  if (process.platform === 'win32') execFile('explorer.exe', [`http://127.0.0.1:${port}/`], () => {});
  else console.log(`Ouvrez http://127.0.0.1:${port}/`);
};
async function principal() {
  const { values: v } = parseArgs({ options: { donnees: { type: 'string' }, 'port-page': { type: 'string' }, 'port-vmix': { type: 'string' }, adresse: { type: 'string' }, discret: { type: 'boolean' } } });
  const portPage = Number(v['port-page'] ?? 8787), base = process.env.APPDATA ?? join(homedir(), '.config');
  try {
    await lancerAgent({
      donnees: v.donnees ?? join(base, 'RegieLive'), portPage,
      ...(v['port-vmix'] ? { port: Number(v['port-vmix']) } : {}), ...(v.adresse ? { adresse: v.adresse } : {}),
      demarrage: isSea() && process.platform === 'win32' ? join(base, 'Microsoft/Windows/Start Menu/Programs/Startup/Regie Live.cmd') : null,
    });
    console.log(`Régie Live, ordinateur de la chapelle. Laissez cette fenêtre ouverte.\nPage de réglage : http://127.0.0.1:${portPage}/`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
    console.log('Régie Live est déjà ouvert sur cet ordinateur.'); // une deuxième ouverture montre simplement la page
  }
  if (!v.discret) ouvrirPage(portPage);
}
if (isSea() || import.meta.main) void principal();
