// Connexion ouverte depuis l'ordinateur de la chapelle vers Régie Live. Aucun port n'est ouvert sur internet.
import WebSocket from 'ws';
import { REFUSE, REMPLACE, type VersAgent, type VersServeur } from '../partage/liaison.ts';
import type { Regie } from './regie.ts';
import { Souci } from './vmix.ts';

export type Etat = 'connexion' | 'connecte' | 'refuse';
const SILENCE = 20_000;

export class Liaison {
  etat: Etat = 'connexion';
  #ws: WebSocket | null = null;
  #recu = 0;
  #dernier = '';
  #dernierLe = 0;
  #attente = 1000;
  #minuterie: NodeJS.Timeout | undefined;
  #ferme = false;
  #regie: Regie;
  #adresse: string;
  #jeton: string;
  #surRefus: () => void;

  constructor(regie: Regie, adresse: string, jeton: string, surRefus: () => void) {
    this.#regie = regie; this.#adresse = adresse; this.#jeton = jeton; this.#surRefus = surRefus;
    this.#ouvrir();
  }
  #ouvrir() {
    const ws = this.#ws = new WebSocket(this.#adresse.replace(/^http/, 'ws') + '/api/ordinateur/liaison', { headers: { authorization: 'Bearer ' + this.#jeton }, handshakeTimeout: 10_000, maxPayload: 1024 * 1024 });
    this.#recu = Date.now();
    ws.on('open', () => { this.etat = 'connecte'; this.#attente = 1000; this.#recu = Date.now(); this.#dernier = ''; this.envoyer(); });
    ws.on('message', (d) => {
      this.#recu = Date.now();
      let m: VersAgent;
      try { m = JSON.parse(String(d)) as VersAgent; } catch { return; }
      if (m.type === 'ordre') void this.#regie.executer(m.ordre).then(() => null, (e: Error) => {
        if (!(e instanceof Souci)) console.error(e);
        return e instanceof Souci ? e.message : "L'ordinateur de la chapelle a rencontré un problème. Réessayez.";
      }).then((erreur) => { this.envoyer(true); this.#dire({ type: 'reponse', n: m.n, erreur }); });
    });
    ws.on('error', () => {});
    ws.on('close', (code) => {
      if (this.#ferme || ws !== this.#ws) return;
      if (code === REFUSE || code === REMPLACE) { this.etat = 'refuse'; this.#ferme = true; this.#surRefus(); return; }
      this.etat = 'connexion';
      this.#minuterie = setTimeout(() => this.#ouvrir(), this.#attente * (0.75 + Math.random() / 2));
      this.#attente = Math.min(this.#attente * 2, 15_000);
    });
  }
  #dire(m: VersServeur) { if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(JSON.stringify(m)); }
  /** Envoie l'état s'il a changé, sinon de temps en temps pour montrer que la liaison vit. */
  envoyer(force = false) {
    if (this.#ws?.readyState !== WebSocket.OPEN) return;
    if (Date.now() - this.#recu > SILENCE) return this.#ws.terminate();
    const etat = this.#regie.etat(), texte = JSON.stringify(etat);
    if (!force && texte === this.#dernier && Date.now() - this.#dernierLe < 5000) return;
    this.#dernier = texte; this.#dernierLe = Date.now();
    this.#dire({ type: 'etat', etat });
  }
  fermer() { this.#ferme = true; clearTimeout(this.#minuterie); this.#ws?.terminate(); }
}
