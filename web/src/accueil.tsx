import { manques } from '../../partage/liaison.ts';
import { NOMS, type Live } from '../../partage/modele.ts';
import { api } from './api.ts';
import { empechement, EnDirect, useDemarrer } from './direct.tsx';
import { useDonnees } from './donnees.tsx';
import { dansMinutes, guillemets, heureFr, manquesA, maj1, prochains, quand, resumeVideo } from './outils.ts';
import { useAction } from './saisie.ts';
import { Affiche, Vers } from './ui.tsx';
import { SurYouTube } from './youtube.tsx';

const SIGNES = { ok: ['#1E7145', 'M9 16.5l5 5 9-11'], direct: ['#A61B1B', 'M9 16.5l5 5 9-11'], pause: ['#5A6E7F', 'M12.5 10v12M19.5 10v12'], alerte: ['#A65300', 'M16 8v10M16 23.5v.1'] } as const;
const Ligne = ({ nom, valeur, signe }: { nom: string; valeur: string; signe: keyof typeof SIGNES }) => <li>
  <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" style={{ flex: 'none' }}><circle cx="16" cy="16" r="16" fill={SIGNES[signe][0]} />
    <path d={SIGNES[signe][1]} fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
  <span><span className="petit">{nom}</span><strong>{valeur}</strong></span>
</li>;

function Panne() {
  const { etat } = useDonnees(), { lie, relie, vmix } = etat.ordinateur, chef = etat.moi.role === 'responsable';
  if (vmix?.etat === 'ok') return null;
  if (!lie) return <div className="alerte pile serre">
    <strong>L'ordinateur de la chapelle n'est pas encore relié</strong>
    <span>Vous pouvez préparer vos lives, mais pas les démarrer. {!chef && 'Une personne responsable peut le relier dans Paramètres.'}</span>
    {chef && <Vers to="/parametres/ordinateur" className="contour">Relier l'ordinateur</Vers>}
  </div>;
  return <div role="alert" className="alerte pile serre">
    <strong>{!relie ? "L'ordinateur de la chapelle ne répond pas" : vmix?.etat === 'acces' ? "vMix refuse l'accès à Régie Live" : 'vMix ne répond pas'}</strong>
    <span>Le live ne peut pas démarrer pour le moment. Demandez à une personne sur place de&nbsp;:</span>
    <ol className="liste">
      {!relie && <><li>vérifier que l'ordinateur est allumé&nbsp;;</li><li>vérifier qu'il est relié à internet&nbsp;;</li><li>ouvrir le programme Régie Live.</li></>}
      {relie && vmix?.etat !== 'acces' && <><li>ouvrir le logiciel vMix&nbsp;;</li><li>ouvrir le bon projet.</li></>}
      {vmix?.etat === 'acces' && <><li>ouvrir Settings, puis Web Controller, dans vMix&nbsp;;</li><li>cocher {'«\u00a0Allow software on this computer access without login\u00a0»'}.</li></>}
    </ol>
    <span>Cette page se mettra à jour toute seule.</span>
  </div>;
}

/** Tout ce qui concerne le départ automatique : problème avant l'heure, retard, live manqué. */
function AlertesDepart({ demarrer }: { demarrer: (l: Live) => void }) {
  const { etat, recharger } = useDonnees(), { lancer, occupe } = useAction(), { plan: p, ordinateur: o } = etat;
  const pret = !empechement(etat), manque = p && etat.lives.find((l) => l.id === p.id);
  // Avant l'heure, les pannes de l'ordinateur et les sources absentes ont déjà leur propre message plus bas.
  const dejaDit = !etat.direct && p && p.dans > 0 && (o.vmix?.etat !== 'ok' || etat.youtube.perdu || (manque && manque.id === prochains(etat.lives)[0]?.id && manques(manque, o.vmix.sources).length > 0));
  return <>
    {p && p.soucis.length > 0 && !dejaDit && <div role="alert" className="alerte pile serre">
      <strong>{p.dans > 0 ? `${guillemets(p.titre)} démarre ${dansMinutes(p.dans)}. À corriger avant\u00a0:` : `${guillemets(p.titre)} n'a pas encore pu démarrer`}</strong>
      {p.soucis.map((s) => <span key={s}>{s}</span>)}
      {(etat.direct || p.id !== prochains(etat.lives)[0]?.id) && <Vers to={`/lives/${p.id}?de=accueil`} className="contour">Voir ce live</Vers>}
      {p.dans <= 0 && <span>Régie Live réessaie tout seul jusqu'à {heureFr(p.jusqua)}.</span>}
    </div>}
    {manquesA(etat.lives).map((l) => <div key={l.id} role="alert" className="alerte pile serre">
      <strong>{guillemets(l.titre)} n'a pas démarré</strong>
      <span>Il était prévu {quand(l, etat.maintenant.date)}. {l.souci ?? "Régie Live était arrêté ou l'ordinateur était en veille à ce moment-là."}</span>
      <button className="contour" disabled={!pret} onClick={() => demarrer(l)}>Le démarrer maintenant</button>
      <Vers to={`/lives/${l.id}/date?de=accueil`} className="contour">Choisir un autre moment</Vers>
      <button className="lien gauche" disabled={occupe} onClick={() => void lancer(async () => { await api('POST', `/lives/${l.id}/vu`, {}); await recharger(); })}>J'ai compris</button>
    </div>)}
  </>;
}
/** Dit ce qui se passera à l'heure prévue, et permet d'attendre si l'évènement prend du retard. */
function Depart({ l }: { l: Live }) {
  const { etat, recharger } = useDonnees(), { lancer, occupe, erreur } = useAction(), p = etat.plan?.id === l.id ? etat.plan : null, m = etat.maintenant;
  const changer = (mode: Live['mode']) => void lancer(async () => { await api('PATCH', '/lives/' + l.id, { mode }); await recharger(); });
  const avenir = l.date + l.heure > m.date + m.heure;
  return <div className="note pile serre">
    {l.mode === 'auto' ? <><strong>{!p ? 'Il démarrera tout seul.' : p.dans > 0 ? `Il démarre tout seul ${dansMinutes(p.dans)}.` : 'Démarrage en cours…'}</strong>
      {p && <button className="contour" disabled={occupe} onClick={() => changer('main')}>Attendre, je le démarrerai moi-même</button>}</>
      : <><strong>Il ne démarrera pas tout seul.</strong><span>Appuyez sur {guillemets('Démarrer le live maintenant')} le moment venu.</span>
        {avenir && <button className="lien gauche" disabled={occupe} onClick={() => changer('auto')}>Le démarrer tout seul à {heureFr(l.heure)}</button>}</>}
    {erreur && <span role="alert" className="erreur">{erreur.message}</span>}
  </div>;
}

export function Accueil() {
  const { etat, recharger } = useDonnees(), { demander, dialogue } = useDemarrer(), { lancer } = useAction();
  const lives = prochains(etat.lives), l = lives[0], d = etat.direct, { lie, relie, vmix } = etat.ordinateur, vmixOk = vmix?.etat === 'ok', y = etat.youtube;
  const manque = l && vmixOk ? manques(l, vmix.sources) : [];
  const ou = d ? d.sorties.map((s) => s.id) : l ? l.ou : etat.plateformes.filter((p) => p.id !== 'tt').map((p) => p.id);
  return <div className="accueil">
    {d ? <div className="pile"><AlertesDepart demarrer={demander} /><EnDirect d={d} /></div> : <section className="carte pile">
      {etat.echec && <div role="alert" className="alerte pile serre">
        <strong>Le dernier live n'a pas marché</strong><span>{etat.echec}</span>
        <button className="lien gauche" onClick={() => void lancer(async () => { await api('DELETE', '/echec'); await recharger(); })}>J'ai compris</button>
      </div>}
      {y.aFinir.map((x) => <div key={x.lien} role="status" className="alerte"><strong>YouTube n'a pas encore confirmé la fin de {'«\u00a0' + x.titre + '\u00a0»'}.</strong> Régie Live réessaie tout seul. <a href={x.lien} target="_blank" rel="noreferrer">Vérifier sur YouTube</a></div>)}
      {y.perdu && <div role="alert" className="alerte pile serre"><strong>YouTube est à reconnecter</strong><span>L'accès à la chaîne a expiré ou a été retiré.{etat.moi.role !== 'responsable' && ' Demandez à une personne responsable.'}</span>
        {etat.moi.role === 'responsable' && <Vers to="/parametres/diffusion/yt" className="contour">Reconnecter YouTube</Vers>}</div>}
      <AlertesDepart demarrer={demander} />
      <Panne />
      {l ? <>
        <Affiche de={l} taille="moyenne" />
        <div className="pile" style={{ gap: 6 }}>
          <strong className="gris">Prochain live</strong>
          <h1>{l.titre}</h1>
          <span style={{ fontSize: 20 }}>{maj1(quand(l, etat.maintenant.date))}</span>
        </div>
        <p>{resumeVideo(l)}</p>
        <Depart l={l} />
        <SurYouTube id={l.id} />
        {manque.length > 0 && <div role="alert" className="alerte pile serre">
          <strong>À corriger avant de démarrer</strong>
          {manque.map((m) => <span key={m.champ}>{m.texte}</span>)}
          <Vers to={`/lives/${l.id}/video?de=accueil`} className="contour">Choisir dans la liste</Vers>
        </div>}
        <button className="principal geant" disabled={!!empechement(etat) || manque.length > 0} onClick={() => demander(l)}>Démarrer le live maintenant</button>
        <Vers to={`/lives/${l.id}?de=accueil`} className="contour" style={{ minHeight: 56 }}>Modifier ce live</Vers>
        {lives.length > 1 && <Vers to="/lives" className="lien">Voir les {lives.length} lives prévus</Vers>}
      </> : <>
        <h1>Aucun live prévu</h1>
        <p>Préparez un live pour le lancer tout de suite ou pour plus tard.</p>
        <Vers to="/nouveau?de=accueil" className="principal">Préparer un live</Vers>
      </>}
    </section>}
    <aside className="carte">
      <h2>État de la régie</h2>
      <ul className="etats">
        <Ligne nom="Ordinateur de la chapelle" valeur={relie ? 'Connecté' : lie ? 'Ne répond pas' : 'Pas encore relié'} signe={relie ? 'ok' : lie ? 'alerte' : 'pause'} />
        {lie && <Ligne nom="vMix" valeur={vmixOk ? 'Ouvert' : relie ? 'Ne répond pas' : 'Inconnu'} signe={vmixOk ? 'ok' : 'alerte'} />}
        {ou.map((id) => {
          const s = d?.sorties.find((x) => x.id === id);
          if (id === 'yt' && s?.etat === 'direct' && y.direct) {
            const [valeur, signe] = ({ attente: ['Pas encore visible', 'pause'], demarrage: ['Démarrage', 'pause'], direct: ['En direct', 'direct'], fini: ['Terminé', 'alerte'], inconnu: ['Inconnu', 'alerte'] } as const)[y.direct.etat];
            return <Ligne key={id} nom="YouTube" valeur={valeur} signe={signe} />;
          }
          if (id === 'yt' && !s && (y.perdu || !y.relie)) return <Ligne key={id} nom="YouTube" valeur={y.perdu ? 'À reconnecter' : 'Chaîne pas encore connectée'} signe={y.perdu ? 'alerte' : 'pause'} />;
          return <Ligne key={id} nom={NOMS[id]} valeur={!s ? 'Hors ligne' : !relie ? 'Inconnu' : { attente: 'En attente', direct: 'Envoyé par vMix', arret: 'Arrêté' }[s.etat]}
            signe={!s ? 'pause' : !relie || s.etat === 'arret' ? 'alerte' : s.etat === 'direct' ? 'direct' : 'pause'} />;
        })}
        {d?.live.son && <Ligne nom={'Son\u00a0: ' + d.live.son} valeur={!relie || d.son === 'inconnu' ? 'Inconnu' : d.son === 'active' ? 'Activé' : 'Coupé'} signe={!relie || d.son === 'inconnu' ? 'alerte' : d.son === 'active' ? 'ok' : 'pause'} />}
      </ul>
    </aside>
    {dialogue}
  </div>;
}
