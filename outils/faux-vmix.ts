// Faux vMix, pour essayer Régie Live sans toucher au vrai. Il imite seulement les commandes utilisées.
import { createServer, type Server } from 'node:http';
import { parseArgs } from 'node:util';

interface Entree { cle: string; nom: string; type: string; duree: number; audio: boolean; muet: boolean; position: number; joue: boolean; vu: number }
const echapper = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const maj = (b: boolean) => (b ? 'True' : 'False');

export class FauxVmix {
  entrees: Entree[];
  actif = 4;
  apercu = 3;
  sorties = new Set<number>();
  journal: string[] = [];
  /** Clé d'envoi reçue pour chaque sortie. */
  cles = new Map<number, string>();
  /** Sorties qui refusent de partir, pour essayer les pannes. */
  enPanne = new Set<number>();
  /** Anciennes versions : un seul état pour toutes les sorties. */
  ancien = false;
  bloque = false;
  serveur: Server | null = null;

  constructor(dureeVideo = 30_000) {
    const e = (n: number, nom: string, type: string, duree = 0, audio = false): Entree =>
      ({ cle: `00000000-0000-4000-8000-00000000000${n}`, nom, type, duree, audio, muet: false, position: 0, joue: false, vu: 0 });
    this.entrees = [e(1, "Vidéo d'introduction", 'Video', dureeVideo, true), e(2, 'Compte à rebours', 'Video', dureeVideo * 2, true), e(3, 'Caméra principale', 'Capture'),
      e(4, 'Caméra de côté', 'Capture'), e(5, 'Console audio', 'Audio', 0, true), e(6, 'Logo & adresse', 'Image')];
  }
  #avancer() {
    const t = Date.now();
    for (const e of this.entrees) if (e.joue) {
      e.position = Math.min(e.duree, e.position + t - e.vu); e.vu = t;
      if (e.position >= e.duree) e.joue = false;
    }
  }
  entree(v: string) { return this.entrees.find((e, i) => e.cle === v || String(i + 1) === v || e.nom === v); }
  xml(): string {
    this.#avancer();
    const canaux = this.ancien ? '' : [...this.sorties].sort().map((n) => ` channel${n + 1}="True"`).join('');
    return `<vmix><version>28.0.0.39</version><edition>4K</edition><inputs>${this.entrees.map((e, i) =>
      `<input key="${e.cle}" number="${i + 1}" type="${e.type}" title="${echapper(e.nom)}" shortTitle="${echapper(e.nom)}" state="${e.joue ? 'Running' : e.duree && e.position >= e.duree ? 'Completed' : 'Paused'}" position="${Math.round(e.position)}" duration="${e.duree}" loop="False"${e.audio ? ` muted="${maj(e.muet)}" volume="100"` : ''}>${echapper(e.nom)}</input>`).join('')
    }</inputs><overlays><overlay number="1" /></overlays><preview>${this.apercu}</preview><active>${this.actif}</active><fadeToBlack>False</fadeToBlack><recording>False</recording><streaming${canaux}>${maj(this.sorties.size > 0)}</streaming></vmix>`;
  }
  /** Renvoie faux si vMix répondrait par une erreur. */
  executer(q: URLSearchParams): boolean {
    this.#avancer();
    const f = q.get('Function')!, v = q.get('Value') ?? '', e = this.entree(q.get('Input') ?? '');
    this.journal.push([f, e?.nom ?? v].filter(Boolean).join(' '));
    const sorties = v === '' ? [0, 1, 2, 3, 4] : [Number(v)];
    if (f === 'StartStreaming') { for (const n of sorties) if (!this.enPanne.has(n)) setTimeout(() => this.sorties.add(n), 150); return true; }
    if (f === 'StopStreaming') { for (const n of sorties) this.sorties.delete(n); return true; }
    if (f === 'StreamingSetURL') return true;
    if (f === 'StreamingSetKey') { this.cles.set(Number(v.split(',')[0]), v.slice(v.indexOf(',') + 1)); return true; }
    if (!e) return false;
    switch (f) {
      case 'Play': e.joue = true; e.vu = Date.now(); break;
      case 'Pause': e.joue = false; break;
      case 'Restart': e.position = 0; break;
      case 'AudioOn': e.muet = false; break;
      case 'AudioOff': e.muet = true; break;
      case 'LoopOff': break;
      case 'Fade': case 'CutDirect': if (f === 'Fade') this.apercu = this.actif; this.actif = this.entrees.indexOf(e) + 1; break;
      default: return false;
    }
    return true;
  }
  ouvrir(port = 0): Promise<number> {
    this.serveur = createServer((req, rep) => {
      const u = new URL(req.url!, 'http://x');
      if (this.bloque) return;
      if (u.pathname.toLowerCase().replace(/\/$/, '') !== '/api') return rep.writeHead(404).end();
      if (!u.searchParams.has('Function')) return rep.writeHead(200, { 'content-type': 'text/xml; charset=utf-8' }).end(this.xml());
      const ok = this.executer(u.searchParams);
      rep.writeHead(ok ? 200 : 500).end(ok ? 'Function completed successfully.' : 'Error');
    });
    return new Promise((r, ko) => this.serveur!.once('error', ko).listen(port, '127.0.0.1', () => r((this.serveur!.address() as { port: number }).port)));
  }
  fermer(): Promise<void> {
    const s = this.serveur; this.serveur = null; this.sorties.clear();
    return new Promise((r) => { if (!s) return r(); s.close(() => r()); s.closeAllConnections(); });
  }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '8090' }, duree: { type: 'string', default: '30' } } });
  const v = new FauxVmix(Number(values.duree) * 1000), pousser = v.journal.push.bind(v.journal);
  v.journal.push = (...l) => { console.log(new Date().toLocaleTimeString('fr-FR'), ...l); return pousser(...l); };
  console.log(`Faux vMix prêt sur le port ${await v.ouvrir(Number(values.port))}.`);
}
