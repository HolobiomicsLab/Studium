[English](review-and-approve.md) · Français

# Relire et approuver

Avant qu'une leçon parvienne aux étudiants, vous la lisez et enregistrez votre décision pour le
fichier exact que vous avez lu. Studium vous offre quatre vues pour relire, puis deux voies pour
approuver : la fenêtre VS Code ou la ligne de commande. L'approbation écrit `approval.json`, lié aux
octets de `lesson.json` : modifiez un seul
caractère et l'approbation ne correspond plus. C'est la règle 003 en pratique : une relecture humaine
avant toute diffusion.

Pour approuver sans terminal, allez directement à [Approuver dans VS Code, sans
terminal](#approuver-dans-vs-code-sans-terminal). Les détails de la relecture et la voie en ligne de
commande restent décrits ci-dessous.

| Vue | Commande ou lieu | Ce qu'elle vous apprend |
|---|---|---|
| Contrôle du brouillon | `experience_packet.py check` | Scènes, concepts, citations, licences, ce qu'aucune citation ne couvre |
| Relecture de la leçon | Outil MCP `review_lesson`, ou page de relecture du tableau de bord | Plan, détenteur de chaque clé de réponse, TODO, lint, état de l'approbation |
| Linter | `node tools/bundle_lint.mjs` | Erreurs et avertissements sur le fichier de leçon |
| Provenance | MySTRA dans l'[Observatoire](observatory.fr.md) | Décisions, alternatives et preuves derrière le plan |

## Lire le contrôle du brouillon

`check` (voir [rédiger une leçon](author-a-lesson.fr.md#3-contrôler-le-brouillon-et-produire-sa-provenance))
affiche le nombre de scènes par type, les concepts, les liens vers les sources, les passages cités ou
non, la licence de chaque source et la langue du plan.

| Ligne | Signification | Votre action |
|---|---|---|
| `ERROR` | Une citation n'est pas une sous-chaîne exacte de son passage, un identifiant est inconnu, ou le brouillon revendique une approbation ou des résultats | Corriger la réponse et relancer `check` (code de sortie 1) |
| `WARN` | Licence `NC`, `ND` ou inconnue ; ancienne scène `simulation` ; scène reliée à aucun concept | Décider si c'est acceptable |
| `Not verifiable by quote:` | Scènes avec des notes `TODO review` ou `evidence_override: "skip"` | Vérifier ces faits vous-même |

Une citation est marquée `en` quand elle semble anglaise dans un plan rédigé dans une autre langue :
c'est un indice de relecture peu coûteux, pas une détection de langue. `--json` produit un rapport
lisible par machine, `--quiet` seulement le chemin de sortie.

## Relire le fichier de leçon

Après `bundle` et la rédaction des champs `TODO:`, demandez à votre assistant d'appeler
`review_lesson` avec le dossier du cours (`course_ref`). Le serveur le cherche dans son dossier de
leçons (`BUNDLES_ROOT`), puis dans la bibliothèque de l'apprenant (`<STUDIUM_HOME>/library`). L'outil
renvoie le plan des scènes, la classe de clé de chaque scène (clé de l'auteur, production, référence
externe), les TODO restants, le verdict du linter (exécuté dans le serveur même), l'existence d'un
enregistrement d'approbation pour ce fichier exact (`approval.matches`) et `ready_for_approval`.
`ready_for_approval` vaut true quand le schéma est valide, qu'il ne reste aucun TODO et que le linter
ne signale aucune erreur : le fichier peut être approuvé, ce qui ne dit rien de la justesse de son
contenu. Il ne renvoie jamais les clés de réponse, les indices ni les corrections, pas même cités dans
un constat : le même serveur peut dialoguer avec un apprenant. Les clés se lisent dans le fichier lui-même. Pour vérifier le seul
schéma depuis un terminal :

```bash
apps/lesson-mcp/node_modules/.bin/tsx tools/bundle_validate.ts work/library/my-course/lesson.json
```

`review_lesson` renvoie aussi une boîte de relecture (`inbox`) : un élément par scène, d'abord les
scènes qui bloquent l'approbation, puis celles qui portent une clé de réponse (`grading`), puis le
texte seul (`wording`), puis celles qui ont une figure ou un autre fichier (`media`). Chaque élément
indique si la scène est nouvelle (`new`), modifiée (`changed`) ou inchangée (`unchanged`) depuis le
dernier reçu de relecture du dossier `reviews/` du cours, et quelles vérifications (schéma, TODO, lint)
elle passe. Une scène qui porte une clé n'a pas d'empreinte (`sha256`) dans la réponse : une empreinte
de ses clés permettrait à un apprenant d'y tester ses hypothèses. Le reçu sur disque garde toutes les
empreintes.

Chaque élément porte aussi un aperçu (`preview`), ce qu'il vous demande de juger : le titre de la scène
(`title`), son type (`kind`) et `text`, les 280 premiers caractères de ce que lit l'apprenant (la
question, la consigne ou le corps). Il est lu dans la vue de la scène qu'a l'apprenant : il ne contient
donc jamais de clé, d'indice, de rétroaction ni de corrigé. Dans `review_lesson`, l'aperçu laisse de
côté les choix d'un quiz : le texte du bon choix y est traité comme une partie de la clé, et l'ordre
de rédaction (l'apprenant reçoit un ordre mélangé) en trahirait la position. La page de relecture du
tableau de bord montre aussi les choix. L'aperçu est calculé à chaque lecture : ni le reçu ni les
empreintes ne changent.

Le tableau de bord enseignant affiche le même état pour chaque leçon, en lecture seule :

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/screenshots/teacher-review-dark.png">
  <img src="../assets/screenshots/teacher-review-light.png" alt="Page de relecture d'une leçon dans le tableau de bord enseignant : statut, types de scènes, concepts, références, provenance des clés et commande d'approbation à lancer." width="720">
</picture>

| Statut | Signification |
|---|---|
| Brouillon | Le fichier ne respecte pas son schéma ou contient encore un TODO |
| Vérifié | Schéma valide et aucun TODO ; ni lint complet ni approbation humaine |
| Approuvé | Un enregistrement `approval.json` correspond au SHA-256 du `lesson.json` actuel |

Le lancement du tableau de bord est décrit dans [suivre une classe](follow-a-class.fr.md#le-tableau-de-bord-enseignant).

La page de relecture du tableau de bord montre la même boîte de relecture. Chaque ligne déplie, à la
demande, ce que voit l'apprenant : le texte de la scène et, pour un quiz, ses choix dans l'ordre de
rédaction, sans dire lequel est juste. Une ligne « note » rappelle toujours que la clé n'est pas sur la
page : ouvrez `lesson.json` pour la vérifier. La page lance le même linter que `review_lesson` : une
scène qui a une erreur de lint passe en tête, comme bloquante, avec une vérification Lint en échec.
Quand le linter ne peut pas tourner, la page le dit en une ligne et la vérification Lint disparaît de
chaque ligne au lieu d'apparaître réussie.

Correct et À corriger sont les jugements de l'enseignant sur chaque élément. Le tableau de bord les
porte dans la commande sous la forme `--verdict ID=ok|to_fix`, puis la CLI les écrit dans le reçu de
relecture ; lors de la relecture suivante, un élément inchangé montre son avis précédent. Un avis
atteste ce jugement, pas la lecture de la clé : seul `--opened` atteste une lecture, et le tableau de
bord ne marque jamais ouverte une scène « note », puisqu'il n'en montre pas la clé.

Le panneau d'approbation a un champ pour votre nom. Les deux commandes le reprennent, et le panneau
montre ce que les apprenants liront sur chaque écran de la leçon, « Leçon validée par <nom> » ou
"validated by <nom>" selon la langue de la leçon. Si le nom est une adresse électronique, le panneau
signale : « Cette adresse sera montrée aux étudiants comme nom de validation. » Rien n'est refusé : la
commande écrit le nom saisi.

Au-delà des contrôles, regardez : si chaque lien entre source et scène dit bien ce que dit la source,
les prérequis proposés, la charge cognitive, les critères d'évaluation et les représentations. Essayez
un étudiant hésitant, une réponse en partie juste, un outil indisponible et un résultat nul.

## Approuver dans VS Code, sans terminal

Quand votre assistant a rédigé une leçon dans votre bibliothèque, demandez-lui de solliciter votre
approbation. Il appelle `request_lesson_approval`, qui dépose une demande et n'approuve rien. La
fenêtre VS Code vous présente le titre, le nombre d'étapes et de questions à clé, ainsi que les
avertissements du linter, lus dans la leçon elle-même.

1. Choisissez d'abord **Relire la leçon**. C'est le premier bouton. Il ouvre la leçon et laisse la
   demande en attente. Cette relecture est fortement recommandée, mais elle n'est pas imposée.
2. Revenez par la demande ou lancez **Studium : Approuver une leçon pour mes étudiants…** depuis la
   palette de commandes ou par un clic droit sur la leçon, puis choisissez **Approuver…**.
3. Saisissez le nom que les étudiants liront. Une adresse électronique est acceptée ; la fenêtre
   indique : « Cette adresse sera montrée aux étudiants comme nom de validation. » Confirmer ce champ
   est votre accord ; ni l'assistant ni son réglage d'approbation automatique ne peuvent le donner.

Studium relit alors les octets de `lesson.json`. S'ils ont changé depuis l'ouverture de la fenêtre,
ou si le schéma, les champs à compléter ou le lint bloquent l'approbation, rien n'est écrit. Sinon,
il transforme la leçon d'auto-apprentissage rédigée par l'assistant en leçon enseignant, conserve sa
provenance de rédaction par l'assistant, écrit `approval.json`, puis crée
`<STUDIUM_HOME>/outbox/<nom>.studium.zip` (l'identifiant de la leçon, `self-study-<nom>`, sans
`self-study-`). Le message final propose **Montrer le fichier** et
**Copier la consigne**. Pour recréer plus tard le fichier d'une leçon déjà approuvée, lancez
**Studium : Créer le fichier de leçon…**.

Sans VS Code ouvert avec l'extension Studium, la demande de l'assistant ne fait rien. Cette voie
n'écrit rien dans le dossier de la leçon si vous annulez. Elle
n'écrit pas de reçu dans `reviews/` : à la prochaine modification, `review_lesson` présentera donc
toutes les étapes comme nouvelles. L'approbation reste un enregistrement local, pas une signature.

Si la fenêtre refuse l'approbation ou la création du fichier de leçon, utilisez ce guide court. Il
regroupe les messages stables selon la réponse qu'ils demandent :

| Quand le message indique | Ce que vous faites |
|---|---|
| `lesson.json` ne peut pas être lu, n'est pas valide, contient encore des champs à compléter ou des erreurs de lint ; l'identifiant est inutilisable ; le nom du relecteur est vide ; la leçon a changé ; ou il s'agit d'une leçon d'auto-apprentissage rédigée par l'apprenant | Corrigez ou complétez la leçon, ou saisissez le nom du relecteur. Si la leçon a changé depuis l'ouverture de la fenêtre, relisez-la puis recommencez. Une leçon d'auto-apprentissage rédigée par l'apprenant ne peut pas être approuvée pour des étudiants. |
| L'approbation est absente, trop volumineuse, périmée ou incomplète | Approuvez la leçon avant de créer son fichier ; approuvez-la de nouveau quand le message le demande. Si `approval.json` est trop volumineux, aucun fichier n'a été écrit. |
| `lesson.json`, une ressource ou la leçon entière dépasse la taille permise ; il y a trop de fichiers ; une ressource est un lien symbolique, illisible, porte un nom non portable ou entre en conflit avec un autre nom ; ou l'identifiant ne peut pas nommer le fichier | Corrigez le fichier, la ressource, le nom, le nombre ou la taille indiqué par le message, puis créez de nouveau le fichier de leçon. |
| L'écriture de l'approbation échoue, `lesson.json` ne peut pas être remis automatiquement, ou l'écriture du fichier de leçon échoue | La leçon ou le fichier précédent a été gardé. Si `lesson.json` n'a pas pu être remis automatiquement, ne réessayez pas avant d'avoir vérifié le dossier de la leçon. |

## Approuver le fichier exact

```bash
.venv/bin/python tools/experience_packet.py approve \
  --bundle work/library/my-course/lesson.json --validated-by "Votre Nom" \
  --checklist sources=lues cles=verifiees
```

`approve` refuse une leçon qui contient encore un champ à compléter, une leçon avec des erreurs de
lint et toute leçon d'auto-apprentissage. Elle renseigne ensuite `validated_by` et `validated_at` dans
`lesson.json`, réécrit le fichier sous une forme normalisée (clés triées, indentation standard, si bien
que son SHA-256 change une fois) et écrit `approval.json` à côté. Elle affiche qui a approuvé et quand,
ce que les apprenants liront sur chaque écran comme voix de la leçon (`learners read on every screen:
« Leçon validée par <NAME> » / "validated by <NAME>"`, avec le nom tel que donné), le SHA-256, le
nombre d'erreurs et d'avertissements du lint et un rappel : toute modification rend l'approbation
périmée ; puis, en dernière ligne, le chemin d'`approval.json`. Si le nom contient `@`, une seconde
ligne signale une adresse électronique que les apprenants verront et propose `--validated-by "Prénom
Nom"` ; l'approbation se fait quand même. Ajoutez `--lang fr` (ou réglez
`STUDIUM_LANG=fr`) pour lire ce résumé, et tout refus, en français ; les fichiers enregistrés
sont les mêmes, et la page française du tableau de bord ajoute `--lang fr` pour vous.
Une leçon d'abord rédigée en auto-apprentissage puis approuvée dans VS Code est désormais une leçon
enseignant : `experience_packet.py pack` peut l'empaqueter sans l'approuver de nouveau.
L'enregistrement contient :

| Champ | Contenu |
|---|---|
| `schema` | `studium-approval/1` |
| `bundle_sha256` | SHA-256 des octets du `lesson.json` approuvé |
| `reviewer`, `reviewed_at` | Le nom indiqué et l'heure UTC |
| `checklist` | Vos entrées facultatives `clé=valeur` |
| `lint` | Nombre d'erreurs et d'avertissements au moment de l'approbation |
| `tool` | L'outil et sa version |

Les lecteurs (serveur MCP, tableau de bord, page de la carte des notions) traitent un enregistrement
absent, mal formé ou étranger (autre schéma, pas de nom de relecteur) comme une absence
d'approbation, et un enregistrement dont l'empreinte ne correspond pas comme périmé (`review_lesson`
indique alors `approval.matches: false`). Les apprenants lisent les trois états : « Leçon validée par
<relecteur> » avec le nom pris dans l'enregistrement, un avis indiquant que la leçon a été modifiée
depuis son approbation, ou « Aucune approbation enregistrée pour cette leçon. »
Toute modification après approbation, même d'un espace, demande une nouvelle relecture et une nouvelle
approbation. Le texte libre de `validated_by` n'accorde jamais le statut Approuvé, et l'approbation
n'envoie la leçon à personne : la diffusion est une étape distincte
([guide enseignant](teacher-guide.fr.md#diffuser-une-leçon)). Pour mettre une leçon approuvée dans une page
de cours, voir [Partager une leçon par votre plateforme de cours](share-through-your-course-platform.fr.md).

`approve` écrit aussi un reçu de relecture, `reviews/<date>-<12 premiers caractères du SHA-256>.json`
à côté de `lesson.json` : un élément par scène avec son empreinte, sa conséquence (`grading`,
`media`, `wording`), le fait que vous l'avez ouverte ou non et tout jugement donné par
`--verdict ID=ok|to_fix`. Nommez les scènes lues avec
`--opened ID[,ID...]` (un identifiant qui n'est pas une scène est refusé avant toute écriture) et
ajoutez au besoin `--note TEXTE` ; le résumé indique `opened N of M items` et signale chaque scène
`grading` que vous n'avez pas ouverte. L'approbation reste possible sauf si un élément est `to_fix`
(utilisez alors un reçu « renvoyée ») ; le reçu garde le fait.
`review_lesson` compare la version suivante à ce reçu pour marquer les scènes nouvelles, modifiées ou
inchangées. Pour renvoyer plutôt la leçon à son auteur, `receipt --decision returned --reviewer NOM`
écrit le reçu seul, sans `approval.json`.

Chaque décision écrit aussi un événement de télémétrie dans `reviews/telemetry.jsonl`, dans le même
dossier que les reçus. Il porte la décision, le nombre d'éléments et combien vous en avez ouverts,
et l'heure du reçu ; il ne porte jamais votre nom : `learner_pseudonym` est l'étiquette de rôle fixe
`reviewer`, si bien que le rapport d'usage compte les relectures sans nommer qui a relu. Il n'entre
jamais dans le flux de télémétrie d'un apprenant.

## Facultatif, approuver un plan avant synthèse

Si vous faites générer les scènes par un orchestrateur de synthèse configuré au lieu de compléter le
squelette, [`tools/experience_approval.py`](../../tools/experience_approval.py) fige le plan relu
jusqu'à la synthèse :

```bash
.venv/bin/python tools/experience_approval.py import work/courses/my-course work/review
.venv/bin/python tools/experience_approval.py approve work/review --teacher "teacher-local:nom"
.venv/bin/python tools/experience_approval.py verify work/review
.venv/bin/python tools/experience_approval.py synthesize work/review --orchestrator mon_module:orchestrator
```

`approve` écrit `plan-approval.json` avec les empreintes du plan et de ses fichiers d'appui ; toute
modification sémantique le rend périmé. `synthesize` refuse un reçu absent ou périmé, transmet le plan
approuvé sans rappeler le planner et consigne le résultat dans `synthesis.json` (les échecs vont dans
`synthesis-attempts.jsonl`) ; une nouvelle approbation archive le `synthesis.json` précédent dans
`synthesis-history/`. `attach-exploration ESPACE RECU` ajoute le résumé d'un
[reçu d'exploration](literature-and-evidence.fr.md#conserver-les-preuves-dans-un-reçu-portable) scellé.
La leçon générée demande toujours votre relecture et `experience_packet.py approve`.

## Limites

- Le nom du relecteur est déclaré, pas authentifié ; le dossier local fait autorité et l'empreinte
  détecte les modifications.
- La fenêtre d'approbation VS Code est couverte par des pilotes sans interface, et une personne l'a essayée une fois à l'écran, sur macOS. Cette voie n'a pas encore été essayée avec une classe réelle.
- MySTRA présente la provenance ; il n'exécute aucun des codes qu'il décrit et n'approuve rien.
- Un verdict de modèle ou une validation ASTRA ne vaut pas relecture pédagogique.
