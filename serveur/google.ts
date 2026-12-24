// Accès à Google : accord de la chaîne, renouvellement des accès, appels à YouTube.
import { createHash } from 'node:crypto';
import type { Coffre } from './coffre.ts';
import type { AdressesGoogle } from './config.ts';

export const PORTEE = 'https://www.googleapis.com/auth/youtube';
export interface Client { id: string; secret: string }

const MESSAGES: Record<string, string> = {
  areconnecter: "L'accès à YouTube a expiré ou a été retiré. Une personne responsable doit reconnecter la chaîne dans Paramètres, Où diffuser.",
  reseau: 'YouTube ne répond pas. Vérifiez la connexion internet, puis réessayez.',
  liveStreamingNotEnabled: "La diffusion en direct n'est pas activée sur cette chaîne. Activez-la sur youtube.com/features (la première fois, YouTube peut demander 24\u00a0heures).",
  quotaExceeded: "La limite d'utilisation de YouTube est atteinte pour aujourd'hui. Réessayez demain.",
  rateLimitExceeded: 'YouTube demande de ralentir. Réessayez dans quelques minutes.',
  userRequestsExceedRateLimit: 'YouTube a reçu trop de lives en peu de temps. Réessayez dans quelques minutes.',
  invalidTitle: "YouTube refuse ce titre. Changez le titre du live.",
  invalidDescription: 'YouTube refuse cette description. Changez-la.',
  accessNotConfigured: "Le service YouTube n'est pas activé dans le projet Google. Activez «\u00a0YouTube Data API v3\u00a0», puis réessayez.",
};
export class ErreurYouTube extends Error {
  raison: string;
  code: number;
  constructor(raison: string, code = 0) { super(MESSAGES[raison] ?? `YouTube a refusé la demande (${raison}).`); this.raison = raison; this.code = code; }
}

export class Google {
  #coffre: Coffre;
  #u: AdressesGoogle;
  #acces: { jeton: string; fin: number } | null = null;
  #renouvellement: Promise<string> | null = null;
  surPerte: () => void = () => {};
  constructor(coffre: Coffre, u: AdressesGoogle) { this.#coffre = coffre; this.#u = u; }

  get client(): Client | null {
    const c = this.#coffre.lire<Client>('google');
    return c && { id: c.id, secret: this.#coffre.dechiffrer(c.secret) };
  }
  adresseAccord(retour: string, etat: string, verificateur: string): string {
    return this.#u.accord + '?' + new URLSearchParams({
      client_id: this.client!.id, redirect_uri: retour, response_type: 'code', scope: PORTEE, access_type: 'offline', prompt: 'consent select_account', state: etat,
      code_challenge: createHash('sha256').update(verificateur).digest('base64url'), code_challenge_method: 'S256',
    });
  }
  async #demander(url: string, options: RequestInit): Promise<{ r: Response; d: any }> {
    let r: Response;
    try { r = await fetch(url, { ...options, signal: AbortSignal.timeout(20_000) }); return { r, d: r.status === 204 ? null : await r.json().catch(() => null) }; }
    catch { throw new ErreurYouTube('reseau'); }
  }
  async #jeton(champs: Record<string, string>) {
    const c = this.client;
    if (!c) throw new ErreurYouTube('areconnecter');
    const { r, d } = await this.#demander(this.#u.jeton, { method: 'POST', body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...champs }) });
    if (r.ok) return d as { access_token: string; expires_in: number; refresh_token?: string; scope?: string };
    throw new ErreurYouTube(d?.error ?? 'reseau', r.status);
  }
  async echanger(code: string, retour: string, verificateur: string) {
    const j = await this.#jeton({ grant_type: 'authorization_code', code, redirect_uri: retour, code_verifier: verificateur });
    this.#acces = { jeton: j.access_token, fin: Date.now() + (j.expires_in - 60) * 1000 };
    return j;
  }
  async #valable(): Promise<string> {
    if (this.#acces && this.#acces.fin > Date.now()) return this.#acces.jeton;
    // Plusieurs demandes en même temps partagent le même renouvellement.
    return this.#renouvellement ??= (async () => {
      const y = this.#coffre.lire<{ renouveler: string }>('youtube');
      if (!y) throw new ErreurYouTube('areconnecter');
      try {
        const j = await this.#jeton({ grant_type: 'refresh_token', refresh_token: this.#coffre.dechiffrer(y.renouveler) });
        this.#acces = { jeton: j.access_token, fin: Date.now() + (j.expires_in - 60) * 1000 };
        return j.access_token;
      } catch (e) {
        if (e instanceof ErreurYouTube && ['invalid_grant', 'invalid_client', 'unauthorized_client', 'deleted_client'].includes(e.raison)) { this.surPerte(); throw new ErreurYouTube('areconnecter', 401); }
        throw e;
      }
    })().finally(() => { this.#renouvellement = null; });
  }
  async appeler<T = any>(methode: string, chemin: string, q: Record<string, string>, corps?: object | Buffer): Promise<T> {
    const image = Buffer.isBuffer(corps), url = `${this.#u.api}${image ? '/upload' : ''}/youtube/v3/${chemin}?${new URLSearchParams(q)}`;
    for (let essai = 0; ; essai++) {
      const { r, d } = await this.#demander(url, {
        method: methode, headers: { authorization: 'Bearer ' + await this.#valable(), ...(corps ? { 'content-type': image ? 'image/jpeg' : 'application/json' } : {}) },
        ...(corps ? { body: image ? new Uint8Array(corps) : JSON.stringify(corps) } : {}),
      });
      if (r.ok) return d as T;
      if (r.status === 401 && essai === 0) { this.#acces = null; continue; }
      if (r.status === 401) this.surPerte();
      throw new ErreurYouTube(r.status === 401 ? 'areconnecter' : d?.error?.errors?.[0]?.reason ?? (r.status >= 500 ? 'reseau' : 'erreur ' + r.status), r.status);
    }
  }
  oublier() { this.#acces = null; }
  async revoquer() {
    const y = this.#coffre.lire<{ renouveler: string }>('youtube');
    if (y) await this.#demander(this.#u.revocation, { method: 'POST', body: new URLSearchParams({ token: this.#coffre.dechiffrer(y.renouveler) }) }).catch(() => {});
    this.#acces = null;
  }
}
