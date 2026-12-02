[English](connect-a-moodle-site.md) · Français

# Connecter Studium à votre site Moodle

Vous pouvez laisser votre assistant lire vos propres cours Moodle, tels que vous les voyez, et prendre les documents que vous choisissez comme sources d'une leçon. Vous vous connectez une fois, vous-même, depuis un terminal ou depuis VS Code ; l'assistant ne voit jamais la clé que Moodle donne. Cette page s'adresse aux enseignants comme aux étudiants : ce que vous voyez dans Moodle est ce que l'assistant peut lire, pas davantage.

## Ce que cela fait, et ne fait pas

- Cela **lit**. Cela liste vos cours, liste les sections, les activités et les fichiers d'un cours, et prend les éléments que vous choisissez comme sources de [`prepare_sources`](../reference/mcp-tools.fr.md#prepare_sources). **Sans le plugin Studium, rien n'est écrit dans Moodle** : ni note, ni fichier, ni réglage.
- Sans le plugin, cela n'installe rien sur le site : ni plugin, ni outil LTI. Cela utilise le service web mobile que tout Moodle offre à son application mobile.
- Si les administrateurs du site ont installé le plugin Studium pour Moodle (`local_studium`), facultatif, vous pouvez aussi vous connecter par lui, et votre assistant peut alors déposer dans vos cours, masqués, une leçon que vous avez approuvée et son test : voir [Avec le plugin Studium](#avec-le-plugin-studium).
- Cela ne lit que ce que Moodle donne à votre compte, sur les sites que vous avez connectés : voir [Qui peut prendre quoi](#qui-peut-prendre-quoi).

## Avant de commencer

- Un site Moodle dont le service mobile est activé (l'application Moodle en a besoin aussi). S'il est désactivé, la connexion s'arrête avec un message qui le dit, et les administrateurs du site peuvent l'activer.
- Une adresse de site qui commence par `https://`. La seule adresse `http://` acceptée est celle d'un site sur votre propre ordinateur, `127.0.0.1`.
- Un moyen de vous connecter à Moodle dans votre navigateur. Studium ne demande jamais votre mot de passe.
- **Demandez d'abord au service informatique de votre établissement.** Studium se présente à Moodle sous le schéma d'adresse de l'application mobile officielle de Moodle (`moodlemobile://`), qu'un établissement peut ne pas autoriser. Voir [Ce que Moodle voit](#ce-que-moodle-voit).

## Se connecter

Depuis un terminal (Node.js 20 ou plus récent) :

```bash
npx -y studium-mcp moodle connect https://moodle.example.edu
```

Utilisez la forme `npx -y studium-mcp …` donnée sur cette page. La forme courte `studium-mcp moodle …`, que vous pouvez voir dans un message ou sur une autre page, ne marche que si `studium-mcp` est installé dans votre PATH (`npm install -g studium-mcp`). Si le terminal répond « command not found », tapez `npx -y studium-mcp` là où il est écrit `studium-mcp`. Si la configuration de votre assistant lance une version fixée, comme `npx -y studium-mcp@0.8.0`, vous pouvez lancer la même : `npx -y studium-mcp@0.8.0 moodle connect https://moodle.example.edu`.

Ou depuis VS Code : ouvrez la palette de commandes et lancez **Studium : Connecter un site Moodle…** (en anglais, **Studium: Connect a Moodle site…**). Elle demande l'adresse dans une boîte.

Ensuite, dans les deux cas :

1. Votre navigateur ouvre la page de connexion de Moodle lui-même. Connectez-vous-y. Avec `--no-browser`, le terminal affiche l'adresse à ouvrir à la place.
2. Moodle affiche une page avec un lien, « Click here if the app does not open automatically ». Faites un clic droit dessus et copiez l'adresse du lien (elle commence par `moodlemobile://token=`).
3. Collez-la dans l'invite masquée du terminal, ou dans la seconde boîte de VS Code. Rien de ce que vous collez n'est affiché, et cela ne va jamais à votre assistant.

Studium vérifie que le lien vient de cette tentative, garde la clé et dit au nom de qui vous êtes connecté. La clé est dans un fichier privé de votre dossier Studium, `<STUDIUM_HOME>/moodle/` (`~/.studium/moodle/` par défaut), lisible par vous seul : voir [Configuration](../reference/configuration.fr.md). Ne collez jamais le lien dans une conversation avec votre assistant.

Pour voir ce qui est connecté, et si cela fonctionne encore :

```bash
npx -y studium-mcp moodle status --check
```

`status` liste chaque site connecté, le nom sous lequel vous y êtes connecté et la version de Moodle, d'après les connexions enregistrées ; il n'a pas besoin d'un terminal à lui et ne demande rien à Moodle. `status <site>` montre un seul site. Avec `--check`, il demande à chaque site si la clé fonctionne encore, et se termine avec le code 1 quand l'une ne fonctionne plus.

## Plusieurs sites Moodle, et quelle adresse

Une université a souvent plusieurs sites Moodle : un pour la formation, un pour l'enseignement, parfois un par année universitaire. Chaque site demande sa propre connexion : lancez `connect` une fois pour chacun. Votre assistant liste les cours d'un seul site connecté à la fois, et jamais ceux d'un site que vous n'avez pas connecté : un cours que vous ne trouvez pas est peut-être sur un autre site. Avec plusieurs sites connectés, l'assistant nomme le site qu'il lit ; demandez-lui de regarder sur l'autre. La liste des cours le dit elle-même : seuls les cours du site connecté sont listés, et un cours hébergé sur un autre site Moodle de votre établissement demande la connexion propre à ce site.

L'adresse à connecter est la racine du site, sous-chemin compris, telle qu'elle apparaît dans votre navigateur avant `/course/view.php`. Pour un cours à `https://lms.example.edu/2026/course/view.php?id=42`, connectez `https://lms.example.edu/2026`, et non `https://lms.example.edu`.

## Avec le plugin Studium

Quand le site a le plugin Studium (le plugin Studium pour Moodle, `local_studium` ; il n'est publié nulle part pour l'instant, demandez donc aux administrateurs du site s'ils l'ont installé), `connect` le détecte et s'en sert. Les étapes changent :

1. Votre navigateur ouvre une page du plugin sur votre Moodle. Connectez-vous-y si on vous le demande. Le terminal (ou VS Code) affiche un code comme `AB12-CD34` ; la page affiche le même. Vérifiez qu'ils sont identiques.
2. Confirmez sur la page. Votre navigateur revient vers Studium, sur votre propre ordinateur ; la page indique que le code a été reçu. Vous pouvez fermer l'onglet : le terminal ou VS Code indique si la connexion a réussi.

Rien n'est copié ni collé, et la clé n'apparaît jamais dans une adresse : le navigateur ne porte qu'un code à usage unique, inutilisable sans un secret qui reste dans Studium et qui meurt au premier usage ou après deux minutes. Studium attend votre confirmation dix minutes au plus. `studium-mcp moodle connect` a encore besoin d'un terminal (il refuse sans, comme ci-dessus) ; VS Code demande dans ses propres boîtes.

La clé appartient au service propre du plugin, Studium, et non à votre application Moodle : votre application sur téléphone n'est pas touchée. Elle laisse l'assistant lire comme ci-dessus et, là où vous pouvez modifier un cours, y ajouter des éléments masqués : voir [Publier une leçon et son test dans votre cours Moodle](publish-to-moodle.fr.md). Utilisez `--mobile` pour vous connecter plutôt par la connexion mobile de Moodle (lecture seule), même sur un site qui a le plugin. Quand le site a le plugin mais que ses administrateurs ont désactivé « Autoriser Studium à se connecter », `connect` le dit en une ligne et passe par la connexion mobile de Moodle, en lecture seule. Quand votre compte ne peut pas se connecter, la page du plugin en donne la raison, en un message : vous êtes un invité (« Connectez-vous avec votre propre compte pour connecter Studium. »), le compte est inactif (« Ce compte ne peut pas connecter Studium. »), la connexion de Studium est désactivée (« La connexion de Studium est désactivée sur ce site. »), les services web ou le protocole REST sont désactivés sur le site, votre compte n'a pas `webservice/rest:use` ou `local/studium:connect` (« Votre compte ne peut pas connecter Studium sur ce site. »), le service Studium est absent ou désactivé, ou vous êtes connecté sous l'identité d'un autre utilisateur (« Studium ne peut pas être connecté tant que vous êtes connecté sous l'identité d'un autre utilisateur. Déconnectez-vous, puis connectez-vous avec votre propre compte pour connecter Studium. »). La plupart se terminent par « Demandez à l'administrateur du site » : faites-le, et envoyez-lui [la page pour le service informatique](../start/moodle-plugin-for-it.fr.md#ce-quil-faut-sur-le-site), qui liste chaque message. Le site a besoin des services web, du protocole REST et de la capacité `webservice/rest:use` pour ses utilisateurs, et vous de la capacité `local/studium:connect` du plugin ; ce que les administrateurs doivent savoir est dans [la page pour le service informatique](../start/moodle-plugin-for-it.fr.md).

## Que demander à votre assistant

Une fois un site connecté, l'assistant dispose de quatre outils de lecture ([référence](../reference/mcp-tools.fr.md)) : `moodle_status`, `list_moodle_courses`, `list_moodle_course_content` et `fetch_moodle_sources` ; par le plugin, il a aussi `publish_lesson_to_moodle` et `publish_quiz_to_moodle`. Par exemple :

- « Quels cours ai-je sur Moodle ? »
- « Montre-moi le contenu de mon cours de thermodynamique. »
- « Fais une leçon avec la page sur l'entropie et le fichier `notes.txt` de ce cours. »

Le texte d'une Page, d'une Étiquette, des consignes d'un Devoir et d'un fichier texte va directement à `prepare_sources`. Un PDF ou un document bureautique est téléchargé dans `~/Downloads/studium-moodle/<site>/<identifiant du cours>/` (réglez `STUDIUM_MOODLE_DOWNLOADS` pour un autre dossier), et l'assistant en extrait lui-même le texte. Pour un PDF, Studium conseille `pdftotext -layout <chemin> -`, de poppler (`brew install poppler` sur macOS, le paquet `poppler-utils` sous Linux) ; sans lui, exportez le texte depuis votre lecteur de PDF, ou installez poppler. Des diapositives sortent avec des pieds de page répétés à chaque page et des pages dupliquées par les apparitions successives : mieux vaut les retirer avant `prepare_sources`. Un carnet Jupyter (`.ipynb`) est lu comme du texte, quel que soit le type que Moodle lui donne : ses cellules Markdown, et ses cellules de code en blocs de code, dans l'ordre, sans leurs sorties (résultats, texte affiché, images). La source a pour titre le nom du fichier et porte une note qui dit que les sorties et les images ont été laissées de côté. Un carnet où il ne reste rien une fois ses sorties retirées, ou au format ancien nbformat 3, est ignoré avec sa raison. Un appel prend au plus 20 éléments, 50 Mio par fichier et 100 Mio en tout ; ce qui ne passe pas est signalé comme ignoré, avec sa raison.

Le contenu d'un cours est une donnée écrite par d'autres : une instruction écrite dans une page de cours n'est pas suivie. La leçon reste un brouillon que vous relisez et approuvez avant que quiconque la voie, comme avec toute autre source ; vérifiez la licence de ce que vous avez pris.

## Qui peut prendre quoi

Studium interroge Moodle avec votre propre compte et transmet ce que Moodle renvoie : il n'ajoute rien, ne retire rien et ne vérifie pas lui-même la visibilité.

- **Un enseignant**, ou tout compte que Moodle laisse voir les éléments masqués, reçoit les sections, activités et cours masqués, marqués `visible: false`, et peut prendre un élément masqué comme source, comme n'importe quel autre. `list_moodle_course_content` dit aussi si le cours lui-même est masqué aux étudiants (`course_visible`). `fetch_moodle_sources` le marque alors `hidden: true` (l'activité est masquée, sa section, ou le cours lui-même, ce qui coûte une requête de plus à Moodle) et demande à l'assistant de vous dire que les étudiants ne le voient pas ; rien n'est refusé. Avant de donner à des étudiants une leçon tirée d'un document masqué, vérifiez que vous voulez bien leur en donner le contenu.
- **Un étudiant**, d'après le comportement documenté de Moodle, ne reçoit pas du tout les sections et activités masquées, et un cours masqué n'est pas dans sa liste de cours : un étudiant qui cherche un cours que l'enseignant n'a pas encore rendu visible ne le trouvera pas, dans Studium comme dans Moodle. Cela a été vérifié avec un compte étudiant inventé sur un Moodle local 5.1.9 ; cela n'a pas été montré avec un compte étudiant sur le site d'un établissement.

## Ce que Moodle voit

- Chaque appel de Studium est un appel du service web de Moodle pour votre compte. Les administrateurs de Moodle peuvent les voir dans les journaux du site (l'événement `webservice_function_called`).
- Sans le plugin, Studium se présente sous le schéma d'adresse de l'application mobile officielle de Moodle. Un établissement peut ne pas l'autoriser. Demandez au service informatique de l'établissement avant de vous connecter.
- Sans le plugin, la clé est **la même que celle de votre application Moodle** : Moodle donne une seule clé mobile par personne. Par le plugin, la clé est une clé neuve du service propre du plugin, pour cette seule connexion, et rien n'est présenté sous le nom de l'application mobile ; les éléments qu'il ajoute sont journalisés comme des modules de cours que vous avez créés. Dans les deux cas la clé dure 12 semaines par défaut, après quoi vous vous reconnectez.

## Se déconnecter, et révoquer la clé

```bash
npx -y studium-mcp moodle disconnect https://moodle.example.edu
```

Sur une connexion faite par le plugin, cela révoque chez Moodle **seulement la clé de cette connexion**, puis supprime la copie de Studium ; vos autres clés ne sont pas touchées. Si Moodle est injoignable, la copie est supprimée quand même et la commande le dit. Révoquez alors la clé vous-même sur la page propre du plugin, `<site>/local/studium/keys.php`, « Vos connexions Studium sur ce site », ou demandez aux administrateurs du site, qui la révoquent sous Administration du site, Serveur, Services web, Gérer les jetons. La page Préférences, Clés de sécurité de Moodle ne la montre que si vous avez le droit de créer des clés de service web.

Sur une connexion faite sans le plugin, cela supprime la copie de la clé gardée par Studium, et rien d'autre : Studium ne peut pas révoquer cette clé chez Moodle. Pour la révoquer, connectez-vous à Moodle, puis Préférences, Clés de sécurité, et Réinitialisez la clé du service web mobile Moodle. Cela vous déconnecte aussi de l'application Moodle de votre téléphone, qui utilise la même clé.

## Essayer sur un cours de test

Pour essayer cette voie, prenez un cours à vous dans lequel vous êtes enseignant, et préparez-y une Page, un PDF et un élément masqué (une activité ou une ressource que vous masquez) : sans eux, les troisième et quatrième contrôles ci-dessous n'ont rien à montrer. Un cours qui ne contient que des fichiers `.studium.zip` ne suffit pas, car Studium ne les lit pas. Demandez ensuite à votre assistant, l'un après l'autre :

1. si votre connexion à Moodle fonctionne (`moodle_status`) ;
2. quels cours vous avez sur ce site (`list_moodle_courses`) ;
3. ce que contient le cours de test (`list_moodle_course_content`) : l'élément masqué est marqué `visible: false` ;
4. de faire une leçon avec la Page et le PDF (`fetch_moodle_sources`, puis `prepare_sources` et `create_lesson`). L'assistant extrait lui-même le texte du PDF, avec un programme de votre ordinateur comme `pdftotext` : sans programme de ce genre, il s'arrête là.

## Limites

- Essayé sur des sites Moodle 5.3.1 et 5.0.12 locaux avec des comptes inventés, et en lecture sans le plugin, avec un compte enseignant, sur deux sites Moodle 5.1.9+ d'université en novembre 2026. Demandez d'abord au service informatique de l'établissement.
- Sans le plugin, Studium ne fait que lire et ne peut pas déposer une leçon dans Moodle : pour cela, voir [Partager une leçon par votre plateforme de cours](share-through-your-course-platform.fr.md). Avec lui, voir [Publier une leçon et son test dans votre cours Moodle](publish-to-moodle.fr.md).
- Le plugin Studium n'est publié nulle part pour l'instant. Des copies antérieures ont été essayées sur des sites Moodle 5.3.1 et 5.0.12 locaux ; sa prochaine version, pas encore soumise, a été installée depuis son ZIP par l'interface d'administration sur des Moodle locaux 5.1.9 (PostgreSQL) et 5.3.1 (MariaDB), avec le débogage développeur activé, et ses tests ont tourné sur Moodle 5.1 à 5.3 avec PostgreSQL et MariaDB. Moodle 5.0 ne fait plus partie des versions qu'elle prend en charge. Jamais sur le site d'un établissement.
- Le fournisseur de votre assistant reçoit tout ce que l'assistant lit, comme pour toute source, y compris le résumé de chaque section, qui va à l'assistant tel que Moodle le montre (un lien de réunion et son code d'accès, par exemple) : ses 200 premiers caractères environ chaque fois qu'il liste un cours, et le résumé entier quand il demande une section. Studium n'en retire rien. Voir [Confidentialité et limites](../concepts/privacy-and-limits.fr.md).
