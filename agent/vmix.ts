import type { Source, Vmix } from '../partage/liaison.ts';

export interface Entree extends Source { etat: string; position: number; duree: number; muet: boolean | null }
export interface Lecture { version: string; entrees: Entree[]; actif: number; diffuse: (sortie: number) => boolean; diffuseQuelquePart: boolean }

/** Problème connu, avec un message pour la personne qui utilise Régie Live. */
export class Souci extends Error {
  genre: 'absent' | 'acces' | 'refus' | 'lent';
  constructor(genre: Souci['genre'], message: string) { super(message); this.genre = genre; }
}

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const texte = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (tout, h, d, n) =>
  h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(Number(d)) : ENTITES[n] ?? tout);
const attributs = (s: string) => Object.fromEntries([...s.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1]!, texte(m[2] ?? m[3] ?? '')]));
const vrai = (s: string | undefined) => s?.toLowerCase() === 'true';

export function lireXml(xml: string): Lecture {
  if (!/<vmix[\s>]/.test(xml)) throw new Souci('acces', "vMix refuse l'accès.");
  const entrees = [...xml.matchAll(/<input\s((?:[^>"']|"[^"]*"|'[^']*')*)>/g)].map((m): Entree => {
    const a = attributs(m[1]!), duree = Number(a.duration) || 0;
    return {
      cle: a.key ?? '', numero: Number(a.number), nom: a.title ?? '', video: a.type === 'Video' && duree > 0, audio: a.volume !== undefined,
      etat: a.state ?? '', position: Number(a.position) || 0, duree, muet: a.muted === undefined ? null : vrai(a.muted),
    };
  });
  const s = /<streaming([^>]*)>([^<]*)</.exec(xml), canaux = attributs(s?.[1] ?? ''), global = vrai(s?.[2]?.trim());
  // vMix n'écrit « channelN » que pour les sorties en marche. Les anciennes versions ne donnent qu'un état commun.
  const detail = Object.keys(canaux).some((c) => c.startsWith('channel'));
  return {
    version: /<version>([^<]*)</.exec(xml)?.[1] ?? '', entrees, actif: Number(/<active>(\d+)</.exec(xml)?.[1] ?? 0),
    diffuse: (n) => (detail ? vrai(canaux['channel' + n]) : global),
    diffuseQuelquePart: global || Object.values(canaux).some(vrai),
  };
}
export const resume = (l: Lecture | null, port: number, etat: Vmix['etat']): Vmix => ({
  etat, port, version: l?.version ?? '', diffuse: l?.diffuseQuelquePart ?? false, sources: (l?.entrees ?? []).map(({ cle, numero, nom, video, audio }) => ({ cle, numero, nom, video, audio })),
});

export class ClientVmix {
  port: number;
  constructor(port: number) { this.port = port; }
  async #appeler(params: Record<string, string | number>): Promise<string> {
    const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
    let r: Response;
    try {
      r = await fetch(`http://127.0.0.1:${this.port}/api/?${q}`.replace(/\?$/, ''), { signal: AbortSignal.timeout(4000), redirect: 'manual' });
      const t = await r.text();
      if (r.ok) return t;
    } catch (e) {
      if ((e as Error).name === 'TimeoutError') throw new Souci('lent', 'vMix met trop de temps à répondre. Réessayez.');
      throw new Souci('absent', "vMix ne répond pas. Vérifiez qu'il est ouvert sur l'ordinateur de la chapelle.");
    }
    if (r.status >= 500 && params.Function) throw new Souci('refus', `vMix a refusé la commande ${params.Function}.`);
    throw new Souci('acces', "vMix refuse l'accès à Régie Live.");
  }
  async lire(): Promise<Lecture> { return lireXml(await this.#appeler({})); }
  async faire(fonction: string, params: Record<string, string | number> = {}): Promise<void> { await this.#appeler({ Function: fonction, ...params }); }
}
