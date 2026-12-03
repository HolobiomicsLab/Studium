[English](your-moodle-course.md) · Français

# Essayer Studium sur un de vos cours Moodle

Cette page vous conduit d'un cours Moodle existant à une leçon que vos étudiants peuvent télécharger et importer. Vous travaillez dans VS Code et Moodle ; nul besoin d'un terminal, d'un clone du dépôt ou du plugin Studium qui n'est pas encore publié.

Studium est un prototype de recherche : faites ce premier essai sur un cours sans enjeu, et relisez la leçon avant de la donner à des étudiants.

## Ce que vous obtenez

Votre assistant ne lit que les éléments du cours que vous choisissez et prépare une leçon. Vous la relisez et l'approuvez dans VS Code, qui crée un fichier `.studium.zip` et une consigne pour les étudiants. Vous les ajoutez vous-même à Moodle comme ressource Fichier.
Les étudiants suivent la leçon sur leur propre ordinateur ; leurs réponses restent dans leur panneau Studium.

## Ce qu'il vous faut

- Un cours Moodle dans lequel vous enseignez, de préférence sans contenu sensible pour ce premier essai.
- [VS Code et l'extension Studium](../start/easy-start.fr.md).
- Un assistant qui s'exécute sur votre ordinateur et peut se connecter à Studium. Un assistant qui n'existe que dans un navigateur web, comme ChatGPT, le chat Copilot ou Le Chat sur le web, ne peut pas démarrer le serveur Studium local.
- Un compte étudiant de test ou un autre moyen proposé par votre établissement pour vérifier le cours comme un étudiant.

## Ce qui quitte votre ordinateur, et pour qui

Choisissez un cours sans données personnelles, résultats non publiés ou sujet d'examen. Moodle reçoit des appels en lecture seule du service web effectués avec votre compte et les journalise. Le fournisseur de votre assistant reçoit ce que celui-ci lit : la liste de vos cours, environ 200 caractères du résumé de chaque section lorsqu'il liste un cours, le résumé complet d'une section lorsqu'il le demande et les documents que vous sélectionnez.
Un élément masqué l'est pour les étudiants, pas pour le compte d'un enseignant, l'assistant ou son fournisseur.

Sans le plugin Moodle, Studium n'écrit rien dans Moodle. La clé de connexion mobile reste sur votre ordinateur, mais c'est la même que celle de votre application Moodle ; la réinitialiser déconnecte l'application. Lisez la page complète sur la [confidentialité et les limites](../concepts/privacy-and-limits.fr.md) avant un essai avec une classe.

## Demander d'abord l'accord de votre service informatique ou de votre délégué à la protection des données

Remplacez les passages entre crochets, puis envoyez ce message avant de vous connecter :

> Je souhaite essayer Studium avec l'un de nos cours Moodle. Studium connectera mon propre compte en lecture seule par le service web mobile que Moodle fournit déjà à son application,
> et se présentera sous le schéma d'adresse `moodlemobile://`. Le fournisseur de l'assistant, [nom du fournisseur], recevra les listes de cours, les résumés de sections et les documents que je choisirai de lire,
> y compris tout élément masqué que je sélectionnerai explicitement. Moodle journalise ces appels comme des appels de service web. Sans le plugin Studium, la connexion utilise la même clé que mon application Moodle.
> Est-ce autorisé pour [nom du cours] et dois-je suivre des consignes locales particulières ?

## Réaliser le parcours

### 1. Installer Studium dans VS Code

Installez VS Code, puis l'extension Studium comme indiqué dans [Démarrer sans terminal](../start/easy-start.fr.md).
Vous devriez voir l'icône **Studium** et la vue **Leçons**. Ne clonez aucun dépôt et n'installez pas Python.

### 2. Relier un assistant

Il vous faut un assistant d'IA qui tourne sur votre ordinateur, avec le compte que vous avez déjà. Il vous faut un assistant d'IA qui tourne sur votre ordinateur, avec le compte que vous avez déjà. Ce tableau dit ce qui a été essayé avec chacun ; ce n'est pas un classement. Seul Claude Code a aussi été essayé sur un cours Moodle.

| Assistant | Ce qui a été essayé | Instructions |
|---|---|---|
| Copilot dans VS Code | L'extension donne son serveur à Copilot ; des tests automatisés le vérifient face à une imitation de VS Code, mais cette voie n'a pas été essayée dans une vraie session Copilot. GitHub indique que les enseignants vérifiés peuvent avoir droit à Copilot Pro gratuitement. | [Copilot](../start/copilot.fr.md) |
| Mistral Vibe | Le 26 novembre 2026, sous macOS, en ligne de commande et dans l'extension Vibe pour VS Code : Vibe a construit une leçon à partir d'un fichier de notes. | [Mistral Vibe](../start/vibe.fr.md) |
| Claude Code | Les 26 et 27 novembre 2026, sous macOS : le serveur s'est connecté et une conversation a lancé la leçon de démonstration. Le 29 novembre 2026, il a lu un cours sur deux sites Moodle universitaires et en a tiré une leçon. | [Claude Code](../start/claude-code.fr.md) |
| Codex, d'OpenAI | Les 26 et 27 novembre 2026, sous macOS, en ligne de commande : une leçon construite à partir d'un fichier de notes. L'application Codex et Codex dans VS Code n'ont pas été essayés. | [Codex](../start/codex.fr.md) |

Cursor, OpenCode et Claude Desktop se relient de la même façon : voir [Connecter votre assistant](../start/harnesses.fr.md).

Avec Copilot, il n'y a rien à faire : l'extension lui fournit le serveur. Pour les autres, ouvrez la palette de commandes de VS Code (`Cmd+Shift+P` ou `Ctrl+Shift+P`), lancez **Studium : Relier un assistant…**, cochez votre assistant, validez, puis redémarrez-le comme l'indique sa page. Vérifiez ensuite comme l'indique [Démarrer sans terminal](../start/easy-start.fr.md#vérifier-que-tout-marche).

### 3. Connecter votre site Moodle

Ouvrez l'une des pages de votre cours. À partir d'une adresse comme `https://moodle.example.edu/2026/course/view.php?id=42`, ne gardez que `https://moodle.example.edu/2026`. Dans la palette de commandes, lancez **Studium : Connecter un site Moodle…** et saisissez cette adresse racine.

Votre navigateur ouvre Moodle. Connectez-vous si Moodle vous le demande. Moodle affiche alors une page presque vide qui porte le lien **Cliquez ici si l'app ne s'ouvre pas automatiquement.** Sur un Moodle en anglais, ce lien s'appelle **Click here if the app does not open automatically.** Dans notre essai, un bandeau vert « Votre enregistrement a été confirmé » surmontait le lien : il est sans importance.

Ne cliquez pas sur ce lien. Faites un clic droit dessus, copiez l'adresse du lien, puis collez-la dans le champ de VS Code, qui la masque. Ne la collez jamais dans la conversation avec l'assistant.

Si Moodle affiche à la place un encadré rouge « Plugin inactif ou pas configuré. », ce n'est pas un refus : sur ce site, la page ne donne le lien que juste après une connexion. Si une session Moodle est ouverte dans ce navigateur, déconnectez-vous (menu en haut à droite, **Déconnexion**). Cliquez ensuite sur **Connexion**, en haut à droite, et connectez-vous : Moodle revient à la page, avec le lien cette fois. Sur un tel site, la boîte de VS Code le rappelle.

La notification de réussite commence par **« Studium est connecté à [site] au nom de [personne] »** et indique que l'assistant peut lister et lire les cours, mais pas modifier Moodle. Pour en savoir plus, voir [Connecter Studium à votre site Moodle](../teach/connect-a-moodle-site.fr.md).

### 4. Vérifier la connexion

Demandez à votre assistant :

> Vérifie ma connexion Moodle et dis-moi sur quel site et sous quel nom je suis connecté. Ne me demande ni adresse, ni mot de passe, ni clé.

Il doit vous donner l'adresse de votre site et votre nom, et dire que la connexion fonctionne. Si plusieurs sites apparaissent, dites-lui lequel utiliser.

### 5. Choisir un petit premier ensemble de sources

Commencez par une Page Moodle visible ou un court fichier texte, sur un seul objectif d'apprentissage. Demandez à l'assistant de lister le cours et son contenu, puis nommez l'élément choisi. S'il signale qu'un élément est masqué, vos étudiants ne le voient pas : laissez-le de côté, sauf si vous voulez vraiment l'utiliser et que vous pouvez l'envoyer au fournisseur de l'assistant.

### 6. Demander la leçon

Copiez et adaptez cette demande :

> Dans mon cours Moodle « [nom du cours] », utilise uniquement « [Page visible ou fichier texte] » pour préparer en français une leçon Studium destinée à mes étudiants sur [objectif d'apprentissage].
> Dis-moi ce que tu as lu et ce que tu as laissé de côté. Montre-moi le plan proposé avant de créer la leçon, puis demande-moi de la relire dans VS Code.

L'assistant devrait nommer la source sélectionnée, montrer un plan, créer le brouillon et demander à l'extension Studium d'ouvrir la fenêtre d'approbation. Il ne doit rien publier dans Moodle.

### 7. Relire et approuver dans VS Code

Jouez la leçon dans le panneau Studium et faites corriger ce qui doit l'être par l'assistant. Quand elle vous convient, dites-lui : « Prépare cette leçon pour mes étudiants. » Une fenêtre s'ouvre dans VS Code ; l'assistant ne peut pas approuver à votre place.

1. Choisissez **Relire la leçon** et relisez-la : vous êtes la seule personne à vérifier ses questions et ses réponses attendues.
2. Rouvrez la fenêtre avec la commande **Studium : Approuver une leçon pour mes étudiants…**, choisissez **Approuver…**, puis saisissez le nom que vos étudiants liront.
3. Vous devez voir **Studium : le fichier `<nom>.studium.zip` est prêt.** Choisissez **Montrer le fichier**, puis **Copier la consigne**.

Le fichier est dans la boîte de sortie de votre dossier Studium. La consigne dit à vos étudiants qui a validé la leçon et qu'un assistant d'IA l'a rédigée. Le détail est dans [Relire et approuver](../teach/review-and-approve.fr.md#approuver-dans-vs-code-sans-terminal).

### 8. Ajouter le fichier et la consigne à Moodle

Studium ne dépose rien dans Moodle : c'est vous qui le faites, dans votre cours.

1. Activez **Mode d'édition**, en haut à droite de la page du cours.
2. Dans la section voulue, cliquez sur le **+** en bas de la section, puis sur **Activité ou ressource**.
3. Dans l'onglet **Ressources**, choisissez **Fichier**, puis cliquez sur **Ajouter**.
4. Saisissez un **Nom** : c'est ce que vos étudiants liront sur la page du cours.
5. Collez la consigne dans **Description** et cochez **Afficher la description sur la page de cours**. Sans cette case, vos étudiants ne voient pas la consigne.
6. Sous **Sélectionner des fichiers**, cliquez sur l'icône d'ajout du cadre, puis sur **Déposer un fichier** ; choisissez le fichier `.studium.zip` sans le renommer et cliquez sur **Déposer ce fichier**.
7. Cliquez sur **Enregistrer et revenir au cours**. Vous devez voir dans la section le nom donné et la consigne dessous.

Ces libellés ont été relevés le 3 décembre 2026 sur un Moodle 5.1.9 local, avec son thème par défaut ; le Moodle de votre établissement peut les présenter autrement.

Le parcours manuel détaillé figure dans [Partager sur votre plateforme de cours](../teach/share-through-your-course-platform.fr.md).

### 9. Vérifier comme un étudiant

Avant d'annoncer la leçon, regardez le cours comme un étudiant : avec un compte étudiant de test, ou en prenant le rôle d'étudiant si votre Moodle le propose. Vérifiez que la consigne est visible et que le fichier se télécharge sous son nom d'origine. Ne présentez pas la leçon comme une évaluation notée : le fichier contient les corrigés.

### 10. Indiquer aux étudiants quoi faire

Les étudiants installent VS Code et l'extension Studium, téléchargent le fichier, puis lancent
**Studium : Importer une leçon…**. La confirmation affiche le titre, l'approbation enregistrée et
l'empreinte de la leçon ; après confirmation, la leçon s'ouvre. Donnez-leur le lien vers le
[guide étudiant](../learn/student-guide.fr.md).

## PDF et documents bureautiques

Une Page ou Étiquette Moodle, les instructions d'un Devoir, un fichier texte ou un notebook Jupyter parvient à l'assistant sous forme de texte.
Un PDF ou un document bureautique est seulement téléchargé sur l'ordinateur : Studium n'a pas d'extracteur de texte. Cette étape nécessite aujourd'hui un programme supplémentaire comme `pdftotext`, utilisé par un assistant qui dispose d'un terminal,
ou vous devez exporter ou copier vous-même le texte du document et le donner à l'assistant. Si aucune de ces solutions n'est possible, commencez plutôt par une Page ou un fichier texte.

## Si quelque chose ne fonctionne pas

| Message affiché | Que faire |
|---|---|
| **« ce Moodle n'ouvre pas son service mobile »** | Envoyez le message ci-dessus à votre service informatique et demandez si le service web mobile peut être activé. |
| Dans le navigateur, Moodle affiche **Plugin inactif ou pas configuré.** (en anglais **Plugin not enabled or configured.**) au lieu du lien | Sur ce Moodle, la page ne donne le lien que juste après une connexion : c'est le réglage par défaut de Moodle. Déconnectez-vous de Moodle si une session est ouverte (menu en haut à droite, **Déconnexion** ; **Log out** en anglais), puis cliquez sur **Connexion** (**Log in**), en haut à droite, et connectez-vous. Moodle revient alors à la page, avec le lien. Studium ne demande jamais votre mot de passe : vous le tapez dans Moodle. |
| **« ce que vous avez collé n'est pas le lien de la page Moodle »** | Recommencez la connexion et copiez l'adresse du lien depuis la page ouverte lors de cette tentative. |
| **« la clé a expiré »** | Relancez **Studium : Connecter un site Moodle…**. |
| **« la leçon a changé depuis l'ouverture de la fenêtre »** | Relisez la leçon actuelle, puis relancez la commande d'approbation. |
| **« l'approbation ne correspond plus aux octets de la leçon »** | Approuvez de nouveau la leçon modifiée avant de créer son fichier. |
| Aucune fenêtre d'approbation ne s'affiche | Gardez VS Code ouvert avec l'extension Studium, puis lancez **Studium : Approuver une leçon pour mes étudiants…**. |

Pour les autres messages de connexion, consultez le [dépannage de la connexion Moodle](../teach/connect-a-moodle-site.fr.md) ; pour les messages concernant l'approbation ou le fichier, consultez [Relire et approuver](../teach/review-and-approve.fr.md).

## Pour votre assistant

Lorsqu'un enseignant demande une leçon à partir de Moodle, suivez cette séquence :

1. Avant tout appel à Moodle, précisez que le fournisseur de l'assistant reçoit les listes de cours, les résumés et le contenu sélectionné que vous lisez.
2. Appelez `moodle_status {check: true}`. Ne demandez jamais d'adresse Moodle, de mot de passe, de jeton ou de clé dans la conversation et ne lancez jamais vous-même la commande de connexion ; l'enseignant se connecte dans VS Code. Si plusieurs sites sont connectés, demandez à l'enseignant quel `site_url` utiliser parmi ceux qui sont affichés. Si l'enseignant dit que Moodle affiche « Plugin inactif ou pas configuré. » (« Plugin not enabled or configured. »), dites-lui de se déconnecter de Moodle si une session est ouverte, puis de cliquer sur **Connexion**, en haut à droite de cette page, et de se connecter : Moodle affiche alors le lien. Ne lui demandez pas son mot de passe et ne proposez aucun autre contournement.
3. Appelez `list_moodle_courses {site?}`, puis `list_moodle_course_content {site, course_id}`. Laissez l'enseignant choisir les éléments ; n'incluez pas silencieusement ceux qui sont masqués.
4. Appelez `fetch_moodle_sources {site, course_id, items: [{cmid, file?}]}`. Signalez par son titre chaque élément masqué ou ignoré. Transmettez les `sources` renvoyées à `prepare_sources` ; ne réunissez les `short_texts` que de la manière indiquée par `next_step`.
5. Pour chaque élément de `downloads`, extrayez le texte hors de Studium et transmettez `{title, text, url}`. Si vous ne le pouvez pas, demandez à l'enseignant une exportation texte ; ne transmettez jamais le chemin d'un PDF ou d'un fichier Word à `prepare_sources`.
6. Appelez `get_authoring_guide {mode: "teacher", language: "fr"}` et suivez ses indications. Appelez `create_lesson`, puis `review_lesson {course_ref}` afin de faire apparaître les problèmes sans exposer les corrigés.
7. Demandez à l'enseignant de relire la leçon dans VS Code, puis appelez `request_lesson_approval {course_id}`. N'approuvez jamais, ne choisissez jamais de nom de relecteur et ne prétendez pas que la leçon est approuvée. Si le résultat est `pending`, attendez la décision de l'enseignant et rappelez l'outil ; après `declined`, ne réessayez que si on vous le demande.
8. Lorsque le résultat est `approved`, donnez à l'enseignant son `lesson_file` et son `instruction`. Sans le plugin Moodle, n'appelez pas `publish_lesson_to_moodle` : dites à l'enseignant d'ajouter manuellement le fichier et la consigne. Ne rendez jamais quoi que ce soit visible pour les étudiants ; l'enseignant effectue les vérifications et la mise à disposition.

## Limites

- Sans le plugin Studium non publié pour Moodle, ce parcours lit Moodle mais n'y écrit jamais ; l'enseignant téléverse le fichier manuellement. Il ne renvoie ni réponses d'étudiants ni vue de la classe.
- Le parcours de lecture mobile a été essayé par un enseignant sur deux sites Moodle universitaires en novembre 2026. Un fichier créé par `pack` a été téléversé sur un Moodle universitaire et téléchargé le 28 novembre 2026. La fenêtre d'approbation a été essayée une fois à l'écran sur macOS. Ce parcours complet n'a jamais été essayé avec une classe. La page de fin de connexion, l'ajout du fichier comme ressource Fichier et sa vue par un compte étudiant ont été relevés le 3 décembre 2026 par un essai automatisé sur un Moodle 5.1.9 local, en français et en anglais ; sur ce même site remis au réglage par défaut de l'application mobile, la page a d'abord affiché « Plugin inactif ou pas configuré. », puis le lien après une connexion faite depuis cette page. Ce réglage n'a pas été essayé sur le site d'un établissement.
- Le fichier de leçon contient toute la leçon, corrigés compris. Il ne convient pas à une évaluation notée. Son enregistrement d'approbation n'est pas une signature.
- Studium ne sait pas extraire lui-même le texte d'un PDF ou d'un document bureautique ; utilisez la solution de contournement ci-dessus.
