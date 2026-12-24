import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Direct } from '../../partage/liaison.ts';
import { NOMS, type Etat, type Live } from '../../partage/modele.ts';
import { api } from './api.ts';
import { useDonnees } from './donnees.tsx';
import { guillemets, hms, minSec, noms, resumeVideo, VISIBILITES } from './outils.ts';
import { useAction } from './saisie.ts';
import { Affiche, Dialogue } from './ui.tsx';

/** Pourquoi un live ne peut pas démarrer maintenant ; vide si tout est prêt. */
export function empechement({ ordinateur: o, direct }: Etat): string {
  if (direct) return 'Un live est déjà en cours.';
  if (!o.lie) return "L'ordinateur de la chapelle n'est pas encore relié.";
  if (!o.relie) return "L'ordinateur de la chapelle ne répond pas.";
  if (o.vmix?.etat === 'acces') return "vMix refuse l'accès à Régie Live.";
  return o.vmix?.etat === 'ok' ? '' : 'vMix ne répond pas.';
}

export function useDemarrer() {
  const { etat, recharger } = useDonnees(), aller = useNavigate();
  const [cible, setCible] = useState<Live | null>(null), { lancer, occupe, erreur, setErreur } = useAction();
  const raison = empechement(etat), l = cible;
  const dialogue = l && <Dialogue titre={'Démarrer le live maintenant\u00a0?'} oui={occupe ? 'Démarrage…' : 'Oui, démarrer'} non="Non, pas encore" occupe={occupe} erreur={erreur?.message}
    texte={<>
      {guillemets(l.titre)} va être diffusé sur {noms(l.ou.filter((x) => x !== 'tt'))}. {resumeVideo(l)}
      {l.ou.includes('yt') && etat.youtube.relie && <> Sur YouTube, il sera <strong>{VISIBILITES[l.visibilite][0].toLowerCase()}</strong>.</>}
      {l.ou.includes('yt') && !etat.youtube.relie && <><br /><br /><strong>Vérifiez dans YouTube&nbsp;:</strong> le titre, l'affiche et le choix {guillemets(VISIBILITES[l.visibilite][0])} ne sont pas envoyés, car la chaîne n'est pas connectée. C'est ce qui est réglé dans YouTube qui compte.</>}
    </>}
    fermer={() => { if (!occupe) { setCible(null); setErreur(null); } }}
    valider={() => void lancer(async () => {
      await api('POST', `/lives/${l.id}/demarrer`);
      await recharger();
      setCible(null);
      void aller('/', { replace: true });
    })} />;
  return { demander: setCible, dialogue, pret: !raison, raison };
}

/** Fait avancer un compteur entre deux nouvelles du serveur. */
function useEcoule(d: Direct, actif: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (!actif) return;
    const debut = Date.now(), t = setInterval(() => setN(Math.floor((Date.now() - debut) / 1000)), 500);
    return () => clearInterval(t);
  }, [d, actif]);
  return n;
}

const ACTIONS = { arret: '/direct/arreter', oublier: '/direct/oublier' } as const;
export function EnDirect({ d }: { d: Direct }) {
  const { etat, recharger, annoncer } = useDonnees(), aller = useNavigate(), { relie, vmix } = etat.ordinateur;
  const [demande, setDemande] = useState<keyof typeof ACTIONS | null>(null), arret = useAction(), geste = useAction();
  const n = useEcoule(d, relie && vmix?.etat === 'ok'), { live: l } = d;
  const reste = Math.max(0, d.reste - n), enLigne = d.sorties.some((s) => s.etat === 'direct'), coupees = d.sorties.filter((s) => s.etat === 'arret');
  const y = etat.youtube.direct, surYt = !!y && d.sorties.some((s) => s.id === 'yt' && s.etat === 'direct');
  // YouTube seul sait ce que voit le public. Un autre endroit en marche compte aussi comme « en direct ».
  const autres = d.sorties.some((s) => s.id !== 'yt' && s.etat === 'direct'), pasEncore = surYt && !autres && (y.etat === 'attente' || y.etat === 'demarrage');
  const agir = (url: string, corps?: object) => void geste.lancer(async () => { await api('POST', url, corps); await recharger(); });
  const bandeau = !relie ? ['LIAISON PERDUE', 'Ce que vous voyez ici est le dernier état connu.', '']
    : d.phase === 'depart' ? ['Démarrage en cours…', surYt && l.intro ? 'YouTube prépare le live. La vidéo commencera quand le public pourra la voir.' : 'Patientez, cela peut prendre une minute. Ne fermez pas vMix.', '']
    : pasEncore ? ['EN ATTENTE', "vMix envoie l'image. YouTube ne la montre pas encore au public.", '']
    : surYt && !autres && y.etat === 'inconnu' ? ['À VÉRIFIER', "vMix envoie l'image, mais YouTube ne répond pas.", '']
    : surYt && !autres && y.etat === 'fini' ? ['TERMINÉ SUR YOUTUBE', 'Le public ne voit plus rien.', '']
    : enLigne ? ['EN DIRECT', (y?.etat === 'direct' ? 'Le public voit ' : 'vMix diffuse ') + (d.phase === 'intro' ? "la vidéo d'introduction." : 'la chapelle.'), 'rouge']
    : d.phase === 'intro' && !coupees.length ? ['EN ATTENTE', 'La vidéo est jouée. Le public ne voit encore rien.', '']
    : coupees.length ? ['DIFFUSION ARRÊTÉE', 'Le public ne voit plus rien.', ''] : ['EN ATTENTE', 'La diffusion démarre.', ''];
  return <section className="carte encours">
    <div role="status" className={'bandeau ' + bandeau[2]}><strong>{bandeau[0]}</strong><span>{bandeau[1]}</span></div>
    <div className="pile">
      <h1>{l.titre}</h1>
      <Affiche de={l} taille="moyenne" />
      {!relie && <div role="alert" className="alerte pile serre">
        <strong>L'ordinateur de la chapelle ne répond plus</strong>
        <span>Le live continue peut-être&nbsp;: la vidéo et le passage à la chapelle se font sur place. Vérifiez sur YouTube, et demandez à une personne sur place de regarder l'ordinateur et internet.</span>
      </div>}
      {relie && vmix?.etat !== 'ok' && <div role="alert" className="alerte"><strong>vMix ne répond plus.</strong> Demandez à une personne sur place de vérifier que vMix est ouvert.</div>}
      {relie && surYt && y.muet && <div role="alert" className="alerte"><strong>YouTube ne reçoit rien.</strong> vMix dit envoyer l'image, mais elle n'arrive pas. Dans vMix, vérifiez que la sortie {d.sorties.find((s) => s.id === 'yt')!.sortie} est réglée sur {guillemets('Custom RTMP Server')}, et vérifiez internet.</div>}
      {surYt && y.etat === 'fini' && <div role="alert" className="alerte"><strong>Ce live a été terminé dans YouTube.</strong> Il ne peut pas reprendre. Arrêtez-le ici, puis préparez un nouveau live.</div>}
      {surYt && y.etat === 'inconnu' && <div role="alert" className="alerte"><strong>YouTube ne répond pas à Régie Live.</strong> Le live continue peut-être. Vérifiez sur YouTube.</div>}
      {surYt && y.sante === 'bad' && <div role="alert" className="alerte"><strong>L'image arrive mal sur YouTube.</strong> Vérifiez internet à la chapelle.</div>}
      {relie && coupees.map((s) => <div key={s.id} role="alert" className="alerte pile" style={{ gap: 12 }}>
        <span><strong>{NOMS[s.id]} s'est arrêté.</strong>{enLigne && ' Le live continue ailleurs.'}</span>
        <button className="contour" disabled={geste.occupe || vmix?.etat !== 'ok'} onClick={() => agir('/direct/relancer', { ou: s.id })}>Relancer {NOMS[s.id]}</button>
      </div>)}
      {relie && d.phase === 'intro' && <>
        <div className="pile serre">
          <div className="compteur"><span>{l.video}</span><span>Reste {minSec(reste)}</span></div>
          <progress aria-label="Avancement de la vidéo" max={d.duree || 1} value={d.duree - reste} />
        </div>
        <button className="contour" style={{ minHeight: 60, fontSize: 20 }} disabled={geste.occupe} onClick={() => agir('/direct/passer')}>Passer à la chapelle maintenant</button>
      </>}
      {d.phase === 'direct' && d.depuis !== null && <div className="compteur note"><span>Durée du live</span><span>{hms(d.depuis + (enLigne ? n : 0))}</span></div>}
      {y && <p><a href={y.lien} target="_blank" rel="noreferrer">Regarder le live sur YouTube</a></p>}
      {geste.erreur && <p role="alert" className="erreur">{geste.erreur.message}</p>}
      {relie ? <button className="contour rouge stop" onClick={() => setDemande('arret')}>Arrêter le live</button>
        : <button className="lien rouge" onClick={() => setDemande('oublier')}>Retirer ce live de l'écran</button>}
      {d.phase === 'intro' && <div className="note pile" style={{ gap: 4 }}>
        <strong>À la fin de la vidéo, automatiquement&nbsp;:</strong>
        <span>l'image passe sur {guillemets(l.image)}&nbsp;;</span>
        {l.son && <span>le son {guillemets(l.son)} revient.</span>}
      </div>}
    </div>
    {demande && <Dialogue danger titre={demande === 'arret' ? 'Arrêter le live\u00a0?' : 'Retirer ce live de l\'écran\u00a0?'}
      texte={demande === 'arret' ? `La diffusion sera terminée pour tout le monde.${y ? ' Vous ne pourrez pas la reprendre.' : ''}` : "Cela n'arrête pas la diffusion. Faites-le seulement si vous savez que le live est terminé. S'il continue, il réapparaîtra dès que l'ordinateur répondra. S'il est fini, terminez-le aussi dans YouTube."}
      oui={arret.occupe ? 'Un instant…' : demande === 'arret' ? 'Oui, arrêter le live' : 'Oui, le retirer'} non={demande === 'arret' ? 'Non, continuer le live' : 'Non, le garder'}
      occupe={arret.occupe} erreur={arret.erreur?.message} fermer={() => { if (!arret.occupe) { setDemande(null); arret.setErreur(null); } }}
      valider={() => void arret.lancer(async () => {
        await api('POST', ACTIONS[demande]);
        await recharger();
        annoncer(demande === 'arret' ? y ? "L'arrêt est fait dans vMix. YouTube termine le live de son côté." : 'Le live est bien terminé.' : "Le live est retiré de l'écran.");
        void aller('/', { replace: true });
      })} />}
  </section>;
}
