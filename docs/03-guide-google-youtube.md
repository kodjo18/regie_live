# Relier la chaîne YouTube : guide pas à pas

À faire une seule fois, sur l'ordinateur où tourne Régie Live. C'est gratuit et aucune carte bancaire n'est nécessaire. Les noms des boutons peuvent changer un peu sur le site de Google.

## Avant de commencer

- Avoir le compte Google de la chaîne de l'église.
- Activer la diffusion en direct sur https://www.youtube.com/features. La première fois, YouTube peut demander 24 heures : faites-le à l'avance.
- Valider la chaîne sur https://www.youtube.com/verify, sinon YouTube refusera les affiches.

## 1. Créer un projet

1. Ouvrir https://console.cloud.google.com/projectcreate et se connecter avec le compte de la chaîne.
2. Écrire « Regie Live » comme nom, puis créer le projet.

## 2. Activer YouTube

1. Ouvrir https://console.cloud.google.com/apis/library/youtube.googleapis.com
2. Vérifier que le projet « Regie Live » est choisi en haut, puis appuyer sur « Activer ».

## 3. Dire qui utilise l'application

Ouvrir https://console.cloud.google.com/auth/overview et commencer.

- Si Google propose « Personnel » et que la chaîne appartient à ce compte, choisir « Personnel ». Ce choix est définitif : seul ce compte pourra connecter la chaîne.
- Sinon, choisir « Externe ». Ensuite, dans « Audience », appuyer sur « Publier l'application ». **Ne pas laisser « Test » : il faudrait reconnecter la chaîne tous les 7 jours.**

## 4. Créer l'accès

1. Dans « Clients », créer un client de type « Application Web ».
2. Dans Régie Live : Paramètres > Où diffuser > YouTube > Commencer, puis « Copier l'adresse ».
3. Coller cette adresse dans « URI de redirection autorisés ». Sur cet ordinateur, c'est `http://localhost:3000/api/youtube/retour`.
4. Créer, puis télécharger le fichier JSON. Google peut ne plus proposer ce téléchargement ensuite.

Ce fichier est secret : ne l'envoyez à personne, même pas dans une discussion avec un assistant.

## 5. Connecter la chaîne

1. Dans Régie Live, appuyer sur « Choisir le fichier » et prendre le fichier JSON.
2. Appuyer sur « Connecter YouTube » et choisir le compte de la chaîne.
3. Si Google affiche « Google n'a pas validé cette application », c'est normal : c'est votre propre accès. Choisir « Paramètres avancés », puis continuer.
4. Accepter l'autorisation YouTube.

## 6. Régler vMix, une seule fois

Ouvrir les réglages de diffusion (roue dentée à côté de « Stream »), choisir la sortie indiquée dans Régie Live, puis la destination « Custom RTMP Server ».

## 7. Faire un essai privé

Créer un live avec la visibilité « Privé », le démarrer, le regarder sur YouTube avec le compte de la chaîne, puis l'arrêter. À faire en dehors d'un culte.

## Plus tard

Quand Régie Live sera mis en ligne, il faudra ajouter sa nouvelle adresse à l'étape 4, puis choisir le nouveau fichier.

Sources : [accès et durée des autorisations](https://support.google.com/cloud/answer/15549945), [vérification des applications](https://support.google.com/cloud/answer/13464323), [affiches et validation de la chaîne](https://support.google.com/youtube/answer/72431).
