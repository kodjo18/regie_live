import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import type { Live } from '../../partage/modele.ts';
import { api, Erreur } from './api.ts';
import { useDonnees } from './donnees.tsx';
import { guillemets, liveDepuisType, maj1, noms, quand, reglagesDe, resumeVideo, type SaisieLive } from './outils.ts';
import { ecrireBrouillon, lireBrouillon, useAction, useGarde, useRevenir, useSaisie } from './saisie.ts';
import { useDemarrer } from './direct.tsx';
import { SurYouTube } from './youtube.tsx';
import { AlertePublic, BlocAffiche, BlocDate, BlocSujet, BlocTitre, BlocType, estSujet, lignesReglages, SUJETS, type Maj, type Sujet } from './sujets.tsx';
import { Affiche, Dialogue, DialogueQuitter, Formulaire, Options, Recap, Retour, Trace, Vers } from './ui.tsx';

const PERMIS: readonly Sujet[] = ['type', 'titre', 'affiche', 'date', 'lancement', 'video', 'ou', 'detail'];

export function useAnnuler(apres?: () => void) {
  const { etat, recharger, annoncer } = useDonnees(), aller = useNavigate();
  const [cible, setCible] = useState<Live | null>(null);
  const { lancer, occupe, erreur, setErreur } = useAction();
  const dialogue = cible && <Dialogue danger titre="Annuler ce live&nbsp;?" texte={`${guillemets(cible.titre)}, prévu ${quand(cible, etat.maintenant.date)}, sera supprimé${etat.youtube.lives[cible.id]?.lien ? ', ici et sur YouTube' : ''}.`}
    oui="Oui, annuler ce live" non="Non, le garder" occupe={occupe} erreur={erreur?.message} fermer={() => { setCible(null); setErreur(null); }}
    valider={() => void lancer(async () => {
      await api('DELETE', '/lives/' + cible.id);
      await recharger();
      annoncer(`Le live ${guillemets(cible.titre)} est annulé.`);
      setCible(null);
      if (apres) apres(); else void aller('/lives', { replace: true });
    })} />;
  return { demander: setCible, dialogue };
}

export function Lives() {
  const { etat } = useDonnees(), { demander, dialogue } = useAnnuler();
  return <div className="moyen pile">
    <h1>Lives prévus</h1>
    {!etat.lives.length && <p>Aucun live n'est prévu. Appuyez sur le bouton {guillemets('+ Nouveau live')} pour en préparer un.</p>}
    {etat.lives.map((l) => <article key={l.id} className="carte fiche">
      <Affiche de={l} taille="petite" />
      <div className="infos">
        <div className="titre-badge"><h2>{l.titre}</h2>{l.passe ? <span className="badge attention">Heure passée</span> : l.mode !== 'auto' && <span className="badge neutre">À la main</span>}</div>
        <strong>{maj1(quand(l, etat.maintenant.date))}</strong>
        <span className="petit">{l.passe ? (l.mode === 'auto' ? `Ce live n'a pas démarré. ${l.souci ?? ''} ` : "Ce live n'a pas été diffusé par Régie Live. ") + "Démarrez-le depuis sa page, changez sa date ou annulez-le." : `${noms(l.ou)}. ${resumeVideo(l)}`}</span>
        {etat.youtube.lives[l.id]?.erreur && l.ou.includes('yt') && <strong className="erreur">Pas encore à jour sur YouTube</strong>}
      </div>
      <div className="actions deux">
        <Vers to={`/lives/${l.id}`} className="contour" aria-label={'Modifier ' + l.titre}>Modifier</Vers>
        <button className="contour rouge" aria-label={'Annuler ' + l.titre} onClick={() => demander(l)}>Annuler</button>
      </div>
    </article>)}
    {dialogue}
  </div>;
}

const lignes = (v: SaisieLive, base: string, aujourdhui: string) => {
  const r = lignesReglages(v, base);
  return [
    { nom: 'Type de live', valeur: v.typeNom, vers: base + '/type' }, { nom: 'Titre', valeur: v.titre || 'Aucun', vers: base + '/titre' }, r.affiche,
    { nom: 'Démarrage', valeur: v.maintenant ? 'Maintenant' : maj1(quand(v, aujourdhui)) || 'À choisir', vers: base + '/date' },
    ...(v.maintenant ? [] : [{ nom: "À l'heure prévue", valeur: !v.mode || v.mode === 'auto' ? 'Démarre tout seul' : "Quelqu'un appuie sur le bouton", vers: base + '/lancement' }]), r.video, r.ou, r.visible, r.description,
  ];
};
const enSaisie = (l: Live): SaisieLive => ({ ...reglagesDe(l), afficheNom: l.afficheNom, typeId: l.typeId ?? '', typeNom: l.typeNom, date: l.date, heure: l.heure, mode: l.mode });
/** Ce que le serveur attend : les noms affichés ne sont pas envoyés. */
const aEnvoyer = ({ afficheNom: _, typeNom: __, ...d }: Partial<SaisieLive>) => d;

function ChangerSujet({ sujet, initial, cle, parent, enregistrer, bouton, sousTitre }: {
  sujet: Sujet; initial: SaisieLive; cle: string; parent: string; bouton: string; sousTitre: string; enregistrer: (changes: Partial<SaisieLive>, v: SaisieLive) => Promise<void> | void;
}) {
  const { etat } = useDonnees(), revenir = useRevenir();
  const { v, maj, changes, modifie, oublier } = useSaisie(initial, cle);
  const { blocage, liberer } = useGarde(modifie);
  const { occupe, erreur, lancer } = useAction();
  const choisirType = (id: string) => {
    const t = etat.types.find((x) => x.id === id)!;
    maj({ ...liveDepuisType(t, etat), date: v.date, heure: v.heure });
  };
  return <div className="etroit pile">
    <Retour vers={parent}>Retour sans changer</Retour>
    <div className="pile serre"><h1>{SUJETS[sujet].titre}</h1><p>{sousTitre}</p></div>
    <Formulaire erreur={erreur} occupe={occupe} bouton={bouton} champs={[...SUJETS[sujet].champs]} envoyer={() => void lancer(async () => {
      if (modifie) await enregistrer(changes, v);
      oublier(); liberer(); revenir(parent);
    })}>
      <BlocSujet sujet={sujet} v={v} maj={maj as Maj} etat={etat} choisirType={choisirType} />
    </Formulaire>
    <DialogueQuitter blocage={blocage} oublier={oublier} />
  </div>;
}

export function ModifierLive() {
  const { id = '', sujet } = useParams(), [q] = useSearchParams();
  const { etat, recharger, annoncer } = useDonnees(), aller = useNavigate();
  const accueil = q.get('de') === 'accueil', suite = accueil ? '?de=accueil' : '', origine = accueil ? '/' : '/lives';
  const { demander, dialogue } = useAnnuler(() => void aller(origine, { replace: true }));
  const demarrage = useDemarrer();
  const l = etat.lives.find((x) => x.id === id);
  if (!l) return dialogue ? null : <Navigate to={origine} replace />;
  const base = '/lives/' + id;
  if (estSujet(sujet, PERMIS)) return <ChangerSujet key={sujet} sujet={sujet} initial={enSaisie(l)} cle={`regie-live-${id}-${sujet}`} parent={base + suite} bouton="Enregistrer"
    sousTitre={sujet === 'type' ? 'Les réglages du type choisi remplaceront ceux de ce live.' : 'Ce changement concerne seulement ce live.'}
    enregistrer={async (c) => { await api('PATCH', '/lives/' + id, aEnvoyer(c)); await recharger(); annoncer("C'est enregistré."); }} />;
  const v = enSaisie(l);
  return <div className="etroit pile">
    <Retour vers={origine}>{accueil ? "Retour à l'accueil" : 'Retour aux lives prévus'}</Retour>
    <div className="pile serre"><h1>{l.titre}</h1><p>{maj1(quand(l, etat.maintenant.date))}</p></div>
    <AlertePublic v={v} />
    <SurYouTube id={id} />
    <div className="carte"><Recap lignes={lignes(v, base, etat.maintenant.date).map((x) => ({ ...x, vers: x.vers && x.vers + suite }))} /></div>
    {(l.passe || l.mode !== 'auto') && <button className="contour" disabled={!demarrage.pret} onClick={() => demarrage.demander(l)}>Démarrer ce live maintenant</button>}
    {demarrage.dialogue}
    <Terminer vers={origine} />
    <button className="lien rouge" onClick={() => demander(l)}>Annuler ce live</button>
    {dialogue}
  </div>;
}
export function Terminer({ vers }: { vers: string }) {
  const revenir = useRevenir();
  return <button className="principal" onClick={() => revenir(vers)}>Terminé</button>;
}

const ORIGINES: Record<string, [string, string]> = { accueil: ['/', "Retour à l'accueil"], lives: ['/lives', 'Retour aux lives prévus'], parametres: ['/parametres', 'Retour aux paramètres'] };

export function NouveauLive() {
  const { etape: e, sujet } = useParams(), [q] = useSearchParams();
  const { etat, recharger, annoncer } = useDonnees(), aller = useNavigate();
  const de = ORIGINES[q.get('de') ?? ''] ? q.get('de')! : 'accueil', suite = '?de=' + de;
  const [brouillon, setBrouillon] = useState(() => lireBrouillon<SaisieLive>(etat.moi.id));
  // Un type supprimé entre-temps rend le brouillon inutilisable.
  const valable = brouillon && etat.types.some((t) => t.id === brouillon.v.typeId) ? brouillon : null;
  const v = valable?.v ?? liveDepuisType(etat.types[0]!, etat);
  const { occupe, erreur, lancer, setErreur } = useAction();
  const { demander, dialogue, pret, raison } = useDemarrer();
  const etape = Number(e), immediat = !!v.maintenant && pret;
  const garder = (n: SaisieLive, et: number) => { const b = { etape: et, v: n }; ecrireBrouillon(etat.moi.id, b); setBrouillon(b); };
  const oublier = () => { ecrireBrouillon(etat.moi.id, null); setBrouillon(null); };
  useEffect(() => { setErreur(null); if (valable && etape >= 1 && etape <= 3 && valable.etape !== etape) garder(v, etape); }, [etape]);

  if (!e) {
    if (valable) annoncer('Votre live a été gardé. Continuez où vous en étiez.');
    return <Navigate to={`/nouveau/${valable?.etape ?? 1}${suite}`} replace />;
  }
  if (![1, 2, 3].includes(etape) || (etape > 1 && !valable)) return <Navigate to={'/nouveau/1' + suite} replace />;
  if (etape === 3 && estSujet(sujet, PERMIS)) return <ChangerSujet key={sujet} sujet={sujet} initial={v} cle={'regie-nouveau-' + sujet} parent={'/nouveau/3' + suite} bouton="Valider"
    sousTitre={sujet === 'type' ? 'Les réglages du type choisi remplaceront ceux de ce live.' : 'Ce changement concerne seulement ce live.'} enregistrer={(_, n) => garder(n, 3)} />;

  const maj = (c: Partial<SaisieLive>) => garder({ ...v, ...c }, etape);
  const continuer = () => void lancer(async () => {
    if (etape === 1 && !v.titre.trim()) throw new Erreur('Écrivez un titre pour continuer.', 'titre');
    if (etape === 2 && !immediat) {
      if (!v.date || !v.heure) throw new Erreur('Choisissez un jour et une heure.', 'date');
      const m = etat.maintenant;
      if (v.date < m.date) throw new Erreur('Ce jour est déjà passé. Choisissez un autre jour.', 'date');
      if (v.date + v.heure <= m.date + m.heure) throw new Erreur('Cette heure est déjà passée. Choisissez une heure plus tard.', 'date');
      if (etat.lives.some((l) => l.date === v.date && l.heure === v.heure)) throw new Erreur('Un autre live est déjà prévu à ce moment-là.', 'date');
    }
    if (etape < 3) { garder(v, etape + 1); void aller(`/nouveau/${etape + 1}${suite}`, { state: { interne: true } }); return; }
    const { maintenant: _, date, heure, ...r } = aEnvoyer(v);
    if (immediat) {
      const { id } = await api<{ id: string }>('POST', '/lives', { ...r, maintenant: true });
      await recharger();
      ecrireBrouillon(etat.moi.id, null);
      return demander({ ...v, id } as unknown as Live);
    }
    if (v.maintenant) throw new Erreur(`${raison} Choisissez un jour et une heure, ou réessayez plus tard.`);
    await api('POST', '/lives', { ...r, date, heure });
    await recharger();
    annoncer(`C'est enregistré. ${guillemets(v.titre)} ${v.mode === 'main' ? 'est prévu' : 'démarrera tout seul'} ${quand(v, etat.maintenant.date)}.`);
    void aller('/lives', { replace: true });
    ecrireBrouillon(etat.moi.id, null);
  });
  const [origine, texte] = ORIGINES[de]!;
  return <div className="etroit pile">
    {etape === 1 ? <button type="button" className="retour" onClick={() => void aller(origine)}><Trace d="M15 5l-7 7 7 7" /><span>{texte}</span></button> : <Retour vers={`/nouveau/${etape - 1}${suite}`}>Étape précédente</Retour>}
    <div className="pile serre">
      <strong className="gris">Étape {etape} sur 3</strong>
      <div className="barres" aria-hidden="true">{[1, 2, 3].map((n) => <div key={n} className={n <= etape ? 'fait' : ''} />)}</div>
      <h1>{['Quel live préparez-vous\u00a0?', 'Quel jour, à quelle heure\u00a0?', 'Vérifiez avant de valider'][etape - 1]}</h1>
    </div>
    <Formulaire erreur={erreur} occupe={occupe} bouton={etape < 3 ? 'Continuer' : immediat ? 'Démarrer le live' : 'Enregistrer le live'} champs={etape === 1 ? ['titre'] : etape === 2 ? ['date', 'heure'] : []} envoyer={continuer}
      apres={valable && <button type="button" className="lien" onClick={() => { oublier(); void aller('/nouveau/1' + suite); }}>Recommencer à zéro</button>}>
      {etape === 1 && <>
        <BlocType v={v} etat={etat} choisirType={(id) => garder(liveDepuisType(etat.types.find((t) => t.id === id)!, etat), 1)} />
        <BlocTitre v={v} maj={maj as Maj} />
        <BlocAffiche v={v} maj={maj as Maj} />
      </>}
      {etape === 2 && <>
        {pret ? <Options titre={'Quand le démarrer\u00a0?'} choix={[
          { cle: 'plus-tard', nom: 'Plus tard', aide: 'Choisir un jour et une heure', on: !v.maintenant, choisir: () => maj({ maintenant: false }) },
          { cle: 'maintenant', nom: 'Maintenant', aide: 'Juste après la vérification', on: !!v.maintenant, choisir: () => maj({ maintenant: true }) },
        ]} /> : <p className="note">{raison} Vous pouvez préparer ce live pour plus tard.</p>}
        {!immediat && <BlocDate v={v} maj={maj as Maj} etat={etat} />}
      </>}
      {etape === 3 && <><Recap lignes={lignes(v, '/nouveau/3', etat.maintenant.date).map((x) => ({ ...x, vers: x.vers + suite }))} /><AlertePublic v={v} /></>}
    </Formulaire>
    {dialogue}
  </div>;
}
