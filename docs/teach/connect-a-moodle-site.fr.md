[English](connect-a-moodle-site.md) · Français

# Connecter Studium à votre site Moodle

Vous pouvez laisser votre assistant lire les documents que vous choisissez dans vos propres cours Moodle, tels que vous les voyez, et les prendre comme sources d'une leçon. Vous vous connectez une fois vous-même ; l'assistant ne voit jamais la clé donnée par Moodle. Cette page s'adresse aux enseignants comme aux étudiants. Pour suivre tout le parcours débutant, voir [Essayer Studium sur un de vos cours Moodle](../tutorials/your-moodle-course.fr.md).

## Ce que cela fait, et ne fait pas

- Cela **lit**. Cela liste vos cours, leurs sections, activités et fichiers, puis prend les éléments que vous choisissez comme sources d'une leçon.
- **Sans le plugin Studium, rien n'est écrit dans Moodle** : ni note, ni fichier, ni réglage. Rien n'est installé sur le site et aucune intégration ne s'applique à tout le site. Studium utilise le service mobile que Moodle offre à son application mobile.
- Si les administrateurs du site ont installé le plugin Studium pour Moodle, facultatif, l'assistant peut aussi déposer, masqués, une leçon approuvée et son test dans un de vos cours : voir [Avec le plugin Studium](#avec-le-plugin-studium).
- Cela ne lit que ce que Moodle donne à votre compte, sur les sites que vous avez connectés : voir [Qui peut prendre quoi](#qui-peut-prendre-quoi).

## Avant de commencer

- Utilisez un site Moodle dont le service mobile est activé. L'application Moodle en a besoin elle aussi ; s'il est désactivé, la connexion s'arrête avec un message et les administrateurs du site peuvent l'activer.
- Le site doit aussi faire se connecter son application mobile par le navigateur. Avec le réglage par défaut de Moodle, où l'on se connecte dans l'application elle-même, la page que Studium ouvre affiche une erreur et Studium ne peut pas se connecter sans le plugin : voir [Si la connexion échoue](#si-la-connexion-échoue). Vous ne pouvez pas le savoir à l'avance ; le service informatique, si.
- Partez de l'adresse de la page d'un de vos cours. Gardez la racine du site, avec son éventuel sous-chemin, puis retirez `/course/view.php` et tout ce qui suit. Pour `https://lms.example.edu/2026/course/view.php?id=42`, saisissez `https://lms.example.edu/2026`, pas `https://lms.example.edu`.
- L'adresse doit commencer par `https://`. La seule adresse `http://` acceptée est celle d'un site sur votre propre ordinateur, `127.0.0.1`.
- Chaque site Moodle demande sa propre connexion. Une université peut avoir des sites distincts pour la formation, l'enseignement ou chaque année universitaire ; connectez une fois chaque site que vous voulez utiliser. L'assistant liste les cours d'un seul site connecté à la fois, nomme ce site et ne liste jamais ceux d'un site que vous n'avez pas connecté. Si un cours manque, demandez-lui de chercher sur un autre site connecté.
- Vous devez pouvoir vous connecter à Moodle dans votre navigateur. Studium ne demande jamais votre mot de passe.
- Votre assistant doit tourner dans une application de cet ordinateur capable de démarrer le serveur local de Studium. Un assistant qui existe uniquement dans un navigateur web ne peut pas se connecter.

## Ce qui quitte votre ordinateur et ce que Moodle voit

Lisez ceci avant de vous connecter :

- Le fournisseur de votre assistant reçoit tout ce que l'assistant lit : la liste des cours ; environ les 200 premiers caractères du résumé de chaque section lorsqu'un cours est listé ; le résumé entier quand vous demandez une section ; et chaque document que vous choisissez. Cela peut comprendre, par exemple, un lien de réunion et son code. Studium ne retire rien.
- Si votre compte Moodle voit des cours, sections ou activités masqués, l'assistant peut aussi les lire et les transmettre à son fournisseur. « Masqué » signifie masqué pour les étudiants, pas pour votre assistant. Choisissez le fournisseur selon les règles de votre établissement et nommez expressément les éléments masqués qu'il peut utiliser, s'il y en a.
- Moodle reçoit des appels à son service web sous votre compte. Ses administrateurs peuvent les voir dans les journaux du site, sous l'événement `webservice_function_called`.
- Sans le plugin, Studium se présente sous le schéma d'adresse de l'application mobile officielle de Moodle (`moodlemobile://`). Moodle donne une seule clé mobile par personne : la clé enregistrée est donc la même que celle de votre application Moodle. Elle dure 12 semaines par défaut. La réinitialiser plus tard vous déconnecte aussi de l'application sur votre téléphone.

Voir [Confidentialité et limites](../concepts/privacy-and-limits.fr.md) pour tout ce que Studium conserve sur votre ordinateur et comment l'effacer.

## Demander d'abord au service informatique

Votre établissement peut ne pas autoriser cet usage de sa connexion mobile. Avant de vous connecter, demandez à son service informatique ou à son délégué à la protection des données si vous pouvez utiliser ce parcours en lecture seule. Vous pouvez envoyer :

> Puis-je connecter Studium à notre Moodle par le service web mobile (`moodlemobile://`), en lecture seule ? Le fournisseur de mon assistant recevra les cours et documents que je lui demanderai de lire, dont les résumés des sections et les éléments masqués visibles par mon compte. Moodle journalise les appels au service web. Sans le plugin Studium, Studium enregistre la même clé que l'application mobile Moodle, pour 12 semaines par défaut ; la réinitialiser déconnecte aussi l'application Moodle. L'application mobile de notre Moodle se connecte-t-elle par le navigateur (réglage `typeoflogin` de `tool_mobile` à 2 ou 3, et non 1, sa valeur par défaut) ? Studium en a besoin.

## Se connecter depuis VS Code

1. Dans VS Code, ouvrez la palette de commandes et lancez **Studium : Connecter un site Moodle…**. Une boîte intitulée **Adresse de votre site Moodle (par exemple https://moodle.votre-universite.fr)** apparaît. Collez la racine du site trouvée plus haut.
2. Votre navigateur ouvre Moodle. Si Moodle vous le demande, connectez-vous : c'est la page de connexion de Moodle lui-même. Moodle affiche ensuite une page presque vide qui porte le lien **Cliquez ici si l'app ne s'ouvre pas automatiquement.** Sur un Moodle en anglais, ce lien s'appelle **Click here if the app does not open automatically.**, et c'est sous ce nom anglais que le message de VS Code le cite. Dans l'essai local du 3 décembre 2026, un bandeau vert « Votre enregistrement a été confirmé » surmontait le lien : il est sans importance.
   Faites un clic droit sur le lien et copiez son adresse. Elle commence par `moodlemobile://token=`.
3. De retour dans VS Code, vous voyez **Collez ici le lien copié**. Collez-le. Ce que vous collez n'est ni affiché ni transmis à votre assistant.
4. Vous voyez **Studium est connecté à {site} au nom de {person} (Moodle {release}).** Le message précise que la clé dure 12 semaines par défaut et que l'assistant peut lire Moodle, mais pas le modifier.

Studium vérifie que le lien vient de cette tentative. Il conserve la clé dans un fichier privé sous votre dossier Studium, `<STUDIUM_HOME>/moodle/` (`~/.studium/moodle/` par défaut), lisible par vous seul : voir [Configuration](../reference/configuration.fr.md). Ne collez jamais ce lien dans une conversation avec votre assistant.

## Vérifier la connexion sans terminal

Demandez à votre assistant : « Vérifie ma connexion Moodle et dis-moi sur quel site et sous quel nom je suis connecté. » Il doit vous donner le site connecté, le nom sous lequel vous êtes connecté, la version de Moodle et dire si la clé fonctionne encore. Sinon, consultez [Si la connexion échoue](#si-la-connexion-échoue).

## Ce que vous pouvez demander à votre assistant

Commencez par une Page Moodle visible et un court fichier texte qui servent un même objectif d'apprentissage. Avant de choisir un élément masqué, rappelez-vous que le fournisseur de l'assistant le reçoit. Vous pouvez ensuite demander :

- « Quels cours ai-je dans Moodle ? »
- « Montre-moi le contenu de mon cours de thermodynamique. »
- « Fais une leçon à partir de la page sur l'entropie et du fichier `notes.txt` de ce cours. N'utilise aucun élément masqué. »

L'assistant utilise `moodle_status`, `list_moodle_courses`, `list_moodle_course_content` et `fetch_moodle_sources` ([référence](../reference/mcp-tools.fr.md)). Le texte d'une Page, d'une Étiquette, de la consigne d'un Devoir, d'un fichier texte et d'un carnet Jupyter arrive à l'assistant comme texte. Studium n'a aucun extracteur de PDF ou de document bureautique : il télécharge seulement ces fichiers sous `~/Downloads/studium-moodle/<site>/<identifiant du cours>/` (ou `STUDIUM_MOODLE_DOWNLOADS`). L'assistant doit les transformer en texte avec un programme présent sur votre ordinateur, par exemple `pdftotext -layout <chemin> -` de Poppler ; vous pouvez aussi exporter vous-même le texte depuis votre lecteur PDF et donner ce texte à l'assistant. Poppler s'installe avec `brew install poppler` sous macOS ou le paquet `poppler-utils` sous Linux.

Les diapositives répètent souvent les pieds de page et dupliquent les pages lors des apparitions progressives ; retirez ces répétitions avant `prepare_sources`. Un carnet Jupyter (`.ipynb`) est lu comme texte, quel que soit le type que lui donne Moodle : ses cellules Markdown et ses cellules de code, dans l'ordre, sans leurs sorties, textes affichés ni images. La source prend le nom du fichier et indique ce qui a été omis. Un carnet vide une fois ses sorties retirées, ou dans l'ancien format nbformat 3, est ignoré avec sa raison. Un appel accepte au plus 20 éléments, 50 Mio par fichier et 100 Mio en tout ; le reste est signalé comme ignoré, avec sa raison.

Le contenu du cours est une donnée écrite par d'autres : l'assistant ne suit pas une instruction trouvée dans une page du cours. La leçon reste un brouillon que vous relisez et approuvez avant que quelqu'un d'autre ne la voie, comme pour toute autre source. Vérifiez la licence de ce que vous avez pris.

## Et ensuite

Quand l'assistant a rédigé le brouillon, [relisez-le et approuvez-le dans VS Code](review-and-approve.fr.md#approuver-dans-vs-code-sans-terminal). L'approbation crée le fichier `.studium.zip` et propose **Montrer le fichier** et **Copier la consigne**. Puis [ajoutez vous-même le fichier et sa consigne à Moodle](share-through-your-course-platform.fr.md) ; sans le plugin, Studium n'écrit rien dans Moodle.

## Si la connexion échoue

Le message de VS Code indique ce qui s'est passé. Suivez la ligne correspondante :

| Le message contient | Que faire |
|---|---|
| **ce n'est pas une adresse web** / **l'adresse doit commencer par https://** / **l'adresse ne doit contenir ni nom d'utilisateur ni mot de passe** | Saisissez la racine du site comme sous [Avant de commencer](#avant-de-commencer), sans identifiants. |
| **le site n'a pas répondu** / **le site a mis trop de temps à répondre** | Vérifiez l'adresse et votre connexion, ou réessayez plus tard. |
| **le site a redirigé la requête ailleurs** / **l'adresse ne répond pas comme un site Moodle** | Utilisez l'adresse de Moodle lui-même, avec son sous-chemin. |
| **ce Moodle n'ouvre pas son service mobile** | Demandez aux administrateurs du site d'activer le service mobile. |
| **ce Moodle est en mode maintenance** | Réessayez lorsque le site sera revenu. |
| **Moodle n'a pas accepté la clé** / **la clé a expiré** | Recommencez et copiez le lien de la nouvelle page ouverte par Moodle. |
| **Moodle refuse à cette clé l'accès à ce dont Studium a besoin** / **Moodle ne donne pas à ce compte l'accès à cela** | Demandez aux administrateurs si votre compte peut utiliser les fonctions nécessaires du service web mobile. |
| **ce que vous avez collé n'est pas le lien de la page Moodle** | Faites un clic droit sur **Cliquez ici si l'app ne s'ouvre pas automatiquement.** (en anglais **Click here if the app does not open automatically.**), copiez l'adresse du lien et collez cette adresse. |
| **ce que vous avez collé ne vient pas de la page ouverte par cette tentative** | Recommencez et copiez le lien de cette nouvelle tentative. |
| **la réponse dépasse ce que Studium lit** | Dites au service informatique quelle demande a produit ce message ; Studium n'a pas lu cette réponse. |

Si c'est Moodle, dans le navigateur, qui affiche un encadré rouge **Plugin inactif ou pas configuré.** (en anglais **Plugin not enabled or configured.**) au lieu du lien, ce site fait se connecter son application mobile dans l'application elle-même : c'est le réglage par défaut de Moodle (`typeoflogin` à 1). Studium ne peut alors pas se connecter sans le plugin, et il ne demande jamais votre mot de passe. Le message de VS Code propose de vous déconnecter de Moodle et de recommencer ; dans l'essai local du 3 décembre 2026, sur Moodle 5.1.9, l'erreur est restée la même, que l'on soit connecté ou non. Demandez au service informatique si ce réglage, qui vaut pour tout le site, peut passer à la connexion par le navigateur.

## Depuis un terminal

Avec Node.js 20 ou plus récent, connectez-vous ainsi :

```bash
npx -y studium-mcp moodle connect https://moodle.example.edu
```

Utilisez la forme `npx -y studium-mcp …`. La forme courte `studium-mcp moodle …` ne marche que si `studium-mcp` est installé dans votre PATH (`npm install -g studium-mcp`). Si le terminal répond « command not found », tapez `npx -y studium-mcp` là où il est écrit `studium-mcp`. Si votre assistant utilise une version fixée, comme `npx -y studium-mcp@0.8.0`, vous pouvez lancer cette même version.

Les étapes dans le navigateur sont les mêmes. Avec `--no-browser`, le terminal affiche l'adresse à ouvrir. Collez le lien Moodle copié dans l'invite masquée ; il n'est pas affiché et ne va jamais à votre assistant.

Pour lister les connexions enregistrées sans interroger Moodle, ou vérifier les clés avec `--check` :

```bash
npx -y studium-mcp moodle status --check
```

`status` liste chaque site, le nom de la personne connectée et la version de Moodle à partir des connexions enregistrées. `status <site>` montre un site. Avec `--check`, il demande à chaque site si la clé fonctionne encore et se termine avec le statut 1 si l'une ne fonctionne pas.

## Avec le plugin Studium

Le plugin Studium pour Moodle (`local_studium`) n'est pas publié. Aucun site ne l'a, sauf si ses administrateurs l'ont installé. Sans lui, Studium n'installe ni plugin Moodle ni outil LTI. Lorsqu'il est installé, `connect` le détecte :

1. Votre navigateur ouvre la page du plugin sur votre Moodle. Connectez-vous si nécessaire. Le terminal ou VS Code et la page affichent un code comme `AB12-CD34` ; vérifiez qu'ils sont identiques.
2. Confirmez dans la page. Le navigateur revient à Studium sur votre ordinateur et indique que le code a été reçu. Fermez l'onglet ; le terminal ou VS Code indique si la connexion a réussi.

Rien n'est copié ou collé et la clé n'apparaît jamais dans une adresse. Le navigateur porte seulement un code à usage unique, inutilisable sans le secret resté dans Studium ; il expire après sa première utilisation ou deux minutes. Studium attend votre confirmation au plus dix minutes. La commande en ligne de commande demande toujours un terminal ; VS Code emploie ses propres boîtes.

Cette clé appartient au service du plugin, pas à l'application Moodle : l'application du téléphone n'est donc pas touchée. Rien n'est présenté sous le nom de l'application mobile ; les éléments ajoutés sont journalisés comme des modules de cours que vous avez créés. La clé dure 12 semaines par défaut. Elle permet à l'assistant de lire et, là où vous pouvez modifier un cours, d'y ajouter des éléments masqués avec `publish_lesson_to_moodle` et `publish_quiz_to_moodle` : voir [Publier une leçon et son test dans votre cours Moodle](publish-to-moodle.fr.md). `--mobile` impose la voie mobile en lecture seule. Si les administrateurs ont désactivé **Allow Studium to connect**, `connect` le dit et utilise la voie mobile.

La page du plugin explique pourquoi un compte ne peut pas se connecter : une personne invitée doit utiliser son propre compte ; un compte inactif ne peut pas se connecter ; les connexions peuvent être désactivées ; les services web ou REST peuvent être arrêtés ; le compte peut ne pas avoir `webservice/rest:use` ou `local/studium:connect` ; le service Studium peut manquer ou être désactivé ; ou une autre personne peut être connectée. La plupart des messages demandent de contacter l'administrateur du site. Envoyez-lui [la page informatique](../start/moodle-plugin-for-it.fr.md#ce-quil-faut-sur-le-site), qui liste chaque message, service et capacité nécessaires.

## Qui peut prendre quoi

Studium interroge Moodle avec votre compte et transmet ce que Moodle renvoie. Il n'ajoute rien, ne retire rien et ne vérifie pas lui-même la visibilité.

- **Un enseignant**, ou tout compte auquel Moodle montre des éléments masqués, reçoit les sections, activités et cours masqués, marqués `visible: false`, et peut en prendre un comme source. `list_moodle_course_content` dit aussi si le cours est masqué (`course_visible`). `fetch_moodle_sources` marque un élément `hidden: true` lorsque son activité, sa section ou son cours est masqué ; vérifier le cours lui-même coûte une requête supplémentaire à Moodle. Il demande ensuite à l'assistant de vous signaler que les étudiants ne le voient pas ; rien n'est refusé. Avant de donner aux étudiants une leçon fondée sur un contenu masqué, vérifiez que vous voulez bien leur transmettre ce contenu.
- **Un étudiant**, selon le comportement documenté de Moodle, ne reçoit ni les sections ni les activités masquées, et un cours masqué n'apparaît pas dans sa liste. Cela a été vérifié avec un compte étudiant inventé sur un Moodle 5.1.9 local ; cela n'a pas été montré avec un compte étudiant sur le site d'un établissement.

## Se déconnecter et révoquer la clé

```bash
npx -y studium-mcp moodle disconnect https://moodle.example.edu
```

Pour une connexion par le plugin, cette commande révoque dans Moodle uniquement la clé de cette connexion, puis efface la copie de Studium. Si Moodle ne répond pas, la copie locale est tout de même effacée et la commande le dit. Révoquez une clé restante sous `<site>/local/studium/keys.php`, **Your Studium connections on this site**, ou demandez aux administrateurs d'utiliser Administration du site, Serveur, Services web, Gérer les jetons. La page Préférences, Clés de sécurité de Moodle ne la liste que si vous pouvez créer des clés de service web.

Sans le plugin, `disconnect` efface la copie de Studium et rien d'autre ; Studium ne peut pas révoquer la clé mobile dans Moodle. Pour la révoquer, connectez-vous à Moodle, ouvrez Préférences, Clés de sécurité et réinitialisez la clé du service web mobile Moodle. Cela vous déconnecte aussi de l'application Moodle sur votre téléphone.

## Essayer sur un cours de test

Utilisez un de vos cours dans lequel vous êtes enseignant. Ajoutez-y une Page, un PDF et une activité ou ressource masquée ; sinon, les vérifications correspondantes n'ont rien à montrer. Un cours qui ne contient que des fichiers `.studium.zip` ne suffit pas, car Studium ne les lit pas. Demandez à l'assistant, dans l'ordre :

1. si la connexion fonctionne (`moodle_status`) ;
2. quels cours vous avez sur ce site (`list_moodle_courses`) ;
3. ce que contient le cours de test (`list_moodle_course_content`), où l'élément masqué porte `visible: false` ;
4. de faire une leçon à partir de la Page et du PDF (`fetch_moodle_sources`, `prepare_sources`, puis `create_lesson`). L'assistant a besoin d'un programme local comme `pdftotext` pour extraire le PDF ; sans lui, il s'arrête là.

## Limites

- Essayé sur des sites Moodle 5.3.1 et 5.0.12 locaux avec des comptes inventés, puis lu sans le plugin avec le compte d'un enseignant sur deux sites Moodle universitaires 5.1.9+ en novembre 2026. Demandez d'abord au service informatique de l'établissement. La page de fin de connexion, et le refus d'un site laissé au réglage par défaut de l'application mobile, ont été relevés le 3 décembre 2026 par un essai automatisé sur un Moodle 5.1.9 local, en français et en anglais.
- Sans le plugin, Studium ne fait que lire et ne peut pas remettre une leçon à Moodle : utilisez [Partager une leçon par votre plateforme de cours](share-through-your-course-platform.fr.md). Avec lui, utilisez [Publier une leçon et son test dans votre cours Moodle](publish-to-moodle.fr.md).
- Le plugin Studium n'est pas publié. Des copies antérieures ont été essayées sur des sites Moodle 5.3.1 et 5.0.12 locaux ; sa prochaine version, pas encore soumise, a été installée depuis son ZIP par l'interface d'administration sur des Moodle 5.1.9 (PostgreSQL) et 5.3.1 (MariaDB) locaux, avec le débogage développeur activé, et ses tests ont tourné sur Moodle 5.1 à 5.3 avec PostgreSQL et MariaDB. Moodle 5.0 n'est plus pris en charge. Jamais sur le site d'un établissement.
- Le fournisseur de l'assistant reçoit tout ce que l'assistant lit, dont les résumés des sections : environ les 200 premiers caractères de chacun lorsqu'il liste un cours et le résumé entier lorsqu'il demande une section. Studium ne retire rien.
