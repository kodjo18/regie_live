import { parseArgs } from 'node:util';
import { resolve } from 'node:path';

export interface AdressesGoogle { accord: string; jeton: string; revocation: string; api: string; /** Millisecondes entre deux regards sur YouTube */ rythme: number }
export const GOOGLE: AdressesGoogle = {
  accord: 'https://accounts.google.com/o/oauth2/v2/auth', jeton: 'https://oauth2.googleapis.com/token', revocation: 'https://oauth2.googleapis.com/revoke', api: 'https://www.googleapis.com', rythme: 12_000,
};
export const fauxGoogle = (a: string, rythme = GOOGLE.rythme): AdressesGoogle => ({ accord: a + '/accord', jeton: a + '/token', revocation: a + '/revoke', api: a, rythme });

export interface Config {
  port: number;
  hote: string;
  donnees: string;
  /** Fuseau horaire de l'église, par exemple Africa/Lome ou Europe/Paris */
  fuseau: string;
  /** Vrai si un serveur HTTPS placé devant transmet les demandes */
  proxy: boolean;
  google: AdressesGoogle;
  /** Millisecondes entre deux regards sur les lives prévus */
  rythme?: number;
}

export function lireConfig(): Config {
  const { values } = parseArgs({ options: { port: { type: 'string' }, donnees: { type: 'string' }, 'faux-google': { type: 'string' } } });
  const racine = resolve(import.meta.dirname, '..');
  const fuseau = process.env.FUSEAU || Intl.DateTimeFormat().resolvedOptions().timeZone;
  new Intl.DateTimeFormat('fr', { timeZone: fuseau }); // refuse un nom de fuseau inconnu dès le démarrage
  return {
    port: Number(values.port ?? process.env.PORT ?? 3000),
    hote: process.env.HOTE || '127.0.0.1',
    donnees: resolve(racine, values.donnees ?? process.env.DONNEES ?? 'donnees'),
    fuseau,
    proxy: process.env.PROXY === '1',
    google: values['faux-google'] ? fauxGoogle(values['faux-google']) : GOOGLE,
  };
}
