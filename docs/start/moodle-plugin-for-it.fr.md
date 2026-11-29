[English](moodle-plugin-for-it.md) · Français

# Le plugin Studium pour Moodle : une page pour le service informatique

Cette page s'adresse aux administrateurs d'un site Moodle et à la personne chargée de la protection des données. Elle dit ce que le plugin Studium pour Moodle (`local_studium`) ajoute à un site, ce que Moodle journalise quand on l'utilise, et comment le désactiver et révoquer une clé. Il est facultatif : Studium fonctionne avec un site Moodle sans lui, [en lecture seule](../teach/connect-a-moodle-site.fr.md), et un enseignant peut toujours [remettre un fichier de leçon à la main](../teach/share-through-your-course-platform.fr.md). Pour ce que Studium demande à un établissement dans son ensemble, voir [Studium pour l'informatique et la protection des données](for-it-and-data-protection.fr.md).

## État

- Le plugin n'est publié nulle part pour l'instant : son dépôt n'a pas d'adresse publique, et il n'y a pas de téléchargement à citer. Ne l'installez qu'à partir d'une copie qu'on vous a remise et que vous avez lue.
- Des copies antérieures du plugin ont été essayées sur des sites Moodle 5.3.1 et 5.0.12 locaux avec des comptes inventés. Sa prochaine version, pas encore soumise, a été installée depuis son ZIP par l'interface d'administration sur des Moodle locaux 5.1.9 (PostgreSQL) et 5.3.1 (MariaDB), avec le débogage développeur activé, et ses tests ont tourné sur Moodle 5.1 à 5.3 avec PostgreSQL et MariaDB. Moodle 5.0 ne fait plus partie des versions que cette prochaine version prend en charge. Jamais sur le site d'un établissement : essayez-la d'abord sur un site de test.

## Ce qu'il fait

Avec le plugin, un enseignant connecte Studium à son compte en une confirmation sur une page du site, puis son assistant peut, **quand l'enseignant le demande**, ajouter à un cours que l'enseignant modifie :

- une ressource **Fichier** qui contient une leçon que l'enseignant a approuvée, avec la consigne d'import pour les étudiants en description (et remplacer ce fichier plus tard) ;
- un **test** fait des questions de la même leçon, dans la banque de questions propre au test.

Tout ce qu'il crée est **masqué** ; aucun réglage ni appel ne le crée visible, et remplacer un fichier masque de nouveau l'élément. L'afficher aux étudiants est le geste de l'enseignant dans Moodle. Le plugin n'écrit ni note, ni réglage, ni rien sur les étudiants, et ne modifie jamais un élément qu'il n'a pas créé.

## Ce qu'il ajoute au site

| Quoi | Détail |
|---|---|
| Deux pages | `/local/studium/connect.php`, où une personne connectée confirme la connexion ; et `/local/studium/keys.php`, « Vos connexions Studium sur ce site », où une personne connectée voit ses propres clés du service « Studium » (nom, création, dernier usage, validité ; jamais la clé elle-même) et révoque chacune par un bouton. Les invités et les sessions « connecté sous l'identité d'un autre » y sont refusés |
| Sept fonctions de service web | `local_studium_get_public_info` et `local_studium_exchange_code` (appelables sans session : elles ne portent aucune donnée personnelle et la seconde exige un code à usage unique et son vérificateur), puis `local_studium_get_info`, `local_studium_add_lesson_file`, `local_studium_replace_lesson_file`, `local_studium_add_quiz` et `local_studium_revoke_token` |
| Un service externe | « Studium » (nom court `local_studium`) : les fonctions ci-dessus, sauf les deux premières, et les six fonctions de lecture que Studium utilise sur tout site (informations du site, cours de la personne, contenu d'un cours, pages, étiquettes et devoirs). Ses clés peuvent télécharger et téléverser des fichiers |
| Deux capacités | `local/studium:connect`, au niveau du système, accordée par défaut à tout utilisateur authentifié ; `local/studium:publish`, au niveau du cours, accordée par défaut aux rôles enseignant avec droits d'édition et gestionnaire |
| Deux interrupteurs | « Autoriser Studium à se connecter » et « Autoriser Studium à ajouter des ressources », actifs par défaut, dans la page de réglages du plugin (`enableconnect` et `enablewrites`) |
| Une table | `local_studium_item` : pour chaque élément que le plugin a créé, l'identifiant du module, le cours, son type (leçon ou test), l'identifiant et l'empreinte de la leçon, et des dates. **Aucun identifiant d'utilisateur et aucune donnée personnelle.** Un observateur supprime la ligne quand le module est supprimé |
| Deux caches d'application | `pendingconnect` (codes à usage unique) et `pendingconnectuser` (le code en attente de chaque personne), voir plus bas |
| Un événement | `token_issued`, déclenché quand une connexion crée une clé |

## Ce qu'il conserve sur une personne

Le plugin met en œuvre l'API de confidentialité de Moodle avec un fournisseur de métadonnées (c'est la prochaine version du plugin, pas encore soumise). Il déclare :

- **Un emplacement externe : le programme Studium, sur l'ordinateur de la personne.** Il reçoit la clé de service web, et avec cette clé il lit l'identifiant d'utilisateur, le nom d'utilisateur et le nom complet de la personne, les cours où elle est inscrite, et le contenu de ces cours tel qu'elle le voit.
- **Des liens vers trois parties du cœur de Moodle :** les jetons de service web (les clés que le plugin crée sont des jetons de Moodle lui-même), les fichiers (le fichier de leçon téléversé) et la banque de questions (les questions d'un test).

Le plugin ne conserve aucune donnée personnelle dans des tables qui lui soient propres : son unique table n'a aucun champ utilisateur. Pendant une connexion, le cache d'application du plugin garde, peu de temps, l'identifiant d'utilisateur de la personne avec un code à usage unique, utilisable une seule fois et seulement dans les deux minutes. Dans le détail, il y a deux entrées : sous le code à usage unique, l'identifiant d'utilisateur de la personne, le défi envoyé par Studium et l'heure, valables 120 secondes au plus ; et un repère par personne, qui désigne ce code en attente, jusqu'à ce que le code soit échangé ou remplacé par une nouvelle connexion de la même personne. Un échange fait dans les deux minutes supprime les deux, qu'il émette une clé ou soit refusé. Un code jamais échangé n'est plus utilisable après deux minutes, mais le stockage de cache par fichiers, celui de Moodle par défaut, laisse son entrée sur le disque jusqu'à ce que la même personne se connecte à nouveau ou que les caches soient purgés. Le plugin est sous licence GPL-3.0-or-later et n'a aucune bibliothèque tierce.

## Ce qu'il faut sur le site

- Les services web activés, le protocole **REST** activé, et la capacité `webservice/rest:use` pour les utilisateurs qui se connecteront. Quand un compte ne peut pas se connecter, la page du plugin donne une raison précise, dans la langue de la personne (voir le tableau ci-dessous).

| Ce qui ne va pas | Ce que dit la page |
|---|---|
| Le compte est un invité | « Connectez-vous avec votre propre compte pour connecter Studium. » |
| Le compte est suspendu, supprimé, non confirmé ou ne peut pas se connecter | « Ce compte ne peut pas connecter Studium. » |
| « Autoriser Studium à se connecter » est décoché | « La connexion de Studium est désactivée sur ce site. » |
| Les services web sont désactivés | « Les services web sont désactivés sur ce site : Studium ne peut pas se connecter. Demandez à l'administrateur du site. » |
| Le protocole REST n'est pas activé | « Le protocole REST n'est pas activé sur ce site : Studium ne peut pas se connecter. Demandez à l'administrateur du site. » |
| `local/studium:connect` manque | « Votre compte ne peut pas connecter Studium sur ce site. » |
| `webservice/rest:use` manque | « Votre compte ne peut pas utiliser le protocole REST des services web : Studium ne peut pas se connecter. Demandez à l'administrateur du site. » |
| Le service « Studium » est absent ou désactivé | « Le service Studium est absent ou désactivé sur ce site. Demandez à l'administrateur du site. » |
| La personne est connectée sous l'identité d'un autre utilisateur | « Studium ne peut pas être connecté tant que vous êtes connecté sous l'identité d'un autre utilisateur. Déconnectez-vous, puis connectez-vous avec votre propre compte pour connecter Studium. » |
- Sur les sites essayés, activer le réglage des services web mobiles de Moodle a aussi accordé `webservice/rest:use` aux utilisateurs authentifiés. Si vous l'activez, ou l'avez activé pour l'application Moodle, tout utilisateur authentifié peut utiliser REST.
- `local/studium:connect` du plugin pour se connecter et `local/studium:publish` pour publier, en plus des droits propres à Moodle pour ajouter une ressource Fichier ou un test et une question à un cours (`moodle/course:manageactivities`, `mod/resource:addinstance`, `mod/quiz:addinstance`, `moodle/question:add`). Un étudiant et un enseignant sans droits d'édition ne peuvent pas publier.
- Sur Moodle 5.3, dont le code web est sous `public/`, le dossier du plugin est `public/local/studium`. Sur Moodle 5.0, le code web n'est pas sous `public/`, et le dossier est `local/studium`. La prochaine version du plugin a été installée sur 5.1.9 et 5.3.1 et ne prend plus en charge la 5.0 ; vérifiez où votre version range ses plugins locaux.

## Comment une connexion se passe

1. Sur l'ordinateur de l'enseignant, `studium-mcp moodle connect <site>` (ou la commande de VS Code) ouvre `<site>/local/studium/connect.php` dans le navigateur, avec un `state` aléatoire, un port sur `127.0.0.1` et le défi d'un secret (un vérificateur) qui ne quitte pas Studium avant l'étape 4.
2. L'enseignant se connecte à Moodle comme d'habitude. La page vérifie le compte (ni un invité, ni un compte inactif, ni une session « connecté sous l'identité d'un autre », les capacités, l'interrupteur, les services web et REST actifs, le service activé), affiche le code que le terminal affiche aussi, et demande une confirmation.
3. À la confirmation, le plugin ne crée **encore aucune clé**. Il fabrique un code à usage unique, gardé 120 secondes dans un cache de Moodle, et redirige le navigateur vers `http://127.0.0.1:<port>/studium-callback`, sur l'ordinateur même de l'enseignant, avec le `state` et le code. La clé n'est dans aucune adresse.
4. Studium envoie le code avec son vérificateur à `local_studium_exchange_code`. Le plugin supprime le code, vérifie son âge et le vérificateur, revérifie les droits du compte, crée une clé neuve du service Studium pour cette personne, et la renvoie dans le corps de cette seule réponse. Tout échec donne la même erreur.

Chaque connexion crée sa propre clé. Se connecter à nouveau depuis le même Studium révoque la clé qu'il remplace, au mieux : si Moodle est injoignable, la nouvelle clé est tout de même créée et l'ancienne peut rester active jusqu'à son expiration ou à sa révocation. Une personne voit et révoque ses propres clés sur `/local/studium/keys.php`. Une clé dure autant que la durée des clés de Moodle (12 semaines par défaut), après quoi la personne se reconnecte.

## Ce que Moodle journalise

- `webservice_function_called`, pour chaque appel fait avec la clé (l'événement de Moodle, comme pour l'application mobile).
- `token_issued` (l'événement du plugin), quand une connexion crée une clé.
- `course_module_created` et `course_module_updated` (les événements de Moodle) quand un élément est ajouté ou remplacé, comme si l'enseignant l'avait ajouté à la main ; son utilisateur est l'enseignant. L'événement `question_created` du cœur est déclenché pour chaque question du test.
- Les événements habituels de consultation de l'élément, une fois affiché.

Studium garde sa copie de la clé dans un fichier privé de l'ordinateur de l'enseignant, lisible par cette personne seule, et ne la montre jamais à l'assistant.

## Le désactiver, et révoquer une clé

| Pour | Faire |
|---|---|
| Arrêter toute publication | décocher « Autoriser Studium à ajouter des ressources » dans les réglages du plugin ; les fonctions d'écriture répondent que les écritures sont désactivées |
| Arrêter les nouvelles connexions | décocher « Autoriser Studium à se connecter » ; la page de connexion et l'échange du code refusent, et Studium se rabat sur la connexion mobile de Moodle, en lecture seule, là où le service mobile est actif |
| Arrêter d'un coup toutes les clés du plugin | désactiver le service externe « Studium » (Administration du site, Serveur, Services web, Services externes) |
| Révoquer une clé, en administrateur | Administration du site, Serveur, Services web, Gérer les jetons : supprimer le jeton du service Studium |
| Révoquer une clé, en tant que personne | `studium-mcp moodle disconnect <site>`, qui révoque **seulement la clé de cette connexion** chez Moodle et supprime la copie de Studium ; ou la page propre du plugin, `/local/studium/keys.php`, « Vos connexions Studium sur ce site ». Pas Préférences, Clés de sécurité : Moodle n'y montre les clés qu'aux utilisateurs qui ont `moodle/webservice:createtoken` |
| Retirer le plugin | révoquer d'abord les clés, puis désinstaller le plugin comme tout plugin Moodle ; la table part avec lui, et les éléments qu'il a créés restent dans les cours comme des éléments Moodle ordinaires |

`disconnect` ne touche jamais les autres clés de la personne, comme celle de l'application Moodle.

## Limites

- Cette page décrit le plugin. Ce n'est pas une déclaration de conformité.
- Installé seulement sur les sites Moodle locaux nommés sous « État », avec des comptes inventés ; pas sur le site d'un établissement, ni sur une autre version de Moodle (les tests ont tourné sur 5.1 à 5.3), ni sur une grappe de serveurs web.
- La page de réglages du plugin et le chemin des administrateurs vers les jetons sont ceux de Moodle 5.3.1 ; vérifiez les noms sur votre version.
