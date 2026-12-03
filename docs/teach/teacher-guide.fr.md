[English](teacher-guide.md) · Français

# Guide enseignant

Studium vous aide à transformer des sources de confiance en une leçon que vos étudiants peuvent
suivre, chaque item noté étant rattaché à un passage vérifiable. C'est vous qui décidez de ce qui
est enseigné, de ce que les sources permettent d'affirmer et du moment où une leçon parvient aux
étudiants. Une leçon qui passe tous les contrôles techniques reste un brouillon tant que vous ne
l'avez pas approuvée : cette décision humaine avant toute diffusion est la règle 003 du projet.

Si vous enseignez sur Moodle, commencez par [Essayer Studium sur un de vos cours Moodle](../tutorials/your-moodle-course.fr.md).
Le tutoriel vous accompagne du choix des ressources du cours au partage de la leçon, sans terminal
ni plugin Moodle.

## Le parcours en un coup d'œil

| Étape | Ce que vous faites | Résultat | Page |
|---|---|---|---|
| Préparer | Choisir une question, un public et les sources autorisées | Un plan de pilote | [ci-dessous](#préparer-lactivité) |
| Connecter Moodle (facultatif) | Connecter votre site dans VS Code pour lire les ressources du cours que vous choisissez | Des sources pour votre leçon | [Tutoriel Moodle](../tutorials/your-moodle-course.fr.md) |
| Rédiger | Demander à votre assistant de rédiger la leçon à partir de vos sources | Un brouillon vérifié que vous pouvez essayer | [Rédiger une leçon](author-a-lesson.fr.md) |
| Relire | Lire le plan, les citations et les corrigés, puis vérifier d'où ils viennent | Vos corrections | [Relire et approuver](review-and-approve.fr.md) |
| Approuver | Enregistrer votre décision dans VS Code | Un fichier de leçon à partager | [Approuver dans VS Code](review-and-approve.fr.md#approuver-dans-vs-code-sans-terminal) |
| Diffuser | Donner aux étudiants le fichier de leçon à importer | La leçon dans leur bibliothèque | [ci-dessous](#diffuser-une-leçon) |
| Suivre une classe | Lire des agrégats de classe, jamais un étudiant isolé | Un rapport de classe | [Suivre une classe](follow-a-class.fr.md) |
| Modérer | Relire ce que les apprenants proposent d'ajouter | Des items communautaires | [Contributions des apprenants](learner-contributions.fr.md) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/screenshots/teacher-library-dark.png">
  <img src="../assets/screenshots/teacher-library-light.png" width="720" alt="La bibliothèque du tableau de bord enseignant : le nombre de cours, de leçons vérifiées et approuvées, puis chaque leçon avec sa langue, son auteur, ses nombres de scènes et de notions, sa durée, des badges pour ses classes de clé, un statut Vérifié et un bouton Relire.">
</picture>

<em>La bibliothèque du tableau de bord enseignant : chaque leçon, qui détient ses clés de correction et son statut de relecture.</em>

## Avant de commencer

1. Suivez [Démarrer sans terminal](../start/easy-start.fr.md) pour installer l'extension Studium
   dans VS Code. Dans la palette de commandes, lancez **Studium : Relier un assistant…** pour
   configurer un assistant compatible comme Codex ou Claude Code. Copilot dans VS Code se connecte
   par l'extension. Vous utilisez l'assistant et le compte dont vous disposez déjà.
2. Pour voir la leçon du point de vue d'un étudiant, essayez la démonstration **Découvrir Studium**
   ou suivez [Une première séance](../tutorials/first-lesson.fr.md) avec une leçon dont vous disposez déjà.

Demandez à votre assistant de préparer son brouillon pour vos étudiants. L'assistant peut demander
l'approbation. Vous relisez la leçon dans VS Code et saisissez votre nom pour l'approuver. Vous
pouvez aussi ouvrir vous-même la fenêtre par **Studium : Approuver une leçon pour mes étudiants…**,
depuis la palette de commandes ou le menu contextuel d'une leçon. Voir
[Approuver dans VS Code](review-and-approve.fr.md#approuver-dans-vs-code-sans-terminal) pour le
fonctionnement de l'outil `request_lesson_approval` de votre assistant.

## Préparer l'activité

Si vos ressources sont sur Moodle, connectez le site avant de demander à votre assistant de
rédiger la leçon. Le [guide de connexion à Moodle](connect-a-moodle-site.fr.md) explique comment
laisser votre assistant lire les documents du cours que vous choisissez. Sur un site sans plugin
Studium, la connexion est en lecture seule.

Partez d'une question qui demande plus qu'un résultat calculé, par exemple « Une similarité
spectrale élevée suffit-elle à identifier une molécule ? ». Puis distinguez :

- le concept à comprendre et la tâche à réaliser ;
- l'observation attendue et la limite à discuter ;
- un cas nouveau pour vérifier le transfert.

Fixez le pilote : public, prérequis, durée, question de jugement, ce que les étudiants peuvent
explorer, les matériaux autorisés et le mode de restitution. Une consigne de cadrage pour votre
assistant peut ressembler à ceci :

> Prépare un brouillon Studium pour [public], en [durée], sur [question]. Utilise seulement les
> passages et matériaux du dossier. Sépare résultats de l'article, hypothèses et données
> synthétiques. Demande une prédiction avant toute exécution, une comparaison et une question de
> transfert. Signale les preuves manquantes. Ne marque rien comme approuvé et n'invente aucun
> résultat de capsule.

Les [cas d'usage](../tutorials/use-cases.fr.md) donnent des exemples complets (annotation spectrale,
diagnostic d'une analyse, robustesse, photographies en archéologie). Des activités interactives
prêtes à adapter se trouvent dans [modèles d'activités](activity-templates.fr.md) ; figures,
équations et médias dans [médias et supports visuels](media-and-visual-support.fr.md).

### Rédiger à partir d'un dossier de preuves

Après avoir essayé une première leçon, vous pouvez utiliser le dossier de preuves en ligne de
commande. Suivez les étapes d'[installation depuis un clone](../start/installation.fr.md),
puis essayez l'exemple fourni dans [De la littérature à un brouillon relisible](../tutorials/literature-to-course.fr.md)
avant d'utiliser vos propres ressources. Votre assistant peut suivre les instructions
`studium-teacher` décrites dans [Skills](../start/skills.fr.md). Le
[guide de connexion des assistants](../start/harnesses.fr.md) présente les autres applications qui
se connectent par MCP, le protocole par lequel Studium met ses outils à disposition des assistants.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/teacher-journey-dark.svg">
  <img src="../assets/diagrams/teacher-journey-light.svg" alt="Parcours enseignant en sept étapes : sources, dossier de preuves, brouillon sourcé, contrôle et lint, revue MySTRA, approbation humaine, classe ; en dessous, la boucle des contributions des apprenants : soumission, relecture au tableau de bord, décision, bundle communautaire.">
</picture>

L'approbation en ligne de commande écrit aussi un reçu des items que vous avez ouverts et de votre
verdict sur chaque item évalué. Ce reçu existe uniquement dans le parcours en ligne de commande.
Pour renvoyer une leçon sans l'approuver, enregistrez un reçu de retour. Voir
[Approuver le fichier exact](review-and-approve.fr.md#approuver-le-fichier-exact).

## Diffuser une leçon

Une leçon est un dossier : `lesson.json`, ses `assets/` et, une fois approuvée, `approval.json`.
Gardez les trois ensemble et à la même révision. Une leçon livrée en `.zip` porte l'enregistrement
dans son membre `approval.json` (les scripts de construction des démos l'ajoutent quand il correspond
à `lesson.json`) ; sans lui, la leçon se lit « Aucune approbation enregistrée pour cette leçon. »
Les étudiants placent le dossier dans leur
bibliothèque Studium (par défaut `~/.studium/library/<course_id>/`, ou le dossier que désigne
`BUNDLES_ROOT`) et l'ouvrent depuis leur assistant ou depuis VS Code (voir [VS Code](../start/vscode.fr.md)).
Au démarrage de la leçon, la session indique si un enregistrement d'approbation correspond au
fichier exact.

Pour une classe :

- commencez par quelques étudiants et vérifiez la séance sur leurs machines (accès au bundle,
  affichage, langue, comportement si le modèle ou le réseau est indisponible, export) ;
- donnez des consignes écrites et une solution de repli si le compte de l'assistant ou Internet fait
  défaut ;
- le paquet VS Code simplifie l'installation du panneau de leçon, mais ne diffuse rien à votre place ;
  l'approbation demande toujours votre confirmation et votre nom dans la fenêtre.

Pour donner la leçon aux étudiants depuis la page de votre cours, dans Moodle ou toute plateforme qui
porte un fichier et un texte, empaquetez-la en un seul fichier `.studium.zip` que les étudiants importent
dans VS Code. Voir [Partager une leçon par votre plateforme de cours](share-through-your-course-platform.fr.md).
Si le site a le plugin Studium, facultatif, votre assistant peut aussi déposer dans votre cours la
leçon approuvée et son test, sous forme d'éléments masqués. Voir
[Publier une leçon et son test dans votre cours Moodle](publish-to-moodle.fr.md).

## Organiser une séance d'expérimentation

Quand une leçon laisse les étudiants explorer avec leur assistant, fixez un périmètre concret :
données, commandes, dépendances, accès web, contrôles interactifs et durée. Réafficher les matériaux
approuvés peut rester dans l'activité ; une affirmation, un exercice ou une scène générés au-delà de
ce périmètre sont des brouillons à relire avant usage. Studium ne fait pas encore respecter cette
frontière à votre place.

Demandez aux étudiants leur prédiction, les différences observées, une limite et un test de
transfert. Une sortie de l'agent ne prouve pas que l'étudiant a compris. Le
[tutoriel d'expérience agentique](../tutorials/agentic-experiment.fr.md) déroule une séance complète,
et [littérature et preuves](literature-and-evidence.fr.md) présente le reçu d'exploration portable.

## Ce que les étudiants peuvent vous transmettre

Un étudiant peut choisir d'exporter un [rapport d'apprenant](../learn/learner-report.fr.md) de ses
actions enregistrées, et tient un [journal d'expérience](../learn/experiment-journal.fr.md) privé.
Discutez avec lui de ce qui sera partagé et de la façon dont vous le lirez : une trace incomplète ne
mesure pas l'autonomie. Le rapport par défaut exclut les textes personnels et ne donne accès ni au
journal complet ni à l'historique de l'assistant. Voir [confidentialité et limites](../concepts/privacy-and-limits.fr.md).

Le [rapport d'interaction](follow-a-class.fr.md#comment-linterface-a-été-utilisée) montre comment une
classe consentante a utilisé l'interface. Pour superposer ses chiffres aux notions de la leçon, utilisez
`tools/concept_map_report.py` et le [point de vue enseignant de la carte des notions](../learn/concept-map.fr.md#le-point-de-vue-enseignant-et-les-chiffres-de-la-classe).

## Limites

- Les contrôles techniques (schéma, citations exactes, lint) ne remplacent pas une relecture
  pédagogique ; une citation exacte peut encore être mal interprétée.
- L'enregistrement d'approbation porte le nom que vous saisissez ; Studium ne l'authentifie pas.
- La fenêtre d'approbation VS Code est couverte par des pilotes automatisés, et une personne l'a essayée une fois à l'écran, sur macOS ; cette voie n'a pas encore été essayée avec une classe réelle.
- Le tableau de bord, l'Observatoire et les services d'analyse sont des outils locaux sans
  connexion ; ne les exposez pas sur Internet.
