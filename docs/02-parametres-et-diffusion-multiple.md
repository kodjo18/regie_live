# Paramètres vMix et comptes, diffusion sur Facebook et TikTok

Date : 23/12/2026. Complète `01-analyse-faisabilite.md`. Rien n'a encore été testé sur le vMix ni sur les comptes de l'église.

## Verdict

| Demande | Faisable | Automatique ? |
|---|---|---|
| Régler vMix et YouTube depuis Paramètres | Oui | Oui |
| Diffuser aussi sur Facebook | Oui, avec un point à tester (accès accordé par Meta) | Oui |
| Diffuser aussi sur TikTok | Sous conditions, non garanti | Non : une personne lance et termine le live dans TikTok |

vMix peut envoyer vers **5 destinations à la fois** (application FFMPEG) et ses commandes acceptent un numéro de destination, compté à partir de 0. Chaque envoi peut donc être lancé, arrêté ou relancé séparément.

## Facebook

- L'interface de Meta permet de créer, programmer, démarrer et terminer un live sur une **Page**.
- Conditions : compte de 60 jours ou plus, Page de 100 abonnés ou plus.
- L'adresse d'envoi est propre à chaque live. Elle doit servir dans les 24 heures, pour 8 heures maximum. Régie Live la demandera juste avant le départ, puis la donnera à vMix.
- Un live Facebook se programme au plus 7 jours à l'avance. Régie Live garde donc la programmation et ne crée le live Facebook que dans ce délai.
- Les rediffusions sont effacées par Facebook après 30 jours (annonce de février 2025).
- **Point à tester en premier.** Une page de Meta dit qu'une application utilisée seulement par les personnes qui la gèrent n'a pas besoin d'examen. La page consacrée aux lives demande un examen et une vérification d'entreprise. Seul un essai tranchera.
- **Solution de secours :** la clé permanente de Facebook, réglée une fois dans vMix. Une personne doit alors lancer le live dans Facebook.

## TikTok

- Aucune interface publique pour piloter un live dans la liste officielle des produits TikTok pour développeurs.
- 18 ans minimum (règle officielle). Souvent 1 000 abonnés, selon le pays (sources tierces).
- Diffuser depuis vMix demande une adresse et une clé que TikTok n'accorde pas à tous les comptes. Elles peuvent changer d'un live à l'autre (sources tierces).
- Une source tierce (Restream) affirme que cet accès exige depuis juillet 2025 au moins 50 % de contenu de jeux vidéo. **Non confirmé par TikTok, mais cela exclurait une église.**
- **À vérifier avant tout développement :** le compte de l'église affiche-t-il une adresse de serveur et une clé de stream ?
- L'image verticale se règle une fois dans vMix (recadrage 9:16 de la sortie). Les côtés sont coupés : il faut cadrer le prédicateur au centre.

## Conséquences pour l'église

- **Internet :** chaque destination ajoute son propre envoi. À 5 Mb/s chacune, 2 destinations demandent 10 Mb/s et 3 en demandent 15, sans marge. Prévoir environ 1,5 fois plus en débit montant réel. C'est un calcul, à confirmer par une mesure sur place.
- **Ordinateur :** plusieurs qualités ou un recadrage vertical demandent plus de calcul. Une carte NVIDIA soulage le processeur.
- **Confidentialité :** « Privé » et « Non répertorié » n'existent que pour YouTube dans Régie Live. L'application prévient si un live non public part aussi sur Facebook ou TikTok.
- **Musique :** des chants enregistrés ou protégés peuvent faire couper ou rendre muet un live.

## Fonctionnalités à réaliser

### Paramètres > Où diffuser (responsable seulement)
1. Relier et déconnecter YouTube et Facebook par leur page officielle. Accès chiffrés sur le serveur.
2. Activer ou désactiver TikTok en mode assisté.
3. Choisir la sortie vMix (1 à 5) de chaque compte, sans doublon.
4. YouTube : indiquer si les lives sont faits pour les enfants (réponse obligatoire).
5. Prévenir quand un compte est à reconnecter.

### Paramètres > Ordinateur et vMix (responsable seulement)
1. Relier l'ordinateur de la chapelle avec un code à usage unique.
2. Régler le port et le mot de passe de vMix. Le mot de passe reste sur cet ordinateur.
3. Vérifier la liaison et compter les vidéos et images trouvées.

### Lives
1. Choisir un ou plusieurs endroits par type de live, modifiables pour un live.
2. Démarrer et arrêter partout en une seule action.
3. Suivre chaque endroit séparément. La panne de l'un n'arrête pas les autres, et il peut être relancé seul.
4. TikTok : demander les codes avant le live, rappeler de le lancer puis de le terminer. Sans codes, le live part quand même ailleurs. Effacer les codes après le live.

### Affiche de l'évènement (miniature)
1. Charger une image depuis le téléphone ou l'ordinateur, pour un live ou pour un type (proposée alors à chaque nouveau live).
2. Aperçu en 16:9, avec deux cadrages : affiche entière (bandes sur les côtés) ou cadre rempli (bords coupés).
3. Le serveur vérifie le fichier, le convertit en JPG et le met à la bonne taille. Limite de 20 Mo à l'envoi.
4. YouTube : envoi par `thumbnails.set` (JPG ou PNG, 50 Mo maximum). La chaîne doit être validée sur youtube.com/verify, et YouTube limite le nombre de miniatures par jour. À tester sur un live programmé.
5. Facebook : une image est prévue pour les lives **programmés** (`schedule_custom_profile_image`, ou `event_params.cover`). Rien de trouvé pour un live lancé immédiatement. À tester.
6. TikTok : l'image se choisit à la main dans TikTok.
7. Si l'envoi de l'affiche échoue, le live n'est jamais bloqué : l'application prévient et propose de réessayer.

### À régler une seule fois dans vMix
Qualité de chaque sortie, application FFMPEG, destination « Custom RTMP Server » pour Facebook et TikTok, et recadrage vertical pour TikTok. La commande à distance de ces réglages n'a pas été trouvée dans la documentation. Un guide illustré sera fourni.

## Ordre de réalisation

1. Base : comptes, utilisateurs, types, lives prévus, pages Paramètres.
2. Agent et vMix, avec plusieurs sorties dès le départ.
3. YouTube.
4. Programmation et alertes.
5. Facebook, après l'essai d'accès.
6. TikTok, seulement si le compte de l'église a l'accès.
7. Mise en ligne et répétition générale en privé, sur YouTube seulement.

L'essai d'accès Facebook et la vérification TikTok sont à faire dès maintenant : ils peuvent prendre du temps et ne bloquent pas le reste.

## Sources

- vMix : https://www.vmix.com/help29/StreamingMultipleDestinations.html, https://www.vmix.com/help29/StreamingQuality.html, https://www.vmix.com/help29/StreamingSettings.html, https://www.vmix.com/help29/WebController.html, https://www.vmix.com/help28/ShortcutFunctionReference.html
- Meta : https://developers.facebook.com/docs/live-video-api/overview, https://developers.facebook.com/docs/live-video-api/guides/streaming, https://developers.facebook.com/docs/live-video-api/guides/scheduling, https://developers.facebook.com/docs/features-reference/live-video-api, https://developers.facebook.com/docs/graph-api/overview/access-levels/, https://www.facebook.com/help/www/587160588142067, https://about.fb.com/news/2025/02/updating-our-facebook-live-video-storage-policy/
- Miniatures : https://developers.google.com/youtube/v3/docs/thumbnails/set, https://support.google.com/youtube/answer/72431, https://developers.facebook.com/docs/graph-api/reference/page/live_videos/
- TikTok (officiel) : https://developers.tiktok.com/products/, https://www.tiktok.com/community-guidelines/en/accounts-features
- TikTok (tiers) : https://restream.io/learn/obs-studio/how-to-stream-on-tiktok-with-obs/, https://tiktokstats.com/articles/how-get-tiktok-stream-key-2026
