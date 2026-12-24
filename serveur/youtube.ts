// Les lives de Régie Live sur la chaîne YouTube : création, affiche, départ, suivi et fin.
import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import type { Direct } from '../partage/liaison.ts';
import type { Live, YouTubeDirect, YouTubeVue } from '../partage/modele.ts';
import { lire, Refus } from './app.ts';
import type { Coffre } from './coffre.ts';
import { ErreurYouTube, Google, PORTEE } from './google.ts';
import { instant } from './horloge.ts';

interface Compte { renouveler: string; chaineId: string; chaine: string; perdu: boolean; avis: string | null; /** Dernier live relié à l'adresse d'envoi */ lie?: string; flux: { id: string; adresse: string; cle: string } | null }
interface Ligne { liveId: string; titre: string; videoId: string | null; envoye: string | null; affiche: string | null; erreur: string | null; avis: string | null; etat: 'prevu' | 'aFinir' | 'aSupprimer'; essais: number; prochain: number }
const VISIBILITE = { public: 'public', non_repertorie: 'unlisted', prive: 'private' } as const;
const COOKIE_GOOGLE = 'regie-google', RETOUR = '/api/youtube/retour';
const lien = (id: string) => 'https://www.youtube.com/watch?v=' + id;
/** YouTube refuse les signes < et >. */
const propre = (t: string) => t.replace(/</g, '‹').replace(/>/g, '›');
const absent = (e: unknown) => e instanceof ErreurYouTube && (e.code === 404 || /NotFound$/.test(e.raison));

export class YouTube {
  #app: FastifyInstance;
  #coffre: Coffre;
  #google: Google;
  #encours: Promise<void> | null = null;
  #encore = false;
  #suivi: (YouTubeDirect & { id: string; recuLe: number; muetLe: number }) | null = null;
  #minuterie: NodeJS.Timeout | undefined;
  #fini = false;
  /** Fournis par le reste du serveur. */
  lives: () => Live[] = () => [];
  direct: () => Direct | null = () => null;
  surPublic: (id: string) => void = () => {};

  constructor(app: FastifyInstance, coffre: Coffre) {
    this.#app = app; this.#coffre = coffre;
    this.#google = new Google(coffre, app.reglage.google);
    this.#google.surPerte = () => { const c = this.#compte; if (c && !c.perdu) this.#coffre.garder('youtube', { ...c, perdu: true }); };
    const regulier = setInterval(() => this.synchroniser(), app.reglage.google.rythme * 5);
    const suivre = async () => {
      await this.#suivre().catch((e: unknown) => { if (!(e instanceof ErreurYouTube)) app.log.error(e); });
      const presse = this.direct() && this.#suivi?.etat !== 'direct';
      if (!this.#fini) this.#minuterie = setTimeout(suivre, presse ? app.reglage.google.rythme / 3 : app.reglage.google.rythme);
    };
    app.addHook('onReady', async () => { this.synchroniser(); void suivre(); });
    app.addHook('preClose', async () => { this.#fini = true; clearInterval(regulier); clearTimeout(this.#minuterie); await this.#encours; });
  }
  get #compte() { return this.#coffre.lire<Compte>('youtube'); }
  get relie() { const c = this.#compte; return !!c && !c.perdu; }
  #ligne(id: string) { return this.#app.base.prepare('SELECT * FROM youtube WHERE liveId = ?').get(id) as unknown as Ligne | undefined; }
  #lignes() { return this.#app.base.prepare('SELECT * FROM youtube').all() as unknown as Ligne[]; }
  #noter(id: string, c: Partial<Ligne>) {
    const n = { liveId: id, titre: '', videoId: null, envoye: null, affiche: null, erreur: null, avis: null, etat: 'prevu', essais: 0, prochain: 0, ...this.#ligne(id), ...c } as Ligne;
    this.#app.base.prepare('INSERT OR REPLACE INTO youtube VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(n.liveId, n.titre, n.videoId, n.envoye, n.affiche, n.erreur, n.avis, n.etat, n.essais, n.prochain);
    return n;
  }
  #retirer(id: string) { this.#app.base.prepare('DELETE FROM youtube WHERE liveId = ?').run(id); }

  vue(): YouTubeVue {
    const c = this.#compte, d = this.direct(), l = this.#lignes(), s = this.#suivi;
    return {
      relie: !!c, perdu: !!c?.perdu, chaine: c?.chaine ?? '', avis: c?.avis ?? null,
      direct: d && s?.id === d.live.id ? { etat: s.etat, recoit: s.recoit, muet: s.muet, sante: s.sante, lien: s.lien } : null,
      aFinir: l.filter((x) => x.etat === 'aFinir' && x.videoId).map((x) => ({ titre: x.titre, lien: lien(x.videoId!) })),
      lives: Object.fromEntries(l.filter((x) => x.etat === 'prevu').map((x) => [x.liveId, { lien: x.videoId && lien(x.videoId), erreur: x.erreur, avis: x.avis }])),
    };
  }

  // ---- Lives prévus
  /** Met YouTube en accord avec les lives prévus, sans bloquer la personne qui vient d'enregistrer. */
  synchroniser(): void {
    if (this.#fini) return;
    if (this.#encours) { this.#encore = true; return; }
    this.#encours = this.#tout().catch((e) => this.#app.log.error(e)).finally(() => {
      this.#encours = null;
      if (this.#encore) { this.#encore = false; this.synchroniser(); }
    });
  }
  async #tout() {
    if (!this.relie) return;
    const enDirect = this.direct()?.live.id;
    for (const l of this.#lignes()) {
      if (l.prochain > Date.now()) continue;
      if (l.etat === 'aFinir') await this.#essayer(l.liveId, () => this.#terminer(l));
      else if (l.etat === 'aSupprimer') await this.#essayer(l.liveId, () => this.#supprimer(l));
    }
    for (const live of this.lives()) {
      if (live.id === enDirect || live.passe || this.#fini) continue;
      const l = this.#ligne(live.id);
      if (l && (l.etat !== 'prevu' || l.prochain > Date.now())) continue;
      if (live.ou.includes('yt')) await this.#essayer(live.id, async () => { await this.#envoyer(live); });
      else if (l) { this.#noter(live.id, { etat: 'aSupprimer', titre: live.titre }); await this.#essayer(live.id, () => this.#supprimer(l)); }
    }
  }
  async #essayer(id: string, action: () => Promise<void>) {
    try { await action(); if (this.#ligne(id)) this.#noter(id, { erreur: null, essais: 0, prochain: 0 }); }
    catch (e) {
      if (!(e instanceof ErreurYouTube)) throw e;
      const n = (this.#ligne(id)?.essais ?? 0) + 1;
      this.#noter(id, { erreur: e.message, essais: n, prochain: Date.now() + Math.min(this.#app.reglage.google.rythme * 2 ** n, 3_600_000) });
    }
  }
  /** Un changement fait par une personne mérite un nouvel essai tout de suite. */
  change(id: string) { if (this.#ligne(id)) this.#noter(id, { prochain: 0, essais: 0 }); this.synchroniser(); }
  annule(id: string) {
    const l = this.#ligne(id);
    if (l?.videoId) this.#noter(id, { etat: 'aSupprimer', prochain: 0 }); else if (l) this.#retirer(id);
    this.synchroniser();
  }
  finir(id: string) { if (this.#ligne(id)?.videoId) { this.#noter(id, { etat: 'aFinir', prochain: 0, essais: 0 }); this.synchroniser(); } }

  async #envoyer(live: Live): Promise<string> {
    const debut = instant(this.#app.reglage.fuseau, live.date, live.heure);
    const contenu = JSON.stringify([live.titre, live.description, live.visibilite, live.date, live.heure]);
    let l = this.#ligne(live.id) ?? this.#noter(live.id, { titre: live.titre });
    if (l.videoId && l.envoye === contenu) return (await this.#affiche(live, l)).videoId!;
    // YouTube n'accepte qu'une heure à venir.
    const snippet = { title: propre(live.titre), description: propre(live.description), scheduledStartTime: new Date(Math.max(debut.getTime(), Date.now() + 60_000)).toISOString() };
    const status = { privacyStatus: VISIBILITE[live.visibilite] };
    if (l.videoId) {
      try { await this.#google.appeler('PUT', 'liveBroadcasts', { part: 'id,snippet,status' }, { id: l.videoId, snippet, status }); }
      catch (e) {
        if (!absent(e)) throw e;
        l = this.#noter(live.id, { videoId: null, affiche: null }); // supprimé à la main dans YouTube : on le recrée
      }
    }
    if (!l.videoId) {
      const enfants = !!(this.#app.base.prepare("SELECT enfants FROM plateformes WHERE id = 'yt'").get() as { enfants: number }).enfants;
      const r = await this.#google.appeler<{ id: string }>('POST', 'liveBroadcasts', { part: 'id,snippet,status,contentDetails' }, {
        snippet, status: { ...status, selfDeclaredMadeForKids: enfants },
        // Le public voit le live dès que YouTube reçoit l'image. Une coupure ne le termine pas : seul « Arrêter » le fait.
        contentDetails: { enableAutoStart: true, enableAutoStop: false, monitorStream: { enableMonitorStream: false } },
      });
      l = this.#noter(live.id, { videoId: r.id });
    }
    l = this.#noter(live.id, { envoye: contenu, titre: live.titre });
    return (await this.#affiche(live, l)).videoId!;
  }
  /** L'affiche n'empêche jamais un live : un échec devient un simple avis. */
  async #affiche(live: Live, l: Ligne): Promise<Ligne> {
    const voulue = live.afficheId ? live.afficheId + live.cadre : null;
    if (voulue === l.affiche) return l;
    if (!voulue) return this.#noter(live.id, { affiche: null, avis: "YouTube garde l'ancienne affiche. Pour la changer, choisissez une autre image ici, ou retirez-la dans YouTube." });
    try {
      const jpg = await sharp(await readFile(join(this.#app.reglage.donnees, 'affiches', live.afficheId + '.jpg')))
        .resize({ width: 1280, height: 720, fit: live.cadre === 'remplie' ? 'cover' : 'contain', background: '#14283A' }).jpeg({ quality: 88 }).toBuffer();
      await this.#google.appeler('POST', 'thumbnails/set', { videoId: l.videoId! }, jpg);
      return this.#noter(live.id, { affiche: voulue, avis: null });
    } catch (e) {
      if (e instanceof ErreurYouTube && ['reseau', 'areconnecter'].includes(e.raison)) throw e;
      if (!(e instanceof ErreurYouTube)) this.#app.log.error(e);
      // Noté comme envoyé pour ne pas insister : un nouvel essai part si l'affiche change.
      return this.#noter(live.id, { affiche: voulue, avis: e instanceof ErreurYouTube && e.code === 403
        ? "YouTube a refusé l'affiche. Validez d'abord la chaîne sur youtube.com/verify, puis choisissez l'affiche de nouveau." : "L'affiche n'a pas pu être envoyée à YouTube. Choisissez-la de nouveau pour réessayer." });
    }
  }
  async #lireEtat(videoId: string): Promise<string | null> {
    const r = await this.#google.appeler<{ items?: { status: { lifeCycleStatus: string } }[] }>('GET', 'liveBroadcasts', { part: 'id,status', id: videoId });
    return r.items?.[0]?.status.lifeCycleStatus ?? null;
  }
  /** Ne supprime qu'un live qui n'a jamais été vu du public. */
  async #supprimer(l: Ligne) {
    if (l.videoId && ['created', 'ready', 'testing'].includes(await this.#lireEtat(l.videoId) ?? '')) {
      await this.#google.appeler('DELETE', 'liveBroadcasts', { id: l.videoId }).catch((e) => { if (!absent(e)) throw e; });
    }
    this.#retirer(l.liveId);
  }
  async #terminer(l: Ligne) {
    const etat = await this.#lireEtat(l.videoId!);
    if (etat && ['created', 'ready', 'testing'].includes(etat)) return this.#supprimer(l);
    if (etat && etat !== 'complete' && etat !== 'revoked') {
      await this.#google.appeler('POST', 'liveBroadcasts/transition', { id: l.videoId!, broadcastStatus: 'complete', part: 'id,status' })
        .catch((e) => { if (!(e instanceof ErreurYouTube && e.raison === 'redundantTransition')) throw e; });
    }
    this.#retirer(l.liveId);
  }

  // ---- Départ et suivi
  async #flux(): Promise<NonNullable<Compte['flux']>> {
    const c = this.#compte!;
    if (c.flux) {
      const r = await this.#google.appeler<{ items?: unknown[] }>('GET', 'liveStreams', { part: 'id', id: c.flux.id });
      if (r.items?.length) return { ...c.flux, cle: this.#coffre.dechiffrer(c.flux.cle) };
    }
    const r = await this.#google.appeler<{ id: string; cdn: { ingestionInfo: { streamName: string; ingestionAddress: string } } }>('POST', 'liveStreams', { part: 'id,snippet,cdn,contentDetails' }, {
      snippet: { title: 'Régie Live' }, cdn: { ingestionType: 'rtmp', resolution: 'variable', frameRate: 'variable' }, contentDetails: { isReusable: true },
    });
    const flux = { id: r.id, adresse: r.cdn.ingestionInfo.ingestionAddress, cle: r.cdn.ingestionInfo.streamName };
    this.#coffre.garder('youtube', { ...this.#compte!, avis: null, flux: { ...flux, cle: this.#coffre.chiffrer(flux.cle) } });
    return flux;
  }
  /** Prépare YouTube juste avant le départ et donne à vMix l'adresse et la clé d'envoi. */
  async preparer(live: Live): Promise<{ adresse: string; cle: string } | null> {
    const c = this.#compte;
    if (!c) return null; // chaîne jamais reliée : vMix utilise ses propres réglages
    try {
      if (c.perdu) throw new ErreurYouTube('areconnecter');
      await this.#encours;
      const flux = await this.#flux(), lier = async () => this.#google.appeler('POST', 'liveBroadcasts/bind', { id: await this.#envoyer(live), streamId: flux.id, part: 'id,contentDetails' });
      // Un seul live à la fois sur l'adresse d'envoi : sinon YouTube lancerait aussi celui d'un départ raté.
      const ancien = c.lie;
      if (ancien && ancien !== this.#ligne(live.id)?.videoId && ['created', 'ready'].includes(await this.#lireEtat(ancien) ?? '')) {
        await this.#google.appeler('POST', 'liveBroadcasts/bind', { id: ancien, part: 'id,contentDetails' }).catch((e) => { if (!absent(e)) throw e; });
      }
      try { await lier(); } catch (e) {
        if (!absent(e)) throw e;
        this.#noter(live.id, { videoId: null, envoye: null, affiche: null });
        await lier();
      }
      const videoId = this.#ligne(live.id)?.videoId;
      if (!videoId) throw new Refus(404, "Ce live n'existe plus."); // annulé pendant la préparation
      this.#coffre.garder('youtube', { ...this.#compte!, lie: videoId });
      this.#suivi = { id: live.id, etat: 'attente', recoit: false, muet: false, sante: null, lien: lien(videoId), recuLe: 0, muetLe: 0 };
      return { adresse: flux.adresse, cle: flux.cle };
    } catch (e) {
      if (e instanceof ErreurYouTube) throw new Refus(503, e.message);
      throw e;
    }
  }
  async #suivre() {
    const d = this.direct(), l = d && this.#ligne(d.live.id), c = this.#compte;
    if (!d || !l?.videoId || !c?.flux || c.perdu || !d.sorties.some((s) => s.id === 'yt')) { if (!d) this.#suivi = null; return; }
    if (this.#suivi?.id !== d.live.id) this.#suivi = { id: d.live.id, etat: 'attente', recoit: false, muet: false, sante: null, lien: lien(l.videoId), recuLe: 0, muetLe: 0 };
    const s = this.#suivi;
    let etat: string | null, flux: { status: { streamStatus: string; healthStatus?: { status: string } } } | undefined;
    try {
      [etat, flux] = await Promise.all([this.#lireEtat(l.videoId), this.#google.appeler<{ items?: any[] }>('GET', 'liveStreams', { part: 'id,status', id: c.flux.id }).then((r) => r.items?.[0])]);
    } catch (e) { s.etat = 'inconnu'; throw e; }
    s.recoit = flux?.status.streamStatus === 'active';
    s.sante = s.recoit && ['good', 'ok', 'bad'].includes(flux?.status.healthStatus?.status ?? '') ? flux!.status.healthStatus!.status as 'good' : null;
    s.recuLe = s.recoit ? s.recuLe || Date.now() : 0;
    const vmixEnvoie = d.sorties.find((x) => x.id === 'yt')!.etat === 'direct';
    s.muetLe = vmixEnvoie && !s.recoit ? s.muetLe || Date.now() : 0;
    s.muet = s.muetLe > 0 && Date.now() - s.muetLe > this.#app.reglage.google.rythme * 2;
    s.etat = etat === 'live' ? 'direct' : etat === 'complete' || etat === 'revoked' || etat === null ? 'fini' : etat === 'liveStarting' ? 'demarrage' : 'attente';
    // Le départ automatique de YouTube traîne : on le demande nous-mêmes.
    if (s.etat === 'attente' && s.recoit && Date.now() - s.recuLe > this.#app.reglage.google.rythme) {
      await this.#google.appeler('POST', 'liveBroadcasts/transition', { id: l.videoId, broadcastStatus: 'live', part: 'id,status' }).catch((e) => {
        if (!(e instanceof ErreurYouTube && ['redundantTransition', 'invalidTransition', 'errorStreamInactive'].includes(e.raison))) throw e;
      });
    }
    if (s.etat === 'direct') this.surPublic(d.live.id);
  }

  // ---- Connexion de la chaîne
  #demandes = new Map<string, { verificateur: string; retour: string; fin: number }>();
  get configure() { return !!this.#google.client; }
  enregistrerAcces(id: string, secret: string) {
    if (this.direct()) throw new Refus(409, "Un live est en cours. Attendez qu'il soit terminé.");
    this.#coffre.garder('google', { id, secret: this.#coffre.chiffrer(secret) });
    this.#google.oublier();
  }
  demander(retour: string) {
    if (!this.configure) throw new Refus(409, "Choisissez d'abord le fichier d'accès Google.");
    if (this.direct()) throw new Refus(409, "Un live est en cours. Attendez qu'il soit terminé.");
    for (const [k, v] of this.#demandes) if (v.fin < Date.now()) this.#demandes.delete(k);
    const etat = randomBytes(24).toString('base64url'), verificateur = randomBytes(48).toString('base64url');
    this.#demandes.set(etat, { verificateur, retour, fin: Date.now() + 15 * 60_000 });
    return { etat, url: this.#google.adresseAccord(retour, etat, verificateur) };
  }
  /** Renvoie un mot-clé affiché ensuite en clair par la page. */
  async recevoir(etat: string, code: string | undefined, erreur: string | undefined): Promise<string> {
    const d = this.#demandes.get(etat);
    this.#demandes.delete(etat);
    if (!d || d.fin < Date.now()) return 'expire';
    if (erreur || !code) return 'refus';
    try {
      const j = await this.#google.echanger(code, d.retour, d.verificateur);
      if (!j.refresh_token || !(j.scope ?? '').split(' ').includes(PORTEE)) { this.#google.oublier(); return 'incomplet'; }
      const { items } = await this.#google.appeler<{ items?: { id: string; snippet: { title: string } }[] }>('GET', 'channels', { part: 'id,snippet', mine: 'true' });
      const chaine = items?.[0];
      if (!chaine) { this.#google.oublier(); return 'sanschaine'; }
      const avant = this.#compte;
      if (avant?.chaineId !== chaine.id) this.#app.base.exec('DELETE FROM youtube'); // les lives de l'ancienne chaîne ne sont pas sur celle-ci
      this.#coffre.garder('youtube', { renouveler: this.#coffre.chiffrer(j.refresh_token), chaineId: chaine.id, chaine: chaine.snippet.title, perdu: false, avis: null, flux: avant?.chaineId === chaine.id ? avant.flux : null } satisfies Compte);
      this.#app.base.exec("UPDATE plateformes SET actif = 1 WHERE id = 'yt'; UPDATE youtube SET prochain = 0, essais = 0");
      // Créer l'adresse d'envoi vérifie aussi que la chaîne a le droit de diffuser en direct.
      await this.#flux().catch((e) => { if (!(e instanceof ErreurYouTube)) throw e; this.#coffre.garder('youtube', { ...this.#compte!, avis: e.message }); });
      this.synchroniser();
      return 'ok';
    } catch (e) {
      if (!(e instanceof ErreurYouTube)) throw e;
      this.#app.log.warn(e.raison);
      return e.raison === 'accessNotConfigured' ? 'service' : e.raison === 'reseau' ? 'reseau' : 'erreur';
    }
  }
  async deconnecter() {
    if (this.direct()) throw new Refus(409, "Un live est en cours. Attendez qu'il soit terminé.");
    await this.#encours;
    if (this.relie) for (const l of this.#lignes()) if (l.etat !== 'aFinir') await this.#supprimer(l).catch(() => {});
    await this.#google.revoquer();
    this.#coffre.garder('youtube', null);
    this.#app.base.exec("DELETE FROM youtube; UPDATE plateformes SET actif = 0 WHERE id = 'yt'");
  }
}

export function routesYouTube(app: FastifyInstance, yt: YouTube): void {
  const chef = { config: { responsable: true } };
  const retourDe = (req: { protocol: string; host: string }) => `${req.protocol}://${req.host}${RETOUR}`;
  app.get('/api/youtube', chef, async (req) => ({ configure: yt.configure, retour: retourDe(req) }));
  app.put('/api/youtube/acces', chef, async (req) => {
    const { fichier } = lire(z.strictObject({ fichier: z.string().max(20_000) }), req.body), refus = (m: string) => new Refus(400, m, 'fichier');
    let c: { web?: { client_id?: unknown; client_secret?: unknown; redirect_uris?: unknown }; installed?: unknown };
    try { c = JSON.parse(fichier) as typeof c; } catch { throw refus("Ce n'est pas le bon fichier. Choisissez le fichier JSON téléchargé depuis Google."); }
    if (c?.installed) throw refus('Cet accès est du mauvais type. Dans Google, créez un accès de type «\u00a0Application Web\u00a0».');
    const w = c?.web;
    if (typeof w?.client_id !== 'string' || typeof w.client_secret !== 'string') throw refus("Ce n'est pas le bon fichier. Choisissez le fichier JSON téléchargé depuis Google.");
    if (!Array.isArray(w.redirect_uris) || !w.redirect_uris.includes(retourDe(req))) throw refus("L'adresse de retour manque dans cet accès Google. Ajoutez-la, téléchargez le fichier de nouveau, puis réessayez.");
    yt.enregistrerAcces(w.client_id, w.client_secret);
    return {};
  });
  app.post('/api/youtube/connexion', chef, async (req, rep) => {
    const { etat, url } = yt.demander(retourDe(req));
    // Lié à ce navigateur : le retour de Google n'est accepté que là où la demande a été faite.
    rep.setCookie(COOKIE_GOOGLE, etat, { path: RETOUR, httpOnly: true, sameSite: 'lax', secure: req.protocol === 'https', maxAge: 900 });
    return { url };
  });
  app.get<{ Querystring: Record<string, string | undefined> }>(RETOUR, { config: { ouvert: true } }, async (req, rep) => {
    const { state, code, error } = req.query, attendu = req.cookies[COOKIE_GOOGLE];
    rep.clearCookie(COOKIE_GOOGLE, { path: RETOUR });
    const resultat = typeof state === 'string' && state === attendu ? await yt.recevoir(state, code, error) : 'expire';
    return rep.redirect('/parametres/diffusion/yt?google=' + resultat);
  });
  app.delete('/api/youtube', chef, async () => { await yt.deconnecter(); return {}; });
}
