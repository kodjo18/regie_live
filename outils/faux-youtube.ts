// Faux Google et faux YouTube, pour essayer Régie Live sans toucher à une vraie chaîne.
import { createServer, type Server } from 'node:http';
import { parseArgs } from 'node:util';
import { FauxVmix } from './faux-vmix.ts';

interface Diffusion { id: string; titre: string; description: string; prevu: string; visibilite: string; enfants: boolean; etat: string; flux: string | null; affiche: number; depuis: number }
class Erreur extends Error { code: number; raison: string; constructor(code: number, raison: string) { super(raison); this.code = code; this.raison = raison; } }

export class FauxYouTube {
  diffusions = new Map<string, Diffusion>();
  chaine = { id: 'UC-essai', nom: 'Chapelle (essai)' };
  appels: string[] = [];
  /** Panne à simuler : raison renvoyée pour les appels qui commencent par ce texte. */
  pannes = new Map<string, [number, string]>();
  /** Temps de réponse, en millisecondes. */
  lenteur = 0;
  revoque = false;
  refuser = false;
  portee = 'https://www.googleapis.com/auth/youtube';
  /** Délai avant que le public voie le live. */
  delai = 600;
  /** Vrai si vMix envoie la clé donnée. */
  recoit: (cle: string) => boolean = () => false;
  #flux = false;
  #n = 0;
  #defis = new Map<string, string>();
  serveur: Server | null = null;
  adresse = '';

  #avancer() {
    const actif = this.recoit('cle-essai');
    for (const d of this.diffusions.values()) {
      if (d.etat === 'ready' && d.flux && actif) { d.etat = 'liveStarting'; d.depuis = Date.now(); }
      if (d.etat === 'liveStarting' && Date.now() - d.depuis > this.delai) d.etat = 'live';
    }
    return actif;
  }
  #ressource(d: Diffusion) {
    return { id: d.id, snippet: { title: d.titre, description: d.description, scheduledStartTime: d.prevu, channelId: this.chaine.id }, status: { lifeCycleStatus: d.etat, privacyStatus: d.visibilite, selfDeclaredMadeForKids: d.enfants }, contentDetails: { boundStreamId: d.flux } };
  }
  #trouver(id: string | null) { const d = this.diffusions.get(id ?? ''); if (!d) throw new Erreur(404, 'liveBroadcastNotFound'); return d; }
  #api(methode: string, chemin: string, q: URLSearchParams, corps: any, brut: Buffer): unknown {
    const cle = `${methode} ${chemin}`, actif = this.#avancer();
    if (!(methode === 'GET' && chemin.startsWith('live'))) this.appels.push(cle);
    for (const [debut, [code, raison]] of this.pannes) if (cle.startsWith(debut)) throw new Erreur(code, raison);
    switch (cle) {
      case 'GET channels': return { items: this.chaine.id ? [{ id: this.chaine.id, snippet: { title: this.chaine.nom } }] : [] };
      case 'GET liveStreams': return { items: this.#flux ? [this.#leFlux(actif)] : [] };
      case 'POST liveStreams': this.#flux = true; return this.#leFlux(actif);
      case 'GET liveBroadcasts': return { items: (q.get('id') ?? '').split(',').flatMap((id) => this.diffusions.get(id) ?? []).map((d) => this.#ressource(d)) };
      case 'POST liveBroadcasts': {
        if (Date.parse(corps.snippet.scheduledStartTime) < Date.now()) throw new Erreur(400, 'invalidScheduledStartTime');
        const d: Diffusion = { id: 'video' + ++this.#n, titre: corps.snippet.title, description: corps.snippet.description, prevu: corps.snippet.scheduledStartTime, visibilite: corps.status.privacyStatus, enfants: corps.status.selfDeclaredMadeForKids, etat: 'created', flux: null, affiche: 0, depuis: 0 };
        this.diffusions.set(d.id, d); return this.#ressource(d);
      }
      case 'PUT liveBroadcasts': {
        const d = this.#trouver(corps.id);
        Object.assign(d, { titre: corps.snippet.title, description: corps.snippet.description, prevu: corps.snippet.scheduledStartTime, visibilite: corps.status.privacyStatus });
        return this.#ressource(d);
      }
      case 'DELETE liveBroadcasts': this.#trouver(q.get('id')); this.diffusions.delete(q.get('id')!); return null;
      case 'POST liveBroadcasts/bind': { const d = this.#trouver(q.get('id')); d.flux = q.get('streamId'); if (['created', 'ready'].includes(d.etat)) d.etat = d.flux ? 'ready' : 'created'; return this.#ressource(d); }
      case 'POST liveBroadcasts/transition': {
        const d = this.#trouver(q.get('id')), vers = q.get('broadcastStatus')!;
        if (d.etat === vers) throw new Erreur(403, 'redundantTransition');
        if (vers === 'complete' ? d.etat !== 'live' : d.etat !== 'ready') throw new Erreur(403, 'invalidTransition');
        if (vers === 'live' && !actif) throw new Erreur(403, 'errorStreamInactive');
        d.etat = vers; return this.#ressource(d);
      }
      case 'POST thumbnails/set': this.#trouver(q.get('videoId')).affiche = brut.length; return {};
    }
    throw new Erreur(404, 'notFound');
  }
  #leFlux(actif: boolean) {
    return { id: 'flux1', cdn: { ingestionInfo: { streamName: 'cle-essai', ingestionAddress: 'rtmp://essai.invalid/live2' } }, status: { streamStatus: actif ? 'active' : 'ready', healthStatus: { status: actif ? 'good' : 'noData' } } };
  }
  ouvrir(port = 0): Promise<string> {
    this.serveur = createServer(async (req, rep) => {
      const morceaux: Buffer[] = []; for await (const m of req) morceaux.push(m as Buffer);
      if (this.lenteur) await new Promise((r) => setTimeout(r, this.lenteur));
      const brut = Buffer.concat(morceaux), u = new URL(req.url!, 'http://x'), q = u.searchParams;
      const dire = (code: number, d: unknown) => (d === null ? rep.writeHead(204).end() : rep.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(d)));
      if (u.pathname === '/accord') {
        const r = new URL(q.get('redirect_uri')!), code = 'code' + ++this.#n;
        this.#defis.set(code, q.get('code_challenge')!);
        r.searchParams.set('state', q.get('state')!);
        if (this.refuser) r.searchParams.set('error', 'access_denied'); else r.searchParams.set('code', code);
        return rep.writeHead(302, { location: r.href }).end();
      }
      if (u.pathname === '/revoke') { this.revoque = true; return dire(200, {}); }
      if (u.pathname === '/token') {
        const f = new URLSearchParams(brut.toString());
        if (f.get('grant_type') === 'authorization_code') {
          const d = this.#defis.get(f.get('code') ?? ''), h = Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(f.get('code_verifier') ?? ''))).toString('base64url');
          if (!d || d !== h) return dire(400, { error: 'invalid_grant' });
          this.revoque = false;
          return dire(200, { access_token: 'acces', expires_in: 3600, refresh_token: 'renouveler', scope: this.portee });
        }
        return this.revoque ? dire(400, { error: 'invalid_grant' }) : dire(200, { access_token: 'acces', expires_in: 3600 });
      }
      const m = /^\/(?:upload\/)?youtube\/v3\/(.+)$/.exec(u.pathname);
      if (!m) return dire(404, {});
      if (this.revoque || req.headers.authorization !== 'Bearer acces') return dire(401, { error: { code: 401, errors: [{ reason: 'authError' }] } });
      try { dire(200, this.#api(req.method!, m[1]!, q, req.headers['content-type']?.includes('json') && brut.length ? JSON.parse(brut.toString()) : null, brut)); }
      catch (e) { if (e instanceof Erreur) dire(e.code, { error: { code: e.code, errors: [{ reason: e.raison }] } }); else throw e; }
    });
    return new Promise((r) => this.serveur!.listen(port, '127.0.0.1', () => r((this.adresse = `http://127.0.0.1:${(this.serveur!.address() as { port: number }).port}`))));
  }
  fermer() { return new Promise<void>((r) => { this.serveur?.closeAllConnections(); this.serveur?.close(() => r()); }); }
}
/** YouTube reçoit l'image quand le faux vMix envoie la bonne clé. */
export const brancher = (yt: FauxYouTube, vmix: FauxVmix) => { yt.recoit = (cle) => [...vmix.sorties].some((n) => vmix.cles.get(n) === cle); };

if (import.meta.main) {
  const { values } = parseArgs({ options: { vmix: { type: 'string', default: '8090' }, youtube: { type: 'string', default: '8091' }, duree: { type: 'string', default: '30' } } });
  const v = new FauxVmix(Number(values.duree) * 1000), y = new FauxYouTube();
  y.delai = 4000; brancher(y, v);
  await v.ouvrir(Number(values.vmix));
  console.log(`Faux vMix sur le port ${values.vmix}, faux YouTube sur ${await y.ouvrir(Number(values.youtube))}.`);
}
