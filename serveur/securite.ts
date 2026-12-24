import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const REGLE = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const deriver = (mdp: string, sel: Buffer) =>
  new Promise<Buffer>((ok, ko) => scrypt(mdp.normalize('NFKC'), sel, 32, REGLE, (e, r) => (e ? ko(e) : ok(r))));

export async function hacher(mdp: string): Promise<string> {
  const sel = randomBytes(16);
  return sel.toString('hex') + ':' + (await deriver(mdp, sel)).toString('hex');
}
// Quand l'identifiant n'existe pas, on calcule quand même : la durée ne révèle pas qui a un compte.
const FACTICE = '00'.repeat(16) + ':' + '00'.repeat(32);
export async function verifier(mdp: string, enregistre: string | undefined): Promise<boolean> {
  const [sel, attendu] = (enregistre ?? FACTICE).split(':') as [string, string];
  const egal = timingSafeEqual(await deriver(mdp, Buffer.from(sel, 'hex')), Buffer.from(attendu, 'hex'));
  return egal && enregistre !== undefined;
}

export const nouveauJeton = () => randomBytes(32).toString('base64url');
/** La base ne garde que l'empreinte : une copie de la base ne permet pas de se connecter. */
export const empreinte = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

/** Freine les essais de mots de passe. */
export class Frein {
  #essais = new Map<string, { n: number; fin: number }>();
  #max: number;
  #duree: number;
  constructor(max: number, duree: number) { this.#max = max; this.#duree = duree; }
  bloque(cle: string): boolean {
    const e = this.#essais.get(cle);
    return !!e && e.fin > Date.now() && e.n >= this.#max;
  }
  echec(cle: string): void {
    const maintenant = Date.now();
    if (this.#essais.size > 5000) for (const [k, e] of this.#essais) if (e.fin <= maintenant) this.#essais.delete(k);
    const e = this.#essais.get(cle);
    if (e && e.fin > maintenant) e.n++;
    else this.#essais.set(cle, { n: 1, fin: maintenant + this.#duree });
  }
  oublier(cle: string): void { this.#essais.delete(cle); }
}
