// Déroulement d'un live, exécuté sur place : une coupure d'internet n'arrête ni la vidéo ni le passage à la chapelle.
import { manques, trouverSource, type Depart, type Direct, type EtatAgent, type Fin, type Ordre, type SortieDirect, type Vmix } from '../partage/liaison.ts';
import type { Live } from '../partage/modele.ts';
import { ClientVmix, resume, Souci, type Entree, type Lecture } from './vmix.ts';

/** Le live en cours, tel qu'il est gardé sur le disque pour survivre à un redémarrage. */
interface EnCours {
  live: Live;
  phase: Direct['phase'];
  sorties: SortieDirect[];
  phaseLe: number;
  diffuseLe: number | null;
  joue: boolean;
  /** Vidéo à mettre en pause une fois la chapelle à l'écran. */
  aRanger: string | null;
}
export interface Memoire { direct: EnCours | null; dernier: Fin | null }
export interface Delais { depart: number; groupe: number; arret: number; fondu: number; public: number }
const DELAIS: Delais = { depart: 25_000, groupe: 8000, arret: 6000, fondu: 1000, public: 75_000 };
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Regie {
  vmix: ClientVmix;
  #m: Memoire;
  #garder: (m: Memoire) => void;
  #delais: Delais;
  #lecture: Lecture | null = null;
  #etatVmix: Vmix['etat'] = 'absent';
  #file: Promise<unknown> = Promise.resolve();
  #absences = new Map<number, number>();

  constructor(vmix: ClientVmix, memoire: Memoire, garder: (m: Memoire) => void, delais: Partial<Delais> = {}) {
    this.vmix = vmix; this.#m = memoire; this.#garder = garder; this.#delais = { ...DELAIS, ...delais };
  }
  get enCours() { return this.#m.direct !== null; }
  /** Temps à attendre avant le prochain passage. */
  get rythme() { return this.#m.direct ? (this.#m.direct.phase === 'direct' ? 1000 : 250) : 3000; }

  etat(): EtatAgent {
    const d = this.#m.direct, l = this.#lecture;
    const vmix = resume(l, this.vmix.port, this.#etatVmix);
    if (!d) return { vmix, direct: null, dernier: this.#m.dernier };
    const v = d.live.intro ? this.#source(d, 'video') : null, s = d.live.son ? this.#source(d, 'son') : null;
    return {
      vmix, dernier: this.#m.dernier,
      direct: {
        live: d.live, phase: d.phase, sorties: d.sorties,
        depuis: d.diffuseLe === null ? null : Math.max(0, Math.round((Date.now() - d.diffuseLe) / 1000)),
        duree: Math.round((v?.duree ?? 0) / 1000), reste: v ? Math.max(0, Math.ceil((v.duree - v.position) / 1000)) : 0,
        son: !s || s.muet === null || this.#etatVmix !== 'ok' ? 'inconnu' : s.muet ? 'coupe' : 'active',
      },
    };
  }
  /** Une seule chose à la fois : un ordre n'interrompt jamais un passage en cours. */
  #aLaSuite<T>(action: () => Promise<T>): Promise<T> {
    const p = this.#file.then(action);
    this.#file = p.catch(() => {});
    return p;
  }
  #enregistrer() { this.#garder(this.#m); }
  #source(d: EnCours, quoi: 'video' | 'son' | 'image'): Entree | null {
    return trouverSource(this.#lecture?.entrees ?? [], d.live[quoi], d.live.cles[quoi]) as Entree | null;
  }
  async #lire(): Promise<Lecture> {
    try {
      this.#lecture = await this.vmix.lire(); this.#etatVmix = 'ok';
      return this.#lecture;
    } catch (e) {
      this.#etatVmix = e instanceof Souci && e.genre === 'acces' ? 'acces' : 'absent';
      if (!this.#m.direct) this.#lecture = null;
      throw e;
    }
  }

  executer(o: Ordre): Promise<void> {
    return this.#aLaSuite(async () => {
      if (o.action === 'port') { this.vmix.port = o.port; this.#lecture = null; await this.#lire().catch(() => {}); return; }
      if (o.action === 'demarrer') return this.#demarrer(o.live, o.sorties);
      const d = this.#m.direct;
      if (!d || d.live.id !== o.id) { if (o.action === 'arreter') return; throw new Souci('refus', "Ce live n'est plus en cours."); }
      if (o.action === 'arreter') return this.#arreter(d);
      if (o.action === 'public') { const s = d.sorties.find((x) => x.id === o.ou); if (s) s.public = true; return this.#enregistrer(); }
      if (o.action === 'relancer') {
        const s = d.sorties.find((x) => x.id === o.ou);
        if (!s) throw new Souci('refus', "Ce live n'est pas prévu à cet endroit.");
        await this.vmix.faire('StartStreaming', { Value: s.sortie - 1 });
        s.etat = 'attente'; this.#absences.delete(s.sortie); d.phaseLe = Date.now();
        return this.#enregistrer();
      }
      if (d.phase !== 'intro') throw new Souci('refus', "La vidéo n'est pas en cours.");
      await this.#lire();
      await this.#versChapelle(d);
    });
  }

  async #demarrer(live: Live, sorties: Depart[]) {
    if (this.#m.direct?.live.id === live.id) return;
    if (this.#m.direct) throw new Souci('refus', 'Un live est déjà en cours.');
    const l = await this.#lire();
    const manque = manques(live, l.entrees)[0];
    if (manque) throw new Souci('refus', manque.texte);
    if (l.diffuseQuelquePart) throw new Souci('refus', 'vMix diffuse déjà quelque chose. Arrêtez cette diffusion dans vMix, puis réessayez.');
    const d: EnCours = { live, phase: 'depart', sorties: sorties.map(({ id, sortie, cle }): SortieDirect => ({ id, sortie, etat: 'attente', ...(cle && live.intro && live.depart === 'debut' ? { attendrePublic: true } : {}) })), phaseLe: Date.now(), diffuseLe: null, joue: false, aRanger: null };
    const video = this.#source(d, 'video'), son = live.son ? this.#source(d, 'son') : null, image = this.#source(d, 'image')!;
    this.#absences.clear();
    // Gardé avant d'agir : si le programme s'arrête au milieu, il saura quoi terminer.
    this.#m.direct = d; this.#enregistrer();
    try {
      for (const s of sorties) if (s.adresse && s.cle) {
        await this.vmix.faire('StreamingSetURL', { Value: `${s.sortie - 1},${s.adresse}` });
        await this.vmix.faire('StreamingSetKey', { Value: `${s.sortie - 1},${s.cle}` });
      }
      if (live.intro && video) {
        if (!video.video) throw new Souci('refus', `«\u00a0${video.nom}\u00a0» n'est pas une vidéo dans vMix.`);
        await this.vmix.faire('Pause', { Input: video.cle });
        await this.vmix.faire('LoopOff', { Input: video.cle });
        await this.vmix.faire('Restart', { Input: video.cle });
        await this.vmix.faire('AudioOn', { Input: video.cle });
        if (son) await this.vmix.faire('AudioOff', { Input: son.cle });
        await this.vmix.faire('CutDirect', { Input: video.cle });
        if (live.depart === 'fin') { await this.#jouer(d, video); return; }
      } else {
        if (son) await this.vmix.faire('AudioOn', { Input: son.cle });
        await this.vmix.faire('CutDirect', { Input: image.cle });
      }
      await this.#lancerSorties(d);
      this.#enregistrer();
    } catch (e) {
      await this.#remettre(d);
      this.#m = { direct: null, dernier: { id: live.id, diffuse: false, echec: e instanceof Souci ? e.message : "Le démarrage n'a pas marché dans vMix." } }; this.#enregistrer();
      throw e;
    }
  }
  async #jouer(d: EnCours, video: Entree) {
    await this.vmix.faire('Play', { Input: video.cle });
    d.phase = 'intro'; d.phaseLe = Date.now(); this.#enregistrer();
  }
  async #lancerSorties(d: EnCours) {
    for (const s of d.sorties) await this.vmix.faire('StartStreaming', { Value: s.sortie - 1 });
  }
  /** Coupe la diffusion, rend le son et arrête la vidéo. Continue même si une commande échoue. */
  async #remettre(d: EnCours) {
    const video = this.#source(d, 'video'), son = d.live.son ? this.#source(d, 'son') : null;
    const essais: [string, Record<string, string | number>][] = [
      ...d.sorties.map((s): [string, Record<string, number>] => ['StopStreaming', { Value: s.sortie - 1 }]),
      ...(d.live.intro && d.phase !== 'direct' ? [
        ...(son ? [['AudioOn', { Input: son.cle }] as [string, Record<string, string>]] : []),
        ...(video ? [['Pause', { Input: video.cle }] as [string, Record<string, string>]] : []),
      ] : []),
    ];
    for (const [f, p] of essais) await this.vmix.faire(f, p).catch(() => {});
  }
  async #arreter(d: EnCours) {
    // Arrêt demandé juste après le départ : on regarde d'abord si le live a déjà été diffusé, sinon YouTube resterait ouvert.
    if (d.diffuseLe === null) await this.#lire().then((l) => { if (d.sorties.some((s) => l.diffuse(s.sortie))) d.diffuseLe = Date.now(); }).catch(() => {});
    await this.#remettre(d);
    const limite = Date.now() + this.#delais.arret;
    for (;;) {
      try {
        const l = await this.#lire();
        if (!d.sorties.some((s) => l.diffuse(s.sortie))) break;
        d.diffuseLe ??= Date.now();
        for (const s of d.sorties) if (l.diffuse(s.sortie)) await this.vmix.faire('StopStreaming', { Value: s.sortie - 1 });
      } catch (e) {
        // vMix fermé : il ne diffuse plus rien. Dans les autres cas, on n'en sait rien et on ne le prétend pas.
        if (e instanceof Souci && e.genre === 'absent') break;
      }
      if (Date.now() > limite) throw new Souci('lent', "vMix n'a pas confirmé l'arrêt. Réessayez, ou arrêtez la diffusion directement dans vMix.");
      await attendre(300);
    }
    this.#finir(d, null);
  }
  #finir(d: EnCours, echec: string | null) {
    this.#m = { direct: null, dernier: { id: d.live.id, diffuse: d.diffuseLe !== null, echec } };
    this.#enregistrer();
  }
  async #versChapelle(d: EnCours) {
    const image = this.#source(d, 'image'), son = d.live.son ? this.#source(d, 'son') : null, video = this.#source(d, 'video');
    // Chaque geste peut être refait sans risque : en cas d'échec, le passage suivant recommence.
    if (d.live.depart === 'fin') await this.#lancerSorties(d);
    if (son) await this.vmix.faire('AudioOn', { Input: son.cle });
    if (image && this.#lecture?.actif !== image.numero) {
      await (d.live.transition === 'fondu' ? this.vmix.faire('Fade', { Input: image.cle, Duration: this.#delais.fondu }) : this.vmix.faire('CutDirect', { Input: image.cle }));
    }
    d.phase = 'direct'; d.phaseLe = Date.now(); d.aRanger = video?.cle ?? null;
    this.#enregistrer();
  }

  /** Regarde où en est vMix et fait avancer le live. */
  tic(): Promise<void> {
    return this.#aLaSuite(async () => {
      const d = this.#m.direct;
      let l: Lecture;
      try { l = await this.#lire(); }
      catch (e) {
        if (d && e instanceof Souci && e.genre === 'absent') for (const s of d.sorties) if (s.etat === 'direct') s.etat = 'arret';
        if (d?.phase === 'depart' && Date.now() - d.phaseLe > this.#delais.depart) this.#finir(d, "vMix ne répond plus. Le live n'a pas démarré.");
        return;
      }
      if (!d) return;
      try { await this.#avancer(d, l); } catch (e) { if (!(e instanceof Souci)) throw e; }
    });
  }
  async #avancer(d: EnCours, l: Lecture) {
    const avant = JSON.stringify(d.sorties) + d.diffuseLe, age = Date.now() - d.phaseLe;
    const lancees = d.live.intro && d.live.depart === 'fin' ? d.phase === 'direct' : true;
    for (const s of d.sorties) {
      if (l.diffuse(s.sortie)) { s.etat = 'direct'; d.diffuseLe ??= Date.now(); this.#absences.delete(s.sortie); }
      else if (s.etat === 'direct') {
        // Deux lectures de suite, pour ne pas alerter sur un simple hoquet.
        const n = (this.#absences.get(s.sortie) ?? 0) + 1;
        this.#absences.set(s.sortie, n);
        if (n >= 2) s.etat = 'arret';
      } else if (lancees && s.etat === 'attente' && d.phase !== 'depart' && age > this.#delais.depart) s.etat = 'arret';
    }
    if (avant !== JSON.stringify(d.sorties) + d.diffuseLe) this.#enregistrer();

    if (d.phase === 'depart') {
      const parties = d.sorties.filter((s) => s.etat === 'direct').length;
      if (parties === d.sorties.length || (parties && age > this.#delais.groupe)) {
        // La vidéo attend le public, mais pas indéfiniment.
        const attend = d.sorties.some((s) => s.attendrePublic && !s.public && s.etat === 'direct');
        if (attend && Date.now() - (d.diffuseLe ?? Date.now()) < this.#delais.public) return;
        const video = d.live.intro ? this.#source(d, 'video') : null;
        if (video) return this.#jouer(d, video);
        if (d.live.intro) return this.#versChapelle(d);
        d.phase = 'direct'; d.phaseLe = Date.now(); this.#enregistrer();
      } else if (age > this.#delais.depart) {
        await this.#remettre(d);
        this.#finir(d, "vMix n'a pas réussi à lancer la diffusion. Vérifiez internet et les réglages de diffusion dans vMix, puis réessayez.");
      }
    } else if (d.phase === 'intro') {
      const v = this.#source(d, 'video');
      if (!v) return this.#versChapelle(d); // vidéo retirée de vMix
      const marge = d.live.transition === 'fondu' ? this.#delais.fondu : 250;
      if (v.position > 0 && v.position < v.duree - marge) { d.joue = true; return; }
      if (v.position >= v.duree - marge || d.joue) return this.#versChapelle(d); // finie, ou revenue au début
      if (age > 3000) await this.#jouer(d, v); // la lecture n'est pas partie
    } else if (d.aRanger && age > this.#delais.fondu + 500) {
      await this.vmix.faire('Pause', { Input: d.aRanger });
      d.aRanger = null; this.#enregistrer();
    }
  }
}
