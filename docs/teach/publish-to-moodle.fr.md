[English](publish-to-moodle.md) · Français

# Publier une leçon et son test dans votre cours Moodle

Quand votre site Moodle a le plugin Studium, votre assistant peut déposer dans l'un de vos cours une leçon que vous avez approuvée, sous forme de fichier masqué, et transformer ses questions de test en test Moodle masqué. Vous le demandez dans la conversation, vous voyez d'abord ce qui sera publié, et afficher l'élément aux étudiants reste votre propre geste dans Moodle.

C'est facultatif. Sans le plugin, remettez vous-même le fichier de la leçon : voir [Partager une leçon par votre plateforme de cours](share-through-your-course-platform.fr.md).

## Avant de commencer

- **Le plugin Studium sur le site.** C'est un plugin Moodle, « le plugin Studium pour Moodle (local_studium) », installé par les administrateurs du site. Il n'est publié nulle part pour l'instant : aucun site ne l'a, sauf si ses administrateurs l'ont installé eux-mêmes. Ce qu'il fait est décrit dans [Le plugin Studium pour Moodle : une page pour le service informatique](../start/moodle-plugin-for-it.fr.md) ; envoyez-leur cette page.
- **Un rôle qui modifie le cours.** Vous devez être enseignant avec droits d'édition du cours (ou gestionnaire). Un étudiant et un enseignant sans droits d'édition sont refusés.
- **Studium connecté par le plugin.** Connectez le site comme le décrit [Connecter Studium à votre site Moodle](connect-a-moodle-site.fr.md#avec-le-plugin-studium). Une connexion faite avant l'installation du plugin, ou avec `--mobile`, ne publie pas : reconnectez-vous.
- **Une leçon approuvée et empaquetée.** L'assistant prend le fichier `.studium.zip` créé par VS Code ou par `pack` : voir [Partager une leçon par votre plateforme de cours](share-through-your-course-platform.fr.md#1-empaqueter-la-leçon). Il vérifie lui-même le fichier : l'approbation doit être enregistrée, complète et correspondre à la leçon exacte du fichier. Un dossier, un `lesson.json`, une leçon non approuvée ou modifiée et une leçon encore en auto-apprentissage (mode de création `self_study`, c'est ainsi que Studium marque une leçon construite pour un apprenant et un brouillon de l'assistant qu'aucun enseignant n'a encore approuvé) sont refusés. Le contrôle lit cette marque dans la leçon, pas son nom ni son identifiant : une leçon en mode enseignant et approuvée passe, même si son identifiant commence par `self-study-`, comme une leçon approuvée dans VS Code et la leçon Discover Studium livrée avec Studium.

Si votre assistant vient de rédiger la leçon, demandez-lui d'abord de solliciter votre approbation.
Son appel à `request_lesson_approval` n'approuve rien : vous relisez et confirmez dans VS Code, qui
crée le fichier dans la boîte de sortie. L'assistant peut ensuite publier ce chemin. Sans VS Code
ouvert avec l'extension Studium, la demande n'a aucun effet.

## Publier une leçon

Demandez avec vos mots, par exemple :

- « Publie ma leçon approuvée `thermodynamique.studium.zip` dans mon cours de thermodynamique, section 2. »
- « Quelles sections a mon cours ? » (l'assistant les lit d'abord, pour trouver le numéro de section)

L'assistant procède en deux temps :

1. **Aperçu.** Il vérifie le fichier de leçon et vos droits, et n'écrit rien, puis vous dit le titre de la leçon, qui l'a approuvée, la date de relecture, les 12 premiers caractères de son empreinte, le cours et la section. Si la leçon est déjà dans le cours, il le dit. L'aperçu ne vérifie pas que la section existe : l'appel réel le fait, avant de téléverser quoi que ce soit, et refuse avec `section_not_found` si elle n'existe pas.
2. **Publication, quand vous êtes d'accord.** Il dépose exactement le fichier qu'il a vérifié, comme ressource **Fichier** de la section, avec la consigne d'import pour les étudiants (le texte qu'imprime `pack`) en description, et vous donne le lien.

L'élément est **toujours créé masqué**. Il n'existe aucun moyen de le demander visible. Les étudiants ne voient rien tant que vous ne l'affichez pas dans Moodle, depuis le menu de l'élément. Regardez-le d'abord : ouvrez le lien, vérifiez le fichier et la consigne.

Une approbation est un enregistrement, pas une signature : ce qui dit aux étudiants d'où vient le fichier, c'est votre cours. Le fichier contient toute la leçon, clés de réponse comprises ; cette voie ne convient donc pas à un test noté (voir [Ce que contient le fichier](share-through-your-course-platform.fr.md#ce-que-contient-le-fichier)).

## Remplacer une version

Après avoir approuvé et empaqueté une leçon modifiée, demandez à l'assistant de remplacer le fichier publié. Il remplace le fichier de l'élément que Studium a créé pour cette leçon dans ce cours, et **masque de nouveau l'élément**, même si vous l'aviez affiché : affichez-le de nouveau quand vous l'avez regardé. Si vous demandez de publier encore la leçon sans la remplacer, l'outil refuse et nomme l'élément à remplacer. Il ne remplace jamais un élément que Studium n'a pas publié, ni celui d'une autre leçon.

## Publier le test

Demandez le test du même fichier de leçon : « Publie le test de cette leçon dans la section 2. » L'assistant montre d'abord un aperçu, puis publie quand vous êtes d'accord. Comme pour le fichier de leçon, l'aperçu ne vérifie pas la section ; l'appel réel le fait, avant de créer quoi que ce soit.

- **Ce qui part.** Chaque étape de test qui a exactement un choix correct devient une question à choix unique : son titre, sa question, ses choix (texte et lequel est correct) et son retour pour une bonne et une mauvaise réponse, tels que la leçon les a écrits : Studium n'ajoute aucun texte à une question et n'en retire aucun. Une question qui parle du lecteur propre à Studium (la première question de la leçon Discover Studium, par exemple, explique la rangée de chiffres de confiance sous les choix) se lit pareil dans Moodle, où cette rangée n'existe pas : lisez les textes dans l'aperçu. Les questions vont dans la banque de questions propre au test. Sauf si vous donnez un nom, le test s'appelle « &lt;titre de la leçon&gt; — test » pour une leçon en français et « &lt;titre de la leçon&gt; — quiz » pour une leçon en anglais. Il est masqué.
- **Ce qui ne part pas.** Les indices restent dans Studium. Tout autre type d'étape est laissé de côté, de même qu'une étape de test sans choix correct unique ou dont un texte dépasse ce que le plugin accepte, et toute question au-delà de 100. L'aperçu liste ce qui est envoyé et ce qui est laissé, chacun avec sa raison. Une leçon sans étape de test utilisable est refusée.
- **Moodle note, Studium ne reçoit rien.** Les réponses et les notes restent dans Moodle, sous ses propres règles ; rien ne revient à Studium, et les vues de classe de Studium ne les voient pas.
- **Un test de la même leçon déjà là.** L'aperçu et la réponse le disent et le nomment. Un second test est permis, donc l'appel en ajoute quand même un : ne publiez que si vous en voulez deux.
- **Un avertissement sur les clés.** Le fichier de la leçon contient les réponses. Quand le fichier de la même leçon est dans le même cours, l'assistant vous prévient au lieu de refuser : les étudiants qui le téléchargent peuvent lire les réponses du test. Prévenez vos étudiants, ou retirez le fichier de ce cours, avant d'afficher le test.

## Quand il refuse

| Ce que dit l'assistant | Sens et que faire |
|---|---|
| `plugin_missing` | Le site n'a pas le plugin Studium, ou il a été installé après votre connexion : reconnectez-vous, ou partagez le fichier à la main |
| `not_a_lesson_file`, `no_approval`, `stale_approval`, `incomplete_approval`, `self_study`, `too_large` | Le fichier n'est pas une leçon approuvée et empaquetée : pour une leçon rédigée par l'assistant, approuvez-la dans VS Code ; sinon, approuvez de nouveau, puis recréez le fichier |
| `not_a_pack_file` | Le fichier contient autre chose que ce que `pack` écrit, il peut donc porter d'autres données : empaquetez de nouveau la leçon et déposez ce fichier-là |
| `writes_disabled` | Les administrateurs du site ont désactivé « Autoriser Studium à ajouter des ressources » |
| `permission_denied` | Vous n'êtes pas enseignant avec droits d'édition de ce cours ; le message nomme ce qui vous manque |
| `not_accessible` | Le site n'a donné aucune information sur ce cours pour votre compte |
| `section_not_found` | Cette section n'existe pas dans le cours. Studium le vérifie avant de téléverser quoi que ce soit |
| `already_published` | Cette leçon est déjà dans le cours : demandez de remplacer l'élément que la réponse nomme |
| `not_studium_item` | L'élément à remplacer n'est pas cette leçon telle que Studium l'a publiée dans ce cours |
| `no_quiz_scenes` | La leçon n'a aucune étape de test que Moodle puisse prendre |
| `invalid_question` | Le plugin a refusé une question ; rien n'a été créé |

Quand un refus tombe, rien n'a été créé dans le cours.

## Ce que Moodle voit et garde

Chaque appel est un appel du service web de Moodle pour votre compte, journalisé par le site. Le plugin ajoute l'élément au cours comme vous le feriez, donc Moodle enregistre la création du module de cours. Le détail est dans [la page pour le service informatique](../start/moodle-plugin-for-it.fr.md#ce-que-moodle-journalise).

## Limites

- Le plugin n'est publié nulle part pour l'instant et s'installe à la main.
- Des copies antérieures ont été essayées sur des sites Moodle 5.3.1 et 5.0.12 locaux avec des comptes inventés. La prochaine version du plugin, pas encore soumise, a été installée depuis son ZIP par l'interface d'administration sur des Moodle locaux 5.1.9 (PostgreSQL) et 5.3.1 (MariaDB), avec le débogage développeur activé, et ses tests ont tourné sur Moodle 5.1 à 5.3 avec PostgreSQL et MariaDB ; Moodle 5.0 ne fait plus partie des versions qu'elle prend en charge. **Jamais sur le site d'un établissement** : demandez d'abord au service informatique de l'établissement.
- Une personne a essayé une fois la fenêtre d'approbation VS Code à l'écran, sur macOS ; cette voie
  n'a pas encore été essayée avec une classe réelle.
- Il écrit un fichier et un test, rien d'autre : ni note, ni réglage, ni donnée d'étudiant. Il ne lit et n'écrit que ce que vos propres droits Moodle permettent.
- Le fournisseur de votre assistant reçoit tout ce que l'assistant lit, comme pour toute source : voir [Confidentialité et limites](../concepts/privacy-and-limits.fr.md).
