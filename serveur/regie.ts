// Liaison avec l'ordinateur de la chapelle, et suivi du live en cours.
import type { FastifyInstance } from 'fastify';
import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { randomInt } from 'node:crypto';
import { resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import { manques, REFUSE, REMPLACE, type EtatAgent, type Ordre, type VersAgent, type VersServeur } from '../partage/liaison.ts';
import type { EtatRegie, Live, Plan, Plateforme, ReglagePlateforme } from '../partage/modele.ts';
import { lire, Refus } from './app.ts';
import { transaction } from './base.ts';
import type { Coffre } from './coffre.ts';
import { empreinte, Frein, nouveauJeton } from './securite.ts';
import type { YouTube } from './youtube.ts';

const SILENCE = 15_000, CODE_DUREE = 10 * 60_000, REPONSE = 20_000;
interface Lien { nom: string; jeton: string }
type Params = { Params: { id: string } };
const PANNE = "L'ordinateur de la chapelle ne répond pas. Vérifiez qu'il est allumé et relié à internet.";
const VMIX = "vMix ne répond pas. Vérifiez qu'il est ouvert sur l'ordinateur de la chapelle.";
const TIKTOK = 'TikTok ne peut pas encore être lancé. Ajoutez YouTube ou Facebook à ce live.';
const programme = resolve(import.meta.dirname, '../programme/RegieLive.exe');

export class Liaison {
  #app: FastifyInstance;
  #ws: WebSocket | null = null;
  #vuLe = 0;
  #etat: EtatAgent | null = null;
  #n = 0;
  #reponses = new Map<number, (erreur: string | null) => void>();
  #codeUtilise = false;
  #code: { valeur: string; fin: number; essais: number } | null = null;

  /** Fourni par le planificateur. */
  plan: () => Plan | null = () => null;
  #coffre: Coffre;
  #youtube: YouTube;

  constructor(app: FastifyInstance, coffre: Coffre, youtube: YouTube) {
    this.#app = app; this.#coffre = coffre; this.#youtube = youtube;
    youtube.direct = () => this.direct;
    youtube.surPublic = (id) => {
      const s = this.direct?.sorties.find((x) => x.id === 'yt');
      if (s?.attendrePublic && !s.public) void this.#ordonner({ action: 'public', id, ou: 'yt' }).catch(() => {});
    };
    const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
    app.server.on('upgrade', (req: IncomingMessage, prise: Duplex, tete: Buffer) => {
      // Un navigateur envoie toujours son origine : seul le programme de la chapelle peut ouvrir cette liaison.
      if (req.url !== '/api/ordinateur/liaison' || req.headers.origin) return void prise.destroy();
      wss.handleUpgrade(req, prise, tete, (ws) => this.#accueillir(ws, /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''));
    });
    const veille = setInterval(() => { if (this.#ws && Date.now() - this.#vuLe > SILENCE) this.#ws.terminate(); }, 2000);
    app.addHook('preClose', async () => { clearInterval(veille); for (const c of wss.clients) c.terminate(); wss.close(); });
  }
  #valeur<T>(cle: string): T | null {
    return this.#coffre.lire<T>(cle);
  }
  #garder(cle: string, v: unknown) {
    this.#coffre.garder(cle, v);
  }
  get relie() { return !!this.#ws && !!this.#etat && Date.now() - this.#vuLe < SILENCE; }
  get direct() { return this.#valeur<NonNullable<EtatAgent['direct']>>('direct'); }

  vue(): EtatRegie {
    const lien = this.#valeur<Lien>('ordinateur');
    return { ordinateur: { lie: !!lien, relie: this.relie, nom: lien?.nom ?? '', vmix: this.relie ? this.#etat!.vmix : null }, direct: this.direct, echec: this.#valeur<string>('echec'), youtube: this.#youtube.vue(), plan: this.plan() };
  }
  /** Tout ce qui empêcherait ce live de démarrer maintenant. */
  verifier(l: Live, bientot: boolean): string[] {
    const y = this.#youtube.vue(), v = this.relie ? this.#etat!.vmix : null, d = this.direct, r: string[] = [];
    if (d && bientot) r.push(`«\u00a0${d.live.titre}\u00a0» est encore en cours. Le prochain live démarrera quand il sera arrêté.`);
    if (!v) r.push(this.#valeur<Lien>('ordinateur') ? PANNE : "L'ordinateur de la chapelle n'est pas encore relié.");
    else if (v.etat === 'acces') r.push("vMix refuse l'accès à Régie Live.");
    else if (v.etat !== 'ok') r.push(VMIX);
    else {
      r.push(...manques(l, v.sources).map((m) => m.texte));
      if (v.diffuse && !d) r.push('vMix diffuse déjà quelque chose. Arrêtez cette diffusion dans vMix.');
    }
    if (l.ou.every((x) => x === 'tt')) r.push(TIKTOK);
    if (l.ou.includes('yt')) {
      const erreur = y.lives[l.id]?.erreur;
      if (y.perdu) r.push('La chaîne YouTube est à reconnecter.'); else if (y.relie && erreur) r.push(erreur);
    }
    return r;
  }

  // ---- Relier un ordinateur
  nouveauCode() {
    if (this.direct && this.relie) throw new Refus(409, "Un live est en cours. Attendez qu'il soit terminé.");
    this.#code = { valeur: String(randomInt(0, 1_000_000)).padStart(6, '0'), fin: Date.now() + CODE_DUREE, essais: 0 };
    this.#codeUtilise = false;
    return { code: this.#code.valeur, minutes: CODE_DUREE / 60_000 };
  }
  lier(code: string, nom: string) {
    const c = this.#code;
    if (!c || c.fin < Date.now()) throw new Refus(400, "Ce code n'est plus valable. Demandez-en un nouveau dans Régie Live.");
    if (c.valeur !== code) {
      if (++c.essais >= 5) this.#code = null; // un code deviné au hasard ne doit jamais passer
      throw new Refus(400, "Ce code n'est pas le bon. Vérifiez-le dans Régie Live.");
    }
    this.#code = null; this.#codeUtilise = true;
    const jeton = nouveauJeton();
    this.#fermer(REMPLACE);
    this.#garder('ordinateur', { nom, jeton: empreinte(jeton) } satisfies Lien);
    this.#garder('direct', null);
    return { jeton };
  }
  get codeUtilise() { return this.#codeUtilise; }
  delier() {
    if (this.direct && this.relie) throw new Refus(409, "Un live est en cours. Attendez qu'il soit terminé.");
    this.#garder('ordinateur', null); this.#garder('direct', null); this.#fermer(REFUSE);
  }
  #fermer(code: number) { this.#ws?.close(code); this.#oublierPrise(); }
  #oublierPrise() {
    this.#ws = null; this.#etat = null;
    for (const r of this.#reponses.values()) r(PANNE);
    this.#reponses.clear();
  }

  // ---- Échanges
  #accueillir(ws: WebSocket, jeton: string) {
    ws.on('error', () => {});
    if (!jeton || this.#valeur<Lien>('ordinateur')?.jeton !== empreinte(jeton)) return ws.close(REFUSE);
    const ancienne = this.#ws;
    this.#oublierPrise();
    this.#ws = ws; this.#vuLe = Date.now();
    ancienne?.terminate();
    ws.on('close', () => { if (this.#ws === ws) this.#oublierPrise(); });
    ws.on('message', (d) => {
      if (this.#ws !== ws) return;
      this.#vuLe = Date.now();
      try {
        const m = JSON.parse(String(d)) as VersServeur;
        if (m.type === 'etat') { this.#suivre(m.etat); ws.send(JSON.stringify({ type: 'recu' } satisfies VersAgent)); }
        else { this.#reponses.get(m.n)?.(m.erreur); this.#reponses.delete(m.n); }
      } catch (e) { this.#app.log.error(e); }
    });
  }
  /** L'ordinateur de la chapelle sait ce qui se passe vraiment : le serveur s'aligne sur lui. */
  #suivre(etat: EtatAgent) {
    this.#etat = etat;
    const { base } = this.#app, connu = this.direct;
    transaction(base, () => {
      if (connu && connu.live.id !== etat.direct?.live.id) {
        const fin = etat.dernier?.id === connu.live.id ? etat.dernier : { diffuse: connu.depuis !== null, echec: "L'ordinateur de la chapelle a perdu la trace de ce live." };
        this.#clore(connu.live, fin.diffuse, fin.echec);
        // YouTube n'est terminé que si l'arrêt est certain : jamais sur une simple perte de contact.
        if (fin === etat.dernier && fin.diffuse) this.#youtube.finir(connu.live.id);
      }
      if (etat.direct) {
        base.prepare('DELETE FROM lives WHERE id = ?').run(etat.direct.live.id);
        if (connu?.live.id !== etat.direct.live.id) this.#garder('echec', null);
        this.#garder('direct', etat.direct);
      }
    });
  }
  /** Un live diffusé passe dans l'historique ; un live jamais parti revient dans les lives prévus, sans jamais repartir tout seul. */
  #clore(l: Live, diffuse: boolean, echec: string | null) {
    const { base } = this.#app;
    this.#garder('direct', null);
    if (diffuse) base.prepare('INSERT OR IGNORE INTO historique VALUES (?, ?, ?, ?)').run(l.id, l.titre, JSON.stringify(l), new Date().toISOString());
    else {
      const { id, typeId, typeNom, date, heure, passe: _, afficheNom: __, mode: ___, souci: ____, ...reglages } = l;
      const type = typeId && base.prepare('SELECT 1 FROM types WHERE id = ?').get(typeId) ? typeId : null;
      base.prepare("INSERT OR IGNORE INTO lives (id, typeId, typeNom, date, heure, reglages, creeLe, mode) VALUES (?, ?, ?, ?, ?, ?, ?, 'tente')").run(id, type, typeNom, date, heure, JSON.stringify(reglages), new Date().toISOString());
    }
    this.#garder('echec', echec);
  }
  async #ordonner(ordre: Ordre): Promise<void> {
    const ws = this.#ws;
    if (!ws || !this.relie) throw new Refus(503, PANNE);
    const n = ++this.#n;
    const erreur = await new Promise<string | null>((ok) => {
      const t = setTimeout(() => { this.#reponses.delete(n); ok("L'ordinateur de la chapelle n'a pas répondu à temps. Regardez l'état du live avant de réessayer."); }, REPONSE);
      this.#reponses.set(n, (e) => { clearTimeout(t); ok(e); });
      ws.send(JSON.stringify({ type: 'ordre', n, ordre } satisfies VersAgent));
    });
    if (erreur) throw new Refus(409, erreur);
  }

  // ---- Piloter
  #depart = false;
  async demarrer(live: Live, plateformes: ReglagePlateforme[], auto = false) {
    if (this.direct || this.#depart) throw new Refus(409, 'Un live est déjà en cours.');
    if (!this.relie) throw new Refus(503, PANNE);
    const { vmix } = this.#etat!;
    if (vmix.etat !== 'ok') throw new Refus(503, VMIX);
    const manque = manques(live, vmix.sources)[0];
    if (manque) throw new Refus(409, manque.texte);
    // TikTok attend son étape : ses codes changent à chaque live.
    const sorties = plateformes.filter((p) => p.id !== 'tt' && live.ou.includes(p.id)).map(({ id, sortie }) => ({ id, sortie }));
    if (!sorties.length) throw new Refus(409, TIKTOK);
    this.#garder('echec', null);
    this.#depart = true;
    try {
      const flux = sorties.some((s) => s.id === 'yt') ? await this.#youtube.preparer(live) : null;
      // Pendant que YouTube se prépare, quelqu'un a pu annuler ce live, le déplacer ou demander d'attendre.
      const l = this.#app.base.prepare('SELECT mode, date, heure FROM lives WHERE id = ?').get(live.id) as { mode: string; date: string; heure: string } | undefined;
      if (!l) { this.#youtube.annule(live.id); throw new Refus(404, "Ce live n'existe plus."); }
      if (auto && (l.mode !== 'auto' || l.date !== live.date || l.heure !== live.heure)) throw new Refus(409, 'Le démarrage a été repoussé.');
      await this.#ordonner({ action: 'demarrer', live, sorties: sorties.map((s) => (s.id === 'yt' && flux ? { ...s, ...flux } : s)) });
    } finally { this.#depart = false; }
  }
  async #surDirect(ordre: (id: string) => Ordre) {
    const d = this.direct;
    if (!d) throw new Refus(409, "Aucun live n'est en cours.");
    await this.#ordonner(ordre(d.live.id));
  }
  passer() { return this.#surDirect((id) => ({ action: 'passer', id })); }
  arreter() { return this.#surDirect((id) => ({ action: 'arreter', id })); }
  relancer(ou: Plateforme) { return this.#surDirect((id) => ({ action: 'relancer', id, ou })); }
  port(port: number) {
    if (this.direct) throw new Refus(409, "Un live est en cours. Attendez qu'il soit terminé.");
    return this.#ordonner({ action: 'port', port });
  }
  /** Range un live dont l'ordinateur ne répond plus. S'il est encore en cours là-bas, il réapparaîtra à la reconnexion. */
  oublier() {
    const d = this.direct;
    if (d && this.relie) throw new Refus(409, "L'ordinateur de la chapelle répond : arrêtez le live normalement.");
    if (d) transaction(this.#app.base, () => this.#clore(d.live, d.depuis !== null, null));
  }
  oublierEchec() { this.#garder('echec', null); }
}

export function routesRegie(app: FastifyInstance, regie: Liaison, trouverLive: (id: string) => Live, plateformes: () => ReglagePlateforme[]): void {
  const frein = new Frein(20, 10 * 60_000), chef = { config: { responsable: true } };
  app.get('/api/regie', async () => regie.vue());
  app.post<Params>('/api/lives/:id/demarrer', async (req) => { await regie.demarrer(trouverLive(req.params.id), plateformes()); return {}; });
  app.post('/api/direct/passer', async () => { await regie.passer(); return {}; });
  app.post('/api/direct/arreter', async () => { await regie.arreter(); return {}; });
  app.post('/api/direct/oublier', async () => { regie.oublier(); return {}; });
  app.post('/api/direct/relancer', async (req) => { await regie.relancer(lire(z.strictObject({ ou: z.enum(['yt', 'fb', 'tt']) }), req.body).ou); return {}; });
  app.delete('/api/echec', async () => { regie.oublierEchec(); return {}; });

  app.post('/api/ordinateur/code', chef, async () => regie.nouveauCode());
  app.get('/api/ordinateur/code', chef, async () => ({ utilise: regie.codeUtilise }));
  app.delete('/api/ordinateur', chef, async () => { regie.delier(); return {}; });
  app.patch('/api/ordinateur', chef, async (req) => {
    const faux = 'Écrivez un numéro entre 1 et 65535.';
    await regie.port(lire(z.strictObject({ port: z.number(faux).int(faux).min(1, faux).max(65535, faux) }), req.body).port);
    return {};
  });
  app.post('/api/ordinateur/lier', { config: { ouvert: true } }, async (req) => {
    if (frein.bloque(req.ip)) throw new Refus(429, "Trop d'essais. Attendez 10 minutes, puis réessayez.");
    frein.echec(req.ip);
    const d = lire(z.strictObject({ code: z.string().max(20), nom: z.string().trim().max(100) }), req.body);
    const r = regie.lier(d.code, d.nom || 'Ordinateur de la chapelle');
    frein.oublier(req.ip);
    return r;
  });
  app.get('/api/ordinateur/programme', chef, async (_, rep) => {
    if (!existsSync(programme)) throw new Refus(404, "Le programme n'a pas encore été préparé sur le serveur.");
    return rep.header('content-disposition', 'attachment; filename="RegieLive.exe"').header('content-length', statSync(programme).size)
      .type('application/octet-stream').send(createReadStream(programme));
  });
}
