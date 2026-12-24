import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { REGLAGES } from '../partage/modele.ts';

export type Base = DatabaseSync;

// Chaque entrée est appliquée une seule fois, dans l'ordre. Ne jamais modifier une entrée déjà livrée.
const MIGRATIONS = [
  `CREATE TABLE utilisateurs (
     id TEXT PRIMARY KEY, nom TEXT NOT NULL, identifiant TEXT NOT NULL UNIQUE,
     role TEXT NOT NULL CHECK (role IN ('responsable', 'equipe')),
     mdp TEXT NOT NULL, provisoire INTEGER NOT NULL, creeLe TEXT NOT NULL);
   CREATE TABLE sessions (
     jeton TEXT PRIMARY KEY, utilisateurId TEXT NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
     expireLe INTEGER NOT NULL);
   CREATE INDEX sessionsParUtilisateur ON sessions(utilisateurId);
   CREATE TABLE affiches (id TEXT PRIMARY KEY, nom TEXT NOT NULL, creeLe INTEGER NOT NULL);
   CREATE TABLE types (
     id TEXT PRIMARY KEY, nom TEXT NOT NULL, defaut INTEGER NOT NULL DEFAULT 0,
     jour INTEGER, heure TEXT NOT NULL, reglages TEXT NOT NULL, creeLe TEXT NOT NULL);
   CREATE TABLE lives (
     id TEXT PRIMARY KEY, typeId TEXT REFERENCES types(id) ON DELETE SET NULL, typeNom TEXT NOT NULL,
     date TEXT NOT NULL, heure TEXT NOT NULL, reglages TEXT NOT NULL,
     creePar TEXT, creeLe TEXT NOT NULL, UNIQUE (date, heure));
   CREATE TABLE plateformes (
     id TEXT PRIMARY KEY, actif INTEGER NOT NULL, sortie INTEGER NOT NULL, enfants INTEGER NOT NULL);
   INSERT INTO plateformes VALUES ('yt', 0, 1, 0), ('fb', 0, 2, 0), ('tt', 0, 3, 0);`,
  `CREATE TABLE regie (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
   CREATE TABLE historique (id TEXT PRIMARY KEY, titre TEXT NOT NULL, live TEXT NOT NULL, finiLe TEXT NOT NULL);`,
  `CREATE TABLE youtube (liveId TEXT PRIMARY KEY, titre TEXT NOT NULL, videoId TEXT, envoye TEXT, affiche TEXT, erreur TEXT, avis TEXT,
     etat TEXT NOT NULL, essais INTEGER NOT NULL, prochain INTEGER NOT NULL);`,
  // Les lives déjà passés ne doivent pas être annoncés comme manqués.
  `ALTER TABLE lives ADD COLUMN mode TEXT NOT NULL DEFAULT 'auto' CHECK (mode IN ('auto', 'main', 'tente'));
   ALTER TABLE lives ADD COLUMN souci TEXT;
   UPDATE lives SET mode = 'tente' WHERE date || heure <= strftime('%Y-%m-%d%H:%M', 'now');`,
];

export function ouvrirBase(dossier: string): Base {
  mkdirSync(join(dossier, 'affiches'), { recursive: true });
  const base = new DatabaseSync(join(dossier, 'regie.db'));
  base.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  const faites = (base.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  for (let n = faites; n < MIGRATIONS.length; n++) {
    transaction(base, () => {
      base.exec(MIGRATIONS[n]!);
      if (n === 0) {
        base.prepare('INSERT INTO types VALUES (?, ?, 1, 0, ?, ?, ?)').run(
          randomUUID(), 'Culte', '09:30', JSON.stringify({ ...REGLAGES, titre: 'Culte du dimanche' }), new Date().toISOString());
      }
      base.exec(`PRAGMA user_version = ${n + 1}`);
    });
  }
  return base;
}

export function transaction<T>(base: Base, action: () => T): T {
  base.exec('BEGIN IMMEDIATE');
  try {
    const r = action();
    base.exec('COMMIT');
    return r;
  } catch (e) {
    base.exec('ROLLBACK');
    throw e;
  }
}
