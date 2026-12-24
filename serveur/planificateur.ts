// Démarre les lives à l'heure prévue et prévient avant l'heure si quelque chose manque.
import type { FastifyInstance } from 'fastify';
import type { Live, Plan, ReglagePlateforme } from '../partage/modele.ts';
import { Refus } from './app.ts';
import { instant, maintenant } from './horloge.ts';
import type { Liaison } from './regie.ts';

/** Après ce délai, un live en retard ne démarre plus tout seul : le public ne l'attend plus. */
export const RETARD_MAX = 15 * 60_000;
/** Un live à démarrer à la main reste proposé sur l'accueil pendant ce temps. */
const MAIN_MAX = 3 * 3_600_000;
const AVANT = 30 * 60_000, CHEVAUCHEMENT = 10 * 60_000;

/** Vrai si l'heure est passée et que plus rien n'est attendu de ce live. */
export const estPasse = (fuseau: string, l: { date: string; heure: string; mode: Live['mode'] }): boolean =>
  Date.now() - instant(fuseau, l.date, l.heure).getTime() >= (l.mode === 'main' ? MAIN_MAX : RETARD_MAX);

export class Planificateur {
  #app: FastifyInstance;
  #regie: Liaison;
  #lives: () => Live[];
  #plateformes: () => ReglagePlateforme[];
  #encours: Promise<void> | null = null;
  #dernier = new Map<string, number>();

  constructor(app: FastifyInstance, regie: Liaison, lives: () => Live[], plateformes: () => ReglagePlateforme[]) {
    this.#app = app; this.#regie = regie; this.#lives = lives; this.#plateformes = plateformes;
    regie.plan = () => this.vue();
    const rythme = app.reglage.rythme ?? 5000;
    const t = setInterval(() => {
      this.#encours ??= this.#tic(rythme * 3).catch((e) => app.log.error(e)).finally(() => { this.#encours = null; });
    }, rythme);
    app.addHook('preClose', async () => { clearInterval(t); await this.#encours; });
  }
  #debut(l: Live) { return instant(this.#app.reglage.fuseau, l.date, l.heure).getTime(); }
  #attendus() { return this.#lives().filter((l) => l.mode === 'auto' && !l.passe); }

  async #tic(pause: number) {
    for (const l of this.#attendus()) {
      if (this.#debut(l) > Date.now() || Date.now() - (this.#dernier.get(l.id) ?? 0) < pause) continue;
      this.#dernier.set(l.id, Date.now());
      try { await this.#regie.demarrer(l, this.#plateformes(), true); this.#dernier.delete(l.id); }
      catch (e) {
        if (!(e instanceof Refus)) throw e;
        this.#app.base.prepare("UPDATE lives SET souci = ? WHERE id = ? AND mode = 'auto'").run(e.message, l.id);
      }
    }
  }
  /** Le prochain live automatique, à partir de 30 minutes avant l'heure. */
  vue(): Plan | null {
    const l = this.#attendus()[0];
    if (!l) return null;
    const debut = this.#debut(l), dans = debut - Date.now();
    if (dans > AVANT) return null;
    const soucis = this.#regie.verifier(l, dans < CHEVAUCHEMENT);
    if (dans <= 0 && !soucis.length && l.souci) soucis.push(l.souci);
    return { id: l.id, titre: l.titre, heure: l.heure, dans: Math.ceil(dans / 1000), jusqua: maintenant(this.#app.reglage.fuseau, new Date(debut + RETARD_MAX)).heure, soucis };
  }
}
