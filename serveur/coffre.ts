// Petites valeurs gardées dans la base ; les secrets y sont chiffrés avec une clé rangée dans un fichier à part.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Base } from './base.ts';

export class Coffre {
  #base: Base;
  #cle: Buffer;
  constructor(base: Base, donnees: string) {
    this.#base = base;
    const f = join(donnees, 'cle-secrete');
    if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString('hex'), { mode: 0o600 });
    this.#cle = Buffer.from(readFileSync(f, 'utf8').trim(), 'hex');
  }
  lire<T>(cle: string): T | null {
    const l = this.#base.prepare('SELECT valeur FROM regie WHERE cle = ?').get(cle) as { valeur: string } | undefined;
    return l ? JSON.parse(l.valeur) as T : null;
  }
  garder(cle: string, v: unknown): void {
    if (v === null) this.#base.prepare('DELETE FROM regie WHERE cle = ?').run(cle);
    else this.#base.prepare('INSERT INTO regie VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur').run(cle, JSON.stringify(v));
  }
  chiffrer(texte: string): string {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.#cle, iv);
    const t = Buffer.concat([c.update(texte, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), t]).toString('base64');
  }
  dechiffrer(texte: string): string {
    const b = Buffer.from(texte, 'base64'), d = createDecipheriv('aes-256-gcm', this.#cle, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  }
}
