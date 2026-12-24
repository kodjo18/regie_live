# Régie Live

Application web pour préparer, programmer, démarrer et arrêter les lives de l'église à distance, via vMix : YouTube, Facebook, et TikTok en mode assisté.

## Où en est l'application

Faites : étape 1 (connexion, utilisateurs, types de live, lives prévus avec affiche, paramètres), étape 2 (ordinateur de la chapelle et vMix : démarrer, vidéo puis chapelle, son, arrêter, relancer), étape 3 (YouTube : titre, description, affiche, visibilité, statut réel, fin du live) et étape 4 (démarrage à l'heure prévue et alertes).

Les étapes 2 à 4 ont été testées avec un **faux vMix** et un **faux YouTube** seulement. Un essai privé avec le vrai vMix et la vraie chaîne, hors culte, reste à faire.

Pas encore actif : Facebook et TikTok (étapes 5 et 6), l'accès depuis internet (étape 7). Pour Facebook, et pour YouTube tant que la chaîne n'est pas connectée, Régie Live lance les sorties de vMix telles qu'elles sont réglées dans vMix.

## Démarrer l'application

Il faut Node.js 26. Dans le dossier `regie-live` :

1. `npm install` (la première fois seulement)
2. `npm run build` (la première fois, puis après chaque changement des pages)
3. `npm start`, puis ouvrir http://localhost:3000

À la première ouverture, l'application demande un **code d'installation**. Il est affiché au démarrage et écrit dans `donnees/code-installation.txt`. Il sert à créer le compte du premier responsable, puis il disparaît.

L'application n'est ouverte que sur cet ordinateur. L'accès depuis les téléphones viendra avec la mise en ligne sécurisée.

## Ordinateur de la chapelle

1. Sur le serveur : `npm run programme` fabrique `programme/RegieLive.exe` (Windows 64 bits). Il se télécharge ensuite depuis Paramètres > Ordinateur et vMix > Relier un ordinateur.
2. Sur l'ordinateur de la chapelle : ouvrir le programme, puis recopier l'adresse et le code affichés par Régie Live. Le code marche une fois, pendant 10 minutes.
3. Cocher « Ouvrir Régie Live à chaque démarrage de Windows ».

Dans vMix : Settings > Web Controller doit être activé (port 8088). Si un mot de passe y est réglé, cocher « Allow software on this computer access without login ». Régie Live n'a donc jamais besoin du mot de passe de vMix.

Le programme ouvre lui-même la liaison vers Régie Live : aucun port n'est à ouvrir. Tant que Régie Live n'est pas en ligne, il doit tourner sur le même ordinateur que le serveur.

## YouTube

Guide pas à pas pour créer l'accès gratuit chez Google : [docs/03-guide-google-youtube.md](docs/03-guide-google-youtube.md). Il est aussi dans l'application : Paramètres > Où diffuser > YouTube.

- Chaque live prévu est créé sur YouTube dès qu'il est enregistré. Modifier ou annuler le live met YouTube à jour. En cas de panne, Régie Live réessaie tout seul et le dit.
- Dans vMix, la sortie utilisée doit être réglée une fois sur « Custom RTMP Server ». Régie Live y met l'adresse et la clé à chaque live.
- La vidéo d'introduction attend que le public voie le live, au plus 75 secondes.
- Une coupure ne termine jamais le live sur YouTube. Seul « Arrêter le live » le fait.
- Si YouTube refuse le départ, rien n'est lancé dans vMix.
- Une affiche refusée n'empêche pas le live.

## Démarrage à l'heure prévue

- Un live prévu démarre tout seul. Pour chaque live, on peut choisir « Quelqu'un appuie sur le bouton ». Dans les 30 dernières minutes, l'accueil propose aussi « Attendre, je le démarrerai moi-même ».
- À partir de 30 minutes avant, Régie Live vérifie l'ordinateur, vMix, les sources et YouTube. Un problème s'affiche sur toutes les pages et dans l'onglet du navigateur.
- Si le live ne peut pas partir à l'heure, Régie Live réessaie pendant 15 minutes, puis abandonne et le signale. Il ne démarre jamais un live plus tard que cela.
- Un live arrêté ou raté ne repart jamais tout seul, sauf si on lui donne un nouveau moment.
- Si un live est encore en cours à l'heure du suivant, le suivant part dès que le premier est arrêté (toujours dans les 15 minutes).

**À l'heure prévue, Régie Live doit être ouvert et son ordinateur ne doit pas être en veille.** Les alertes se voient seulement dans l'application : il n'y a pas encore de message envoyé sur les téléphones.

### Ce qui se passe pendant un live

- La vidéo, le passage à la chapelle et le retour du son sont exécutés sur place. Une coupure d'internet ne les arrête pas, et le programme reprend le live s'il redémarre.
- Rien n'est lancé si une source manque dans vMix, ou si vMix diffuse déjà.
- Si aucune sortie ne part en 25 secondes, tout est remis en place et le live revient dans les lives prévus.
- Un arrêt n'est annoncé que si vMix le confirme.
- Si la chaîne YouTube est connectée, « En direct » vient de YouTube. Sinon, « Envoyé par vMix » ne garantit pas que le public voit l'image.

### Essayer sans vMix

- `npm run faux-vmix -- --port 8088` : faux vMix, à la place du vrai (vMix doit être fermé)
- `npm run faux` : faux vMix (port 8090) et faux YouTube (port 8091) ensemble, à utiliser avec `npm run essai`. Démarrer la chapelle avec `--port-vmix 8090`.
- `npm run chapelle` : le programme de la chapelle, sans fabriquer le fichier .exe

### Réglages du serveur (variables d'environnement)

| Nom | Rôle | Valeur sans réglage |
|---|---|---|
| `FUSEAU` | Fuseau horaire de l'église, par exemple `Africa/Lome` | celui de l'ordinateur |
| `PORT` | Port utilisé | 3000 |
| `DONNEES` | Dossier des données | `donnees` |
| `HOTE` | Adresse d'écoute | 127.0.0.1 |
| `PROXY` | `1` si un serveur HTTPS est placé devant | non |

### Sauvegarde

Tout est dans le dossier `donnees` (base, affiches et `cle-secrete`, qui protège l'accès à YouTube). Ne donnez ce dossier à personne. Arrêter l'application, puis copier le dossier entier.

### Pour le développement

- Lancer `npm install` depuis Windows seulement. Depuis Linux (WSL), il remplace les composants Windows et la construction des pages ne marche plus. Pour réparer : relancer `npm install` depuis Windows.
- `npm test` : tests du serveur, du programme de la chapelle et d'un live complet avec le faux vMix ; `npm run types` : vérification du code
- `npm run essai` : même application avec des données séparées (`donnees-essai`, port 3001)
- `agent/` : programme de l'ordinateur de la chapelle ; `outils/` : faux vMix et fabrication du programme
- `serveur/` : API et base SQLite ; `web/src/` : pages React ; `partage/` : modèle commun

## Documents

- `docs/01-analyse-faisabilite.md` : analyse du cahier des charges
- `docs/02-parametres-et-diffusion-multiple.md` : réglages vMix et comptes, Facebook, TikTok, fonctionnalités à réaliser
- `maquette/index.html` : maquette cliquable, à ouvrir dans un navigateur (connexion internet nécessaire). Elle ne pilote ni vMix ni YouTube, et ne garde rien en mémoire quand on la recharge.

Écrans particuliers de la maquette : ajouter `?ecran=panne`, `?ecran=intro`, `?ecran=live`, `?ecran=param` ou `?ecran=connexion` à l'adresse.

## Règles retenues avec la maquette

- Interface pensée d'abord pour le téléphone (menu en bas de l'écran), puis pour l'ordinateur.
- Chaque live a un **type**. Un type contient : nom, titre proposé, affiche, description, visibilité, jour et heure habituels, endroits où diffuser, vidéo de début, son à couper, image suivante, transition et moment du départ de la diffusion.
- Le type « Culte » existe par défaut et ne peut pas être supprimé.
- Un nouveau live copie les réglages de son type. Ils restent modifiables pour ce live seulement.
- Modifier un type ne change pas les lives déjà prévus.

## Où diffuser

- YouTube et Facebook démarrent et s'arrêtent tout seuls. TikTok demande une personne, avant et pendant le live.
- La panne d'un endroit n'arrête jamais les autres.
- Seul YouTube peut être privé : l'application prévient si un live non public part aussi ailleurs.
- Les pages Où diffuser et Ordinateur et vMix sont réservées aux responsables.

## Utilisateurs

- Gérés dans Paramètres > Utilisateurs : liste, ajout, modification, nouveau mot de passe provisoire, suppression.
- Deux rôles : **Responsable** (tout, y compris les utilisateurs) et **Équipe de régie** (prépare, démarre et arrête les lives).
- On ne peut ni supprimer son propre compte ni changer son propre rôle : il reste ainsi toujours au moins un responsable.
- Chacun change son mot de passe dans Paramètres > Mon mot de passe.
- En plus de la maquette : droits vérifiés par le serveur, rubrique Utilisateurs masquée pour l'équipe de régie, mots de passe enregistrés sous forme hachée, choix d'un mot de passe personnel à la première connexion, création du premier responsable à l'installation, déconnexion immédiate d'une personne supprimée.

## Règles de navigation

- Trois menus : Accueil, Lives prévus, Paramètres. La création d'un live se lance avec le bouton flottant « + Nouveau live », visible sur toutes les pages, même pendant un live (sauf la connexion et la création elle-même).
- Le retour est toujours en haut à gauche et indique où il mène. Le bouton principal est toujours en bas.
- « Changer » ouvre un seul sujet, puis ramène à la page d'où l'on vient.
- Un live en préparation est gardé si l'on change de menu, avec la possibilité de recommencer à zéro.
- Une confirmation n'apparaît que si une saisie serait perdue, ou pour démarrer, arrêter, annuler, supprimer et se déconnecter.
- Pendant un live, un bandeau ramène au live depuis toutes les pages, et un second live ne peut pas démarrer.
- En plus de la maquette : le bouton « retour » du téléphone revient à la page précédente de l'application, et recharger la page garde l'écran et la saisie en cours.
