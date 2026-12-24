import { createContext, use, useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Link, type Blocker } from 'react-router';
import type { Reglages } from '../../partage/modele.ts';
import type { Erreur } from './api.ts';
import { useRevenir } from './saisie.ts';

export const Trace = ({ d, taille = 22, epais = 2.6 }: { d: string; taille?: number; epais?: number }) => (
  <svg aria-hidden="true" width={taille} height={taille} viewBox="0 0 24 24" style={{ flex: 'none' }}>
    <path d={d} fill="none" stroke="currentColor" strokeWidth={epais} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function Retour({ vers, children }: { vers: string; children: ReactNode }) {
  const revenir = useRevenir();
  return <button type="button" className="retour" onClick={() => revenir(vers)}><Trace d="M15 5l-7 7 7 7" /><span>{children}</span></button>;
}
/** Lien vers une page « enfant » : le retour ramènera exactement ici. */
export const Vers = (p: ComponentProps<typeof Link>) => <Link {...p} state={{ interne: true }} />;

const ErreurForm = createContext<Erreur | null>(null);
const useErreur = (champ?: string) => { const e = use(ErreurForm); return e && champ && e.champ === champ ? e.message : ''; };

export function Formulaire({ erreur: recue, occupe, bouton, envoyer, champs, apres, children }: {
  erreur: Erreur | null; occupe: boolean; bouton: string; envoyer: () => void; champs: string[]; apres?: ReactNode; children: ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  // Dès que la personne corrige quelque chose, l'ancien message ne vaut plus.
  const [corrigee, setCorrigee] = useState<Erreur | null>(null), erreur = recue === corrigee ? null : recue;
  useEffect(() => {
    if (erreur) ref.current?.querySelector<HTMLElement>('[aria-invalid=true], [role=alert]')?.scrollIntoView({ block: 'center' });
    if (erreur) ref.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus({ preventScroll: true });
  }, [erreur]);
  return <ErreurForm value={erreur}>
    <form ref={ref} noValidate className="pile" onChange={() => setCorrigee(recue)} onSubmit={(e: FormEvent) => { e.preventDefault(); envoyer(); }}>
      <div className="carte pile" style={{ gap: 24 }}>{children}</div>
      {erreur && !champs.includes(erreur.champ) && <p role="alert" className="erreur">{erreur.message}</p>}
      <button className="principal" disabled={occupe}>{occupe ? 'Un instant…' : bouton}</button>
      {apres}
    </form>
  </ErreurForm>;
}
export function Err({ champ }: { champ: string }) {
  const m = useErreur(champ);
  return m ? <p role="alert" className="erreur" style={{ marginTop: -8 }}>{m}</p> : null;
}

type ChampProps = Omit<ComponentProps<'input'>, 'onChange' | 'value'> & { nom: string; label: ReactNode; aide?: ReactNode; valeur: string; changer: (v: string) => void };
export function Champ({ nom, label, aide, valeur, changer, ...p }: ChampProps) {
  const id = useId(), m = useErreur(nom);
  return <><div className="champ">
    <label htmlFor={id}>{label}</label>
    <input {...p} id={id} name={nom} value={valeur} aria-invalid={!!m} aria-describedby={aide ? id + 'a' : undefined} onChange={(e) => changer(e.target.value)} />
    {aide && <span id={id + 'a'} className="petit">{aide}</span>}
  </div><Err champ={nom} /></>;
}
export function ChampMdp(p: Omit<ChampProps, 'type'>) {
  const [voir, setVoir] = useState(false);
  return <div className="pile serre">
    <Champ {...p} type={voir ? 'text' : 'password'} maxLength={200} autoCapitalize="none" spellCheck={false} />
    <button type="button" className="lien gauche" onClick={() => setVoir(!voir)}>{voir ? 'Cacher le mot de passe' : 'Afficher le mot de passe'}</button>
  </div>;
}
export function Liste({ label, aide, valeur, changer, options }: { label: string; aide?: string; valeur: string; changer: (v: string) => void; options: readonly (readonly [string, string])[] }) {
  return <label className="champ">{label}
    <select value={valeur} onChange={(e) => changer(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    {aide && <span className="petit">{aide}</span>}
  </label>;
}
export interface Choix { cle: string; nom: string; aide?: string; on: boolean; choisir: () => void }
export function Options({ titre, plusieurs, cache, choix }: { titre: string; plusieurs?: boolean; cache?: boolean; choix: Choix[] }) {
  const nom = useId();
  return <fieldset>
    <legend style={cache ? { position: 'absolute', clipPath: 'inset(50%)', width: 1, height: 1, overflow: 'hidden' } : undefined}>{titre}</legend>
    {choix.map((c) => <label key={c.cle} className="option">
      <input type={plusieurs ? 'checkbox' : 'radio'} name={nom} checked={c.on} onChange={c.choisir} />
      <span><strong>{c.nom}</strong>{c.aide && <span className="petit">{c.aide}</span>}</span>
    </label>)}
  </fieldset>;
}
export interface Ligne { nom: string; valeur: string; vers?: string | undefined }
export const Recap = ({ lignes }: { lignes: Ligne[] }) => <dl className="recap">
  {lignes.map((l) => <div key={l.nom}>
    <div><dt>{l.nom}</dt><dd>{l.valeur}</dd></div>
    {l.vers && <Vers to={l.vers} className="lien" aria-label={'Changer : ' + l.nom}>Changer</Vers>}
  </div>)}
</dl>;

export const Affiche = ({ de, taille = '', alt = '' }: { de: Pick<Reglages, 'afficheId' | 'cadre'>; taille?: 'petite' | 'moyenne' | ''; alt?: string }) => de.afficheId
  ? <div className={`affiche ${taille} ${de.cadre}`}><img src={'/api/affiches/' + de.afficheId} alt={alt} /></div> : null;

export function Dialogue({ titre, texte, oui, non, danger, erreur, occupe, valider, fermer }: {
  titre: string; texte: ReactNode; oui: string; non: string; danger?: boolean; erreur?: string | undefined; occupe?: boolean; valider: () => void; fermer: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); fermer(); }}>
    <div className="pile" style={{ gap: 18 }}>
      <h2 id={id}>{titre}</h2>
      <p>{texte}</p>
      {erreur && <p role="alert" className="erreur">{erreur}</p>}
      <button className={danger ? 'danger' : 'principal'} disabled={!!occupe} onClick={valider}>{oui}</button>
      <button className="contour" style={{ minHeight: 60, fontSize: 20 }} autoFocus onClick={fermer}>{non}</button>
    </div>
  </dialog>;
}
export const DialogueQuitter = ({ blocage, oublier }: { blocage: Blocker; oublier: () => void }) => blocage.state === 'blocked'
  ? <Dialogue titre="Quitter sans enregistrer&nbsp;?" texte="Le changement que vous venez de faire sera perdu." oui="Oui, quitter" non="Non, rester ici"
      valider={() => { oublier(); blocage.proceed(); }} fermer={() => blocage.reset()} /> : null;
