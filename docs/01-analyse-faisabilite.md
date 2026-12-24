# Analyse de faisabilité : pilotage de live vMix et YouTube

Date : 23/12/2026. Basée sur la documentation officielle de vMix 28 et de l'API YouTube Live. Rien n'a encore été testé sur le PC de l'église.

## Verdict

**Le projet est faisable.** Toutes les commandes demandées existent dans vMix et dans YouTube. Trois points du cahier des charges sont à ajuster (voir plus bas), et la fiabilité dépendra surtout du PC vMix et de la connexion internet de l'église.

## Faisabilité par module

| Module | Faisable | Ce qui le permet | Point d'attention |
|---|---|---|---|
| 1. Paramètres YouTube | Oui | Création, modification, liaison à un flux permanent et clôture par l'API | Titre : 100 caractères max. Description : 5 000 max |
| 2. Lancement manuel | Oui | `StartStreaming`, `StopStreaming`, puis passage de la diffusion à `complete` | Le statut « En direct » doit être lu chez YouTube, pas seulement chez vMix |
| 3. Programmation | Oui | `scheduledStartTime` et un planificateur côté serveur | Le PC vMix doit être allumé, vMix ouvert avec le bon projet |
| 4. Vidéo d'intro puis chapelle | Oui | `Restart`, `Play`, `AudioOff`, `AudioOn`, `CutDirect`, `Fade`, et l'état XML | Prévoir une sécurité pour ne jamais laisser le son coupé |

Quota YouTube : chaque appel utilisé coûte 1 unité, pour 10 000 unités par jour par défaut. Ce n'est pas un obstacle si l'on interroge YouTube toutes les 10 à 15 secondes pendant un live seulement.

## Ajustements recommandés au cahier des charges

### 1. Plusieurs lives programmés et démarrage automatique
Une même clé de flux peut être liée à plusieurs diffusions. Mais si plusieurs lives à venir ont tous `enableAutoStart: true` sur la même clé, la documentation ne dit pas lequel démarrera. **Proposition :** créer les fiches à l'avance sans les lier, puis lier uniquement le live concerné quelques minutes avant l'envoi du flux. `enableAutoStart` n'est modifiable que tant que le flux est inactif et que le live n'a pas commencé.

### 2. Le tunnel ne doit pas exposer vMix directement
Ouvrir le port 8088 sur internet donnerait le contrôle de vMix à quiconque trouve l'adresse. vMix limite d'ailleurs l'accès au réseau local par défaut. **Proposition :** un petit programme (« agent ») sur le PC vMix, qui parle à vMix en local et ouvre lui-même une connexion sortante chiffrée vers le serveur.

Cet agent exécute aussi la séquence vidéo puis chapelle **sur place** : si internet coupe pendant la vidéo, la bascule et le retour du son se font quand même.

### 3. Connexion Google
Tant que le projet Google est en statut « Testing », le jeton expire au bout de **7 jours**. Il faut passer le projet en « Production ». Un jeton inutilisé pendant 6 mois expire aussi. L'application doit donc prévenir clairement quand la chaîne est à reconnecter.

## Risques et parades

| Risque | Parade |
|---|---|
| PC éteint ou vMix fermé à l'heure prévue | Vérification automatique avant l'heure (par exemple 30 min), avec alerte |
| Son de la chapelle resté coupé | Réactivation garantie en cas d'erreur, d'arrêt ou de délai dépassé, plus un bouton « Passer à la chapelle maintenant » pendant la vidéo |
| Source renommée ou déplacée dans vMix | Enregistrer l'identifiant unique (`key`) de la source, pas son numéro |
| Vidéo en boucle : sa fin n'est jamais détectée | Refuser ou signaler une vidéo en boucle lors du réglage |
| Arrêt par erreur en plein culte | Confirmation en deux temps |
| Deux personnes pilotent en même temps | Afficher qui a fait la dernière action, ignorer les doubles commandes |
| Flux envoyé mais YouTube ne passe pas en direct | Attente limitée, puis message clair et bouton « Réessayer » |

## Architecture proposée

```
Téléphone / ordinateur
        | HTTPS + identifiant et mot de passe
Serveur web (interface, programmation, jeton Google chiffré) ---- API YouTube
        | connexion chiffrée ouverte par l'agent
Agent sur le PC vMix (séquence, surveillance) ---- vMix (API locale 8088)
```

## À vérifier sur place avant de développer

1. Version de vMix, et présence de l'API Web activée.
2. Unité de `position` et `duration` dans le XML (probablement des millisecondes, non précisé dans la documentation).
3. Numéro de la destination YouTube si vMix diffuse vers plusieurs plateformes.
4. Diffusion en direct activée sur la chaîne YouTube.
5. Débit montant réel de la connexion internet de l'église.
6. Fuseau horaire à utiliser pour la programmation.

## Étapes suivantes

1. Valider la maquette.
2. Essai technique : agent, vMix et un live YouTube **privé**.
3. Lancement manuel (modules 1 et 2).
4. Programmation (module 3).
5. Séquence d'introduction (module 4).
6. Répétition générale en privé, puis premier vrai culte avec une personne près du PC.

## Sources

- https://www.vmix.com/help28/DeveloperAPI.html
- https://www.vmix.com/help28/ShortcutFunctionReference.html
- https://www.vmix.com/help28/WebController.html
- https://developers.google.com/youtube/v3/live/docs/liveBroadcasts
- https://developers.google.com/youtube/v3/live/docs/liveBroadcasts/bind
- https://developers.google.com/youtube/v3/determine_quota_cost
- https://developers.google.com/identity/protocols/oauth2#expiration
