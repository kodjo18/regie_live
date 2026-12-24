import { trouverSource, type Source } from '../../partage/liaison.ts';
import { NOMS, type Cles, type Etat, type Live, type Plateforme, type Reglages } from '../../partage/modele.ts';
import { envoyerAffiche } from './api.ts';
import { useDonnees } from './donnees.tsx';
import { useAction } from './saisie.ts';
import { Affiche, Champ, Err, Liste, Options } from './ui.tsx';
import { guillemets, JOURS, noms, quand, VISIBILITES } from './outils.ts';

export type Valeurs = Reglages & { afficheNom: string | null; nom?: string; jour?: number | null; heure: string; date?: string; typeId?: string | null; typeNom?: string; mode?: Live['mode'] };
export type Maj = (c: Partial<Valeurs>) => void;
interface Props { v: Valeurs; maj: Maj; pourType?: boolean }

/** Une page « Changer » ne montre qu'un seul de ces sujets. */
export const SUJETS = {
  type: { titre: 'Type de live', champs: ['typeId'] },
  nom: { titre: 'Nom et titre', champs: ['nom', 'titre'] },
  titre: { titre: 'Titre du live', champs: ['titre'] },
  affiche: { titre: 'Affiche', champs: ['affiche'] },
  date: { titre: 'Jour et heure', champs: ['date', 'heure'] },
  lancement: { titre: "À l'heure prévue", champs: ['mode'] },
  jour: { titre: 'Jour et heure habituels', champs: ['heure'] },
  video: { titre: 'Vidéo au début du live', champs: ['video', 'image', 'son'] },
  ou: { titre: 'Où diffuser', champs: ['ou'] },
  detail: { titre: 'Description et visibilité', champs: ['description'] },
} as const;
export type Sujet = keyof typeof SUJETS;
export const estSujet = (s: string | undefined, permis: readonly Sujet[]): s is Sujet => permis.includes(s as Sujet);

export const BlocNom = ({ v, maj }: Props) => <Champ nom="nom" label="Nom de ce type de live" maxLength={40} valeur={v.nom ?? ''} changer={(nom) => maj({ nom })} />;
export const BlocTitre = ({ v, maj, pourType }: Props) => <Champ nom="titre" label={pourType ? 'Titre proposé' : 'Titre du live'} maxLength={100} valeur={v.titre} changer={(titre) => maj({ titre })}
  aide={pourType ? 'Vous pourrez le changer pour chaque live.' : "C'est le nom que le public verra."} />;

export function BlocAffiche({ v, maj, pourType }: Props) {
  const { occupe, erreur, lancer } = useAction();
  return <div className="pile" style={{ gap: 14 }}>
    <span><strong>Affiche de l'évènement</strong> <span className="gris">(facultatif)</span></span>
    {v.afficheId && <><Affiche de={v} alt="Aperçu de la miniature" /><span className="petit">Voici la miniature du live sur YouTube.</span></>}
    <label className="contour choix-image" aria-busy={occupe}>{occupe ? "Envoi de l'image…" : v.afficheId ? 'Choisir une autre image' : 'Choisir une image'}
      <input type="file" name="affiche" accept="image/jpeg,image/png,image/webp" disabled={occupe} aria-label="Choisir l'affiche" onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void lancer(async () => { const a = await envoyerAffiche(f); maj({ afficheId: a.id, afficheNom: a.nom }); });
      }} />
    </label>
    {erreur && <p role="alert" className="erreur">{erreur.message}</p>}
    <Err champ="affiche" />
    <span className="petit">{pourType ? 'Elle sera proposée pour chaque nouveau live de ce type.' : v.afficheId ? "L'image est mise à la bonne taille toute seule." : 'Une photo de votre téléphone ou de votre ordinateur. Sans affiche, YouTube choisit une image tout seul.'}</span>
    {v.afficheId && <>
      <Options titre="Comment la montrer&nbsp;?" choix={[
        { cle: 'entiere', nom: 'Affiche entière', aide: "Rien n'est coupé, avec des bandes sur les côtés si besoin", on: v.cadre === 'entiere', choisir: () => maj({ cadre: 'entiere' }) },
        { cle: 'remplie', nom: 'Remplir tout le cadre', aide: 'Sans bandes, mais les bords peuvent être coupés', on: v.cadre === 'remplie', choisir: () => maj({ cadre: 'remplie' }) },
      ]} />
      <button type="button" className="lien rouge" onClick={() => maj({ afficheId: null, afficheNom: null, cadre: 'entiere' })}>Retirer l'affiche</button>
    </>}
  </div>;
}

export function BlocDate({ v, maj, etat }: Props & { etat: Etat }) {
  return <>
    <div className="cote">
      <div className="pile serre"><Champ nom="date" type="date" label="Jour" min={etat.maintenant.date} valeur={v.date ?? ''} changer={(date) => maj({ date })} /></div>
      <div className="pile serre"><Champ nom="heure" type="time" label="Heure" valeur={v.heure} changer={(heure) => maj({ heure })} /></div>
    </div>
    {v.date && v.heure && <p className="note">{v.mode === 'main' ? 'Vous démarrerez le live vous-même' : 'Le live démarrera tout seul'} <strong>{quand({ date: v.date, heure: v.heure }, etat.maintenant.date)}</strong>. L'ordinateur de la chapelle devra être allumé, avec vMix ouvert.</p>}
  </>;
}
const BlocLancement = ({ v, maj }: Props) => <>
  <Options cache titre="À l'heure prévue" choix={[
    { cle: 'auto', nom: 'Le live démarre tout seul', aide: "Vous n'avez rien à faire", on: !v.mode || v.mode === 'auto', choisir: () => maj({ mode: 'auto' }) },
    { cle: 'main', nom: "Quelqu'un appuie sur le bouton", aide: "Utile si l'heure du début n'est pas sûre", on: v.mode === 'main' || v.mode === 'tente', choisir: () => maj({ mode: 'main' }) },
  ]} />
  <Err champ="mode" />
</>;
const BlocJour = ({ v, maj }: Props) => <div className="cote">
  <Liste label="Jour" valeur={v.jour == null ? '' : String(v.jour)} changer={(j) => maj({ jour: j === '' ? null : Number(j) })}
    options={[['', 'Pas de jour fixe'], ...[1, 2, 3, 4, 5, 6, 0].map((n) => [String(n), JOURS[n]!] as const)]} />
  <div className="pile serre"><Champ nom="heure" type="time" label="Heure" valeur={v.heure} changer={(heure) => maj({ heure })} /></div>
</div>;

/** Une liste quand vMix répond, sinon le nom à écrire. */
function ChoixSource({ champ, label, aide, v, maj, garder, vide }: Props & { champ: keyof Cles; label: string; aide?: string; garder: (s: Source) => boolean; vide?: string }) {
  const vmix = useDonnees().etat.ordinateur.vmix, { [champ]: _, ...autres } = v.cles ?? {};
  if (vmix?.etat !== 'ok') return <Champ nom={champ} label={label} maxLength={200} valeur={v[champ]} changer={(nom) => maj({ [champ]: nom, cles: autres })} aide={aide} />;
  const choisie = trouverSource(vmix.sources, v[champ], v.cles?.[champ]), options = vmix.sources.filter((s) => garder(s) || s === choisie);
  return <>
    <Liste label={label} valeur={choisie?.cle ?? (v[champ] ? '?' : '')} {...(aide ? { aide } : {})}
      changer={(cle) => { const s = options.find((x) => x.cle === cle); if (cle !== '?') maj({ [champ]: s?.nom ?? '', cles: s ? { ...autres, [champ]: s.cle } : autres }); }}
      options={[...(v[champ] && !choisie ? [['?', `${v[champ]} (absent de vMix)`] as const] : []), ...(vide || !v[champ] ? [['', vide ?? 'Choisissez'] as const] : []), ...options.map((s) => [s.cle, s.nom] as const)]} />
    {v[champ] && !choisie && <p className="alerte">{guillemets(v[champ])} n'est pas dans vMix en ce moment. Choisissez-en un autre, ou ouvrez le bon projet dans vMix.</p>}
    <Err champ={champ} />
  </>;
}
function NoteNoms() {
  const { relie, vmix } = useDonnees().etat.ordinateur;
  if (vmix?.etat === 'ok') return null;
  return <p className="note">{relie ? 'vMix ne répond pas' : "L'ordinateur de la chapelle ne répond pas"}. Écrivez les noms exactement comme dans vMix, ou revenez quand il répondra pour choisir dans une liste.</p>;
}
const BlocVideo = ({ v, maj }: Props) => <>
  <Options cache titre="Vidéo au début du live" choix={[
    { cle: 'oui', nom: 'Oui, commencer par une vidéo', aide: 'Puis passer à la chapelle automatiquement', on: v.intro, choisir: () => maj({ intro: true }) },
    { cle: 'non', nom: 'Non, montrer la chapelle directement', aide: 'Sans vidéo avant', on: !v.intro, choisir: () => maj({ intro: false }) },
  ]} />
  <NoteNoms />
  {v.intro && <>
    <ChoixSource champ="video" label={'Quelle vidéo jouer au début\u00a0?'} v={v} maj={maj} garder={(s) => s.video} />
    <ChoixSource champ="son" label={'Quel son couper pendant la vidéo\u00a0?'} v={v} maj={maj} garder={(s) => s.audio && !s.video} vide="Aucun" aide="Il reviendra tout seul à la fin de la vidéo." />
  </>}
  <ChoixSource champ="image" label={v.intro ? 'Quelle image montrer après la vidéo\u00a0?' : 'Quelle image montrer\u00a0?'} v={v} maj={maj} garder={() => true} />
  {v.intro && <>
    <Liste label="Comment passer à cette image&nbsp;?" valeur={v.transition} changer={(t) => maj({ transition: t as Reglages['transition'] })} options={[['fondu', 'En fondu (doux)'], ['direct', 'Directement']]} />
    <Liste label="Quand commencer la diffusion&nbsp;?" valeur={v.depart} changer={(d) => maj({ depart: d as Reglages['depart'] })} options={[['debut', 'Dès le début de la vidéo'], ['fin', 'À la fin de la vidéo']]} />
  </>}
</>;

/** Seul YouTube peut être privé : prévenir si un live non public part aussi ailleurs. */
export function AlertePublic({ v }: { v: Reglages }) {
  const publics = v.ou.filter((x) => x !== 'yt');
  if (v.visibilite === 'public' || !v.ou.includes('yt') || !publics.length) return null;
  return <p className="alerte"><strong>Attention&nbsp;:</strong> ce live n'est pas public sur YouTube, mais il le sera sur {noms(publics)}. Pour un essai, gardez seulement YouTube.</p>;
}
function BlocOu({ v, maj, etat }: Props & { etat: Etat }) {
  const y = etat.youtube, aide = (x: Plateforme) => ({ yt: y.perdu ? 'À reconnecter dans Paramètres' : y.relie ? y.chaine : 'Pas encore connecté\u00a0: réglages de vMix', fb: 'Toujours public', tt: 'À lancer à la main dans TikTok, toujours public' })[x];
  const visibles = etat.plateformes.filter((p) => p.id !== 'tt' || p.actif || v.ou.includes('tt'));
  return <>
    <Options plusieurs titre="Choisissez un ou plusieurs endroits" choix={visibles.map(({ id }) => {
      const on = v.ou.includes(id);
      return { cle: id, nom: NOMS[id], aide: aide(id), on, choisir: () => maj({ ou: visibles.map((p) => p.id).filter((y) => (y === id ? !on : v.ou.includes(y))) }) };
    })} />
    <Err champ="ou" />
    <AlertePublic v={v} />
  </>;
}
const BlocDetail = ({ v, maj }: Props) => <>
  <label className="champ"><span>Description <span className="petit">(facultatif)</span></span>
    <textarea name="description" rows={4} maxLength={5000} value={v.description} onChange={(e) => maj({ description: e.target.value })} /></label>
  <Options titre="Qui peut voir le live sur YouTube&nbsp;?" choix={(Object.keys(VISIBILITES) as Reglages['visibilite'][]).map((k) => (
    { cle: k, nom: VISIBILITES[k][0], aide: VISIBILITES[k][1], on: v.visibilite === k, choisir: () => maj({ visibilite: k }) }))} />
  <AlertePublic v={v} />
</>;

export function BlocSujet({ sujet, etat, choisirType, ...p }: Props & { sujet: Sujet; etat: Etat; choisirType?: (id: string) => void }) {
  switch (sujet) {
    case 'type': return <BlocType {...p} etat={etat} choisirType={choisirType!} />;
    case 'nom': return <><BlocNom {...p} /><BlocTitre {...p} /></>;
    case 'titre': return <BlocTitre {...p} />;
    case 'affiche': return <BlocAffiche {...p} />;
    case 'date': return <BlocDate {...p} etat={etat} />;
    case 'lancement': return <BlocLancement {...p} />;
    case 'jour': return <BlocJour {...p} />;
    case 'video': return <BlocVideo {...p} />;
    case 'ou': return <BlocOu {...p} etat={etat} />;
    case 'detail': return <BlocDetail {...p} />;
  }
}
export const BlocType = ({ v, etat, choisirType }: { v: Valeurs; etat: Etat; choisirType: (id: string) => void }) => <Options titre="Type de live" choix={etat.types.map((t) => (
  { cle: t.id, nom: t.nom, aide: t.intro ? 'Vidéo\u00a0: ' + t.video : 'Sans vidéo au début', on: v.typeId === t.id, choisir: () => choisirType(t.id) }))} />;

export const lignesReglages = (v: Valeurs, base: string) => ({
  affiche: { nom: 'Affiche', valeur: v.afficheNom ?? 'Aucune', vers: base + '/affiche' },
  video: { nom: 'Vidéo au début', valeur: v.intro ? `${v.video}, puis ${v.image}` : 'Pas de vidéo', vers: base + '/video' },
  ou: { nom: 'Où diffuser', valeur: noms(v.ou), vers: base + '/ou' },
  visible: { nom: 'Visible sur YouTube', valeur: VISIBILITES[v.visibilite][0], vers: base + '/detail' },
  description: { nom: 'Description', valeur: v.description || 'Aucune', vers: base + '/detail' },
});
export const pourLesProchains = (nom: string) => `Pour tous les prochains lives ${guillemets(nom)}.`;
