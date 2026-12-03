[English](share-through-your-course-platform.md) · Français

# Partager une leçon par votre plateforme de cours

Vous pouvez donner à vos étudiants une leçon approuvée depuis la page de votre cours, dans Moodle ou dans toute plateforme qui porte un fichier et un texte. La plateforme garde un fichier et la consigne ; la leçon se joue sur l'ordinateur de l'étudiant, et rien n'est installé dans la plateforme. Pour suivre tout le parcours débutant, voir [Essayer Studium sur un de vos cours Moodle](../tutorials/your-moodle-course.fr.md).

## Avant de commencer

- Une leçon que vous avez approuvée : voir [Relire et approuver](review-and-approve.fr.md). Si votre assistant l'a rédigée, vous pouvez l'approuver et créer son fichier dans VS Code, sans terminal.
- Ce dont chaque étudiant a besoin : VS Code et l'extension Studium. Pas de compte d'IA et pas de terminal : le panneau joue la leçon sans modèle ([VS Code](../start/vscode.fr.md)). Un étudiant sans VS Code a besoin de Node.js 20 ou plus récent et de deux commandes dans un terminal : voir [Sans VS Code](#sans-vs-code).

## 1. Empaqueter la leçon

Approuvez une leçon rédigée par l'assistant avec **Studium : Approuver une leçon pour mes étudiants…**. Studium écrit `<STUDIUM_HOME>/outbox/<nom>.studium.zip` (l'identifiant de la leçon, `self-study-<nom>`, sans `self-study-`) et propose **Montrer le fichier** et **Copier la consigne**. Si la leçon est déjà approuvée, lancez **Studium : Créer le fichier de leçon…** depuis la palette de commandes ou par un clic droit sur la leçon. Cette voie ne demande ni dépôt, ni environnement Python, ni terminal.

Quand l'assistant appelle `request_lesson_approval`, cet outil n'approuve rien : il ouvre la fenêtre Studium. Vous choisissez d'abord **Relire la leçon**, puis **Approuver…**, et saisissez votre nom. Sans VS Code ouvert avec l'extension Studium, la demande ne produit ni approbation ni fichier.

Par exemple, pour la leçon de démonstration « Découvrir Studium », **Copier la consigne** donne :

```text
Leçon : Découvrir Studium
Validée par beta-testeur le 2026-11-27. Empreinte de la leçon : 28a1072e9c98.
Rédigée avec un assistant d'IA.

1. Installez VS Code, puis l'extension Studium (https://marketplace.visualstudio.com/items?itemName=holobiomicslab.studium-vscode).
2. Téléchargez discover-studium-fr.studium.zip depuis cette page de cours.
3. Dans VS Code, ouvrez la vue Studium, choisissez « Importer un fichier de leçon » et sélectionnez le fichier téléchargé.

Dans le volet Studium, la leçon se joue sur votre ordinateur et vos réponses y restent. Si vous y associez un assistant d'IA, le fournisseur de cet assistant reçoit ce que l'assistant lit.
```

## 2. Mettre le fichier et la consigne dans le cours

1. Dans Moodle, ouvrez le cours et activez **Mode d'édition**, en haut à droite (**Edit mode** sur un Moodle en anglais).
2. Dans la section où les étudiants doivent trouver la leçon, cliquez sur le **+** en bas de la section, puis sur **Activité ou ressource** (**Activity or resource**).
3. Dans la fenêtre **Ajouter une activité ou ressource**, ouvrez l'onglet **Ressources**, choisissez **Fichier** (**File**), puis cliquez sur **Ajouter** (**Add**), en bas à droite : choisir la tuile ne suffit pas.
4. Saisissez un **Nom** (**Name**) : Moodle ne le remplit pas, et c'est ce nom que les étudiants lisent sur la page du cours.
5. Collez la consigne copiée dans **Description**, puis cochez **Afficher la description sur la page de cours** (**Display description on course page**). Sans cette case, la consigne est enregistrée, mais ni vous ni vos étudiants ne la voyez sur la page du cours.
6. Sous **Sélectionner des fichiers** (**Select files**), cliquez sur l'icône d'ajout, en haut à gauche du cadre, puis sur **Déposer un fichier** (**Upload a file**) ; choisissez le fichier `.studium.zip` et cliquez sur **Déposer ce fichier** (**Upload this file**). Gardez son nom.
7. Cliquez sur **Enregistrer et revenir au cours** (**Save and return to course**). Vous devez voir dans la section le nom donné, la mention ZIP et la consigne dessous.

Ces gestes et ces libellés ont été relevés le 3 décembre 2026 par un essai automatisé sur un Moodle 5.1.9 local avec son thème par défaut, en français et en anglais. Moodle y a accepté le fichier `.studium.zip` et gardé son nom ; un compte étudiant voyait la consigne et téléchargeait un fichier identique à l'original. Le Moodle de votre établissement peut présenter ces écrans autrement.

Si Moodle refuse le dépôt, lisez la limite qu'il affiche. Un site peut fixer une taille maximale inférieure à celle du fichier de la leçon ou interdire son type. Cette voie n'a pas été essayée sur un site qui restreint les types de fichiers. Demandez au service informatique la taille maximale et si un fichier `.studium.zip` est permis dans une ressource **Fichier** ; donnez-lui le nom et la taille du fichier, ainsi que le refus exact. Demandez-lui de relever la limite ou d'autoriser ce type avant d'inviter les étudiants à l'utiliser.

Si votre site Moodle a le plugin Studium, votre assistant peut faire cette étape pour vous, en masqué, et aussi pour le test : voir [Publier une leçon et son test dans votre cours Moodle](publish-to-moodle.fr.md). Le reste de cette page, la voie qui marche sur n'importe quelle plateforme, n'installe rien dans la plateforme.

Facultatif : ajoutez un lien qui ouvre VS Code sur la boîte d'import, en lien HTML dans une Étiquette ou une Page :

```html
<a href="vscode://holobiomicslab.studium-vscode/import">Importer la leçon dans VS Code</a>
```

Le lien ouvre la boîte de la commande **Studium : Importer une leçon…**. Il ne peut jamais nommer ni aller chercher un fichier : l'étudiant télécharge toujours le fichier depuis la page du cours et le sélectionne.

## 3. Ce que fait et voit l'étudiant

L'étudiant télécharge le fichier, puis lance **Studium : Importer une leçon…** (aussi proposée dans la vue **Leçons** vide, dans le sélecteur de cours, et par un clic droit sur un fichier `.studium.zip`). Studium vérifie le fichier, puis demande une confirmation qui montre :

- le titre de la leçon et son nombre d'étapes ;
- l'approbation que le fichier enregistre, en rappelant que c'est un enregistrement, pas une signature ;
- les 12 premiers caractères de l'empreinte de la leçon.

À la confirmation, la leçon est copiée dans la bibliothèque de l'étudiant et s'ouvre. Le fichier est lu sur l'ordinateur ; Studium ne fait aucun appel réseau pour cela.

Avant de prévenir la classe, affichez le cours avec le rôle étudiant ou utilisez un compte étudiant de test. Vérifiez que le fichier et sa consigne sont visibles, que le fichier se télécharge, que **Studium : Importer une leçon…** montre le titre, l'approbation et l'empreinte attendus, puis que la leçon s'ouvre. Cette voie n'a pas été essayée avec une classe.

## Depuis le terminal

Cette autre voie demande l'environnement Python du dépôt, où tourne `tools/experience_packet.py` (voir [Installation](../start/installation.fr.md)) :

```bash
.venv/bin/python tools/experience_packet.py pack --bundle work/library/my-course/lesson.json --out .
```

`pack` écrit `<bundle_id>.studium.zip` : `lesson.json`, `approval.json`, puis les fichiers de `assets/`, et rien d'autre (ni `reviews/`, ni `community/`, ni fichier caché comme `.DS_Store`). Il refuse une leçon dont `approval.json` manque, est incomplet ou ne correspond pas au `lesson.json` exact : approuvez de nouveau après toute modification. Il refuse aussi, sous `assets/`, un fichier que l'ordinateur d'un étudiant ne pourrait pas enregistrer (un nom avec `: * ? " < > |`, un nom de périphérique Windows comme `NUL`, deux noms qui ne diffèrent que par la casse ou les accents), un lien symbolique, plus de 2000 fichiers, un fichier de plus de 50 Mio ou plus de 200 Mio en tout ; chaque refus nomme le fichier. Les fichiers système comme `Thumbs.db` sont écartés comme les fichiers cachés. Il refuse un fichier de sortie existant sauf avec `--force`. `--language en|fr` fixe la langue de la consigne, par défaut celle de la leçon ; `--json` affiche le rapport en JSON. Il peut empaqueter sans changement une leçon d'abord rédigée par l'assistant, puis approuvée dans VS Code.

Il affiche le fichier, le titre, qui a approuvé et quand, les 12 premiers caractères de l'empreinte de la leçon, puis la même consigne à coller. Cette consigne contient **Rédigée avec un assistant d'IA.** lorsque l'enregistrement de création de la leçon indique qu'un assistant l'a rédigée.

## Ou donner un paquet SCORM

Au lieu d'un fichier et d'une consigne collée, `pack` peut écrire un fichier de plus, un paquet SCORM 1.2, que vous ajoutez au cours comme une seule activité :

```bash
.venv/bin/python tools/experience_packet.py pack --bundle work/library/my-course/lesson.json --out . --scorm12
```

Il écrit `<bundle_id>.scorm12.zip` à côté du `.studium.zip`, après les mêmes contrôles et les mêmes refus (un refus n'écrit aucun des deux fichiers). Le paquet contient un manifeste (`imsmanifest.xml`), une page (`index.html`), un petit script (`studium-scorm.js`) et le `.studium.zip`, octet pour octet. La page montre le titre de la leçon, qui l'a approuvée et quand, l'empreinte, la même consigne que celle de `pack`, un lien pour télécharger le fichier de la leçon et le lien d'import `vscode://`. Elle dit aussi que la leçon se fait sur l'ordinateur de l'étudiant et que la plateforme ne reçoit ni réponses ni note. La leçon se joue toujours dans VS Code, comme ci-dessus ; le paquet remplace seulement les deux gestes de l'étape 2 par une activité.

**Quand le choisir.** Quand votre plateforme peut porter un paquet SCORM et que vous voulez que la consigne et le fichier voyagent ensemble, ou que la plateforme affiche l'activité comme faite dès qu'un étudiant l'a ouverte. Quand elle ne le peut pas, ou qu'une ressource Fichier et un texte collé vous suffisent, gardez la voie ci-dessus.

**Ce que « terminé » veut dire, et ne veut pas dire.** Quand un étudiant ouvre la page, elle indique à la plateforme que l'activité est terminée, et rien d'autre : ni note, ni temps passé, ni réponses, et aucun nom ni identifiant d'étudiant n'est lu. « Terminé » veut donc dire que la page a été ouverte, pas que la leçon a été faite. Ne l'utilisez pas comme preuve qu'un étudiant a travaillé la leçon. Si la page est ouverte hors d'une plateforme, elle s'affiche normalement et ne signale rien.

**L'ajouter dans Moodle.** Dans votre cours, activez le mode édition, choisissez **Ajouter une activité ou une ressource**, puis **Paquetage SCORM**. Donnez-lui un nom, déposez le `.scorm12.zip` comme fichier de paquetage, et enregistrez. Réglez dans les paramètres de l'activité la règle d'achèvement voulue ; gardez en tête que la plateforme comptera l'ouverture de la page par l'étudiant.

**Taille.** Moodle et les autres plateformes limitent la taille d'un fichier déposé, souvent plus bas que les 200 Mio que `pack` permet, et un paquet contient le fichier de la leçon en plus. Une leçon avec beaucoup de figures peut être trop lourde à déposer : votre administrateur peut relever la limite, ou vous pouvez utiliser la voie du fichier.

**Dans Moodle, une ligne de note apparaît quel que soit le réglage.** Moodle note toute activité SCORM. Dans notre essai sur Moodle 5.1.9, le paquet n'a envoyé aucune note, et pourtant, avec les réglages par défaut de Moodle (méthode d'évaluation « Note la plus haute », note maximale 100), l'étudiant lisait « Grade reported: 0% » sur la page de l'activité et le carnet de notes de l'enseignant avait une colonne affichant 0,00. Mettre la **Note maximale** à 0 laissait une colonne à 0,00, et Moodle refusait alors de masquer cet élément de note. La méthode « Objets d'apprentissage » donnait 1 sur 1, compté dans le total du cours. Le formulaire n'a pas de choix « sans note ». Ce qui a marché : garder la note maximale par défaut, puis masquer l'élément de note de l'activité dans la **Configuration du carnet de notes** ; le relevé de notes de l'étudiant ne le montrait plus et il sortait du total du cours, l'enseignant voyant toujours la colonne. La ligne sur la page de l'activité vient du réglage **Display attempt status** (affichage de l'état des tentatives) ; nous n'avons pas essayé de le désactiver. Pour l'achèvement, la condition **Require status: Completed** (statut requis : terminé) sans **Receive a grade** (recevoir une note) a montré l'activité comme faite dès que l'étudiant l'avait ouverte. Dans Moodle, préférez donc la voie du fichier ci-dessus ou [le plugin Studium](publish-to-moodle.fr.md), qui n'affichent aucune note ; le paquet SCORM est fait pour une plateforme qui n'a ni l'un ni l'autre.

**Ce qui a été essayé.** Le paquet a des tests automatisés (son contenu, son déterminisme, l'échappement du titre, et le script avec une fausse plateforme). Le 29 novembre 2026, il a été essayé sur un Moodle 5.1.9 local jetable, en anglais et en français : Moodle a accepté le paquet comme SCORM 1.2 (ajouté par l'interface de programmation de Moodle, puis par le formulaire de dépôt de l'activité), un compte étudiant l'a ouvert dans Chromium, la page s'est affichée, le fichier de la leçon s'est téléchargé depuis la page avec les octets écrits par `pack`, `studium-mcp import` l'a accepté, et Moodle a enregistré pour la tentative une heure de début, `cmi.core.lesson_status = completed` et un temps total nul, sans score, y compris quand le navigateur était tué trois secondes après l'ouverture. Le même jour, il a été essayé sur deux autres lecteurs. Sur SCORM Cloud (le service de test en ligne de Rustici), les deux paquets ont été importés comme SCORM 1.2 sans avertissement ; une première version du script fermait sa session dès l'ouverture de la page, et ce lecteur fermait alors la fenêtre du cours au bout d'environ trois secondes : le script ferme donc maintenant la session quand la page est quittée ; avec lui la page est restée affichée, le fichier de la leçon s'est téléchargé à l'identique, et le service a enregistré « completed » sans score. Sur un Chamilo 1.11.42 local jetable, avec les deux versions du script : un enseignant a importé le paquet dans les **Parcours** sans avertissement, la page s'est affichée, le fichier s'est téléchargé à l'identique, l'étudiant voyait une progression de 100 % et aucune note, et les rapports de l'enseignant montraient 100 % de progression et « 0 % » de points. Sur un Open edX local jetable (Tutor 22, avec le XBlock SCORM 19.0.5 ajouté, Open edX n'ayant pas SCORM d'origine), avec la première version du script seulement : Studio a accepté le paquet sans avertissement, la page s'est affichée, le fichier s'est téléchargé à l'identique, et la plateforme a enregistré « completed » ; l'étudiant lisait « (0/1 points) completed » sous l'activité et une note de cours de 0 %, parce que ce XBlock est noté par défaut (désactiver **Scored** n'a pas été essayé), et le XBlock a enregistré de lui-même l'identifiant et le nom de l'étudiant à côté du statut, que le paquet ne lit ni n'envoie. Non essayé : le sélecteur d'activités de Moodle, une autre version de ces plateformes, le site d'un vrai établissement, Firefox ou Safari, et Canvas, Brightspace ou Blackboard, pour lesquels rien n'est affirmé. Une plateforme peut jouer un paquet SCORM dans un cadre qui bloque un téléchargement ; la page garde alors la consigne lisible.

## Sans VS Code

Un étudiant qui n'utilise pas VS Code a besoin de [Node.js](https://nodejs.org) 20 ou plus récent et d'un terminal. Une fois le fichier téléchargé depuis la page du cours, deux commandes :

```bash
npx -y studium-mcp import ~/Downloads/my-course.studium.zip
npx -y studium-mcp play
```

`import` vérifie le fichier, n'écrit encore rien, et montre les mêmes informations que la boîte de dialogue de VS Code : le titre de la leçon et son nombre d'étapes, l'approbation que le fichier enregistre (un enregistrement, pas une signature, ou qu'aucune n'est enregistrée, ou que la leçon a changé depuis son approbation), les 12 premiers caractères de l'empreinte de la leçon, le nombre de fichiers de l'archive qu'il ne copiera pas, et le dossier de la bibliothèque où il écrira. Il demande ensuite oui ou non. Sans terminal, il n'écrit rien à moins que vous n'ajoutiez `--yes`, et le dit. Une leçon différente sous le même identifiant n'est remplacée qu'avec `--replace` et une seconde confirmation, qui dit ce que remplacer fait. `play` ouvre la leçon dans le navigateur ([Jouer une leçon dans votre navigateur](../start/browser.fr.md#jouer-une-leçon-venue-dune-page-de-cours)). Les options sont dans [Outils en ligne de commande](../reference/cli.fr.md#studium-mcp-import).

## Si le téléchargement ne s'importe pas

- **Le navigateur a renommé le fichier** (`mon-cours.studium (1).zip`, après un second téléchargement) : il s'importe de la même façon. Studium propose l'import sur tout fichier `.zip` dont le nom contient `.studium`, et `studium-mcp import` prend le nom que vous lui donnez.
- **Il n'y a pas de fichier, seulement un dossier** : le navigateur a décompressé le zip. Safari le fait avec son réglage par défaut **Ouvrir automatiquement les fichiers fiables** (réglages Général). Décochez-le et téléchargez de nouveau, ou utilisez un autre navigateur. Studium importe un fichier, pas un dossier.

## Mettre à jour une leçon

Approuvez de nouveau, empaquetez de nouveau, et remplacez le fichier dans le cours. Quand un étudiant importe le nouveau fichier :

- la même leçon déjà présente dans la bibliothèque est ouverte ; si le fichier porte une approbation qui correspond à la leçon, son enregistrement d'approbation et ses figures sont mis à jour s'ils diffèrent, et sinon rien n'est écrit ;
- une leçon différente sous le même identifiant (`bundle_id`) n'est remplacée qu'après une seconde confirmation (dans un terminal, avec `--replace`). La progression est conservée, car elle est enregistrée sous l'identifiant de la leçon, de même que les contributions de la classe du dossier `community/` de la leçon.

## En salle

Là où une équipe informatique prépare les ordinateurs, mettez les leçons dans un dossier partagé et sautez l'import : voir [Postes de salle de TP](../start/classroom-workstations.fr.md). Pour ce qu'on demande à l'établissement, voir [Studium pour l'informatique et la protection des données](../start/for-it-and-data-protection.fr.md).

## Ce que vous ne verrez pas

Aucune vue de classe ne revient par cette voie. Un rapport de classe demande une télémétrie consentie, réunie en un même lieu : voir [Suivre une classe](follow-a-class.fr.md).

## Ce que contient le fichier

Le `lesson.json` entier, clés de réponse comprises. N'importe quel étudiant peut ouvrir le fichier et les lire : cette voie ne convient pas à un test noté.

## Ce qu'est et n'est pas `approval.json`

C'est un enregistrement de votre approbation, lié aux octets exacts de `lesson.json`. Ce n'est pas une signature : n'importe qui peut écrire un fichier qui prétend à une approbation. Ce qui dit aux étudiants d'où vient le fichier, c'est la page de votre cours. Il ne couvre que `lesson.json` : les figures de `assets/` ne font pas partie de l'empreinte.

## Ce que la plateforme enregistre

Moodle journalise qu'un étudiant a consulté la ressource. Studium ne lui envoie rien, sauf si vous avez connecté Studium au site : voir [Connecter Studium à votre site Moodle](connect-a-moodle-site.fr.md).

## Limites

- Essayé : des tests automatiques de l'empaqueteur, de l'importeur et de `studium-mcp import` ; `studium-mcp import` lancé dans un terminal sous macOS, avec un `STUDIUM_HOME` temporaire, sur un fichier fait par `pack`, jusqu'à ce que `studium-mcp play` liste la leçon ; un aller-retour scripté de `pack` à l'installation, avec une empreinte identique ; sur un Moodle 5.3.1 local jetable aux réglages par défaut, avec un zip fait à la main (pas produit par `pack`) : dépôt comme ressource Fichier par un enseignant éditeur, téléchargement par un étudiant avec des octets identiques, refus sans session, un lien `vscode://` conservé dans une Étiquette et une Page. Le 28 novembre 2026, par une personne sous macOS : un fichier produit par `pack` a été déposé sur le Moodle d'une université et téléchargé deux fois avec Brave, les deux téléchargements avaient les octets de l'original, et `studium-mcp import` a accepté l'un d'eux ; un import par la palette de commandes et la boîte de choix de fichier dans une vraie fenêtre VS Code, avec l'extension construite depuis la branche de développement.
- Non essayé : le paquet SCORM ailleurs que sur un Moodle 5.1.9 local, un Chamilo 1.11.42 local, un Open edX local et SCORM Cloud (voir [Ou donner un paquet SCORM](#ou-donner-un-paquet-scorm)) ; l'entrée du clic droit et le remplacement d'une leçon dans une vraie fenêtre VS Code (des pilotes les ont exercés avec un faux VS Code) ; un clic sur un lien `vscode://` dans un vrai navigateur ; Safari ; une autre version de Moodle (la version du site de cette université n'a pas été vue) ou un site qui restreint les types de fichiers ; un ENT ou Teams ; `studium-mcp import` sous Windows ou Linux ; VS Code sous Windows ou Linux ; une classe.
