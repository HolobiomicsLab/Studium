[English](cli.md) · Français

# Outils en ligne de commande

Ces commandes préparent, vérifient et approuvent des leçons, produisent un rapport de classe et
lancent les suites de tests Python, sans assistant ni éditeur. Lancez-les depuis la racine du dépôt,
après l'[installation](../start/installation.fr.md) (`pnpm install` et un `.venv` avec
`requirements.txt`).

| Commande | Rôle |
|---|---|
| [`experience_packet.py`](#experience_packetpy) | Des sources aux passages, au paquet, au brouillon vérifié, au squelette de leçon et à l'approbation enseignante. |
| [`bundle_lint.mjs`](#bundle_lintmjs) | Relecture pédagogique d'un ou plusieurs `lesson.json`. |
| [`bundle_validate.ts`](#bundle_validatets) | Validation de fichiers `lesson.json` par le schéma. |
| [`class_report.py`](#class_reportpy) | Rapport de classe agrégé à partir de la télémétrie consentie. |
| [`interaction_report.py`](#interaction_reportpy) | Rapport d'usage agrégé de l'interface à deux voies à partir de la télémétrie consentie. |
| [`pytest_all.py`](#pytest_allpy) | Toutes les suites de tests Python, un processus chacune. |
| [`studium-mcp import`](#studium-mcp-import) | Mettre un fichier de leçon venu d'une page de cours dans votre bibliothèque, sans VS Code. |
| [`studium-mcp moodle`](#studium-mcp-moodle) | Connecter Studium à votre propre compte Moodle pour que votre assistant puisse lire vos cours et, avec le plugin Studium sur le site, publier une leçon. |

## experience_packet.py

[tools/experience_packet.py](../../tools/experience_packet.py) transforme des références choisies
par un apprenant ou un enseignant en leçon, hors ligne et sans modèle. L'ordre habituel est
`passages`, `prepare`, `check`, `bundle`, puis `approve` pour une leçon d'enseignant.

```bash
.venv/bin/python tools/experience_packet.py passages --text notes.txt --title "Chapitre 1" --out work/passages.json
.venv/bin/python tools/experience_packet.py prepare --passages work/passages.json --title "Chapitre 1" --out work/packet
# un auteur (personne ou assistant) écrit work/author-response.json à partir du paquet
.venv/bin/python tools/experience_packet.py check --packet work/packet --response work/author-response.json --out work/courses/chapitre-1
.venv/bin/python tools/experience_packet.py bundle --course work/courses/chapitre-1 --out work/bundles/chapitre-1/lesson.json
.venv/bin/python tools/experience_packet.py approve --bundle work/bundles/chapitre-1/lesson.json --validated-by "A. Enseignante"
```

| Sous-commande | Obligatoire | Options |
|---|---|---|
| `passages` | une option parmi `--url URL`, `--html FILE`, `--pdf FILE`, `--text FILE` ; `--out FILE` ; `--title T` | `--license ID` (par défaut `unknown`, signalé en WARN par `check`), `--min-chars N` (200 par défaut), `--max-chars N` (1200 par défaut), `--force` |
| `prepare` | `--passages`, `--out`, `--title` | `--target`, `--capsule`, `--task-id`, `--self-study` (automatique pour des passages issus de `passages`) |
| `check` | `--packet`, `--response`, `--out` | `--force` ; `--quiet` (n'affiche que le chemin de sortie) ou `--json` (un rapport lisible par machine) |
| `bundle` | `--course`, `--out` | `--validated-by`, `--force`, `--no-default-rules`, `--self-study`, `--note TEXT` (exige `--self-study`) |
| `approve` | `--bundle LESSON_JSON`, `--validated-by NAME` | `--checklist KEY=VALUE ...`, `--verdict ID=ok\|to_fix[,ID=...]` (répétable), `--opened ID[,ID...]` (répétable), `--note TEXT`, `--lang {en,fr}` |
| `receipt` | `--bundle LESSON_JSON`, `--reviewer NAME`, `--decision returned` | `--verdict ID=ok\|to_fix[,ID=...]` (répétable), `--opened ID[,ID...]` (répétable), `--note TEXT`, `--lang {en,fr}` |
| `pack` | `--bundle LESSON_JSON` | `--out DIR_OR_FILE`, `--language {en,fr}`, `--force`, `--scorm12`, `--json` |

À quoi s'attendre :

- `passages` télécharge une URL une seule fois ; un PDF doit avoir une couche texte.
- `check` refuse une citation qui n'est pas une sous-chaîne exacte de son passage : corrigez le
  brouillon, jamais la source. Chaque constat porte un niveau, un code et, le cas échéant, la scène
  et la citation.
- `bundle` écrit un squelette et affiche le nombre de gabarits restants (textes `TODO:` à remplir).
  `--self-study` renseigne `metadata.authoring` et, sans `--validated-by`, marque la leçon
  « SELF-STUDY — not teacher-validated ».
- `approve` refuse un bundle d'autoformation, un gabarit restant ou une erreur de relecture. Il
  renseigne `validated_by` et `validated_at`, normalise le fichier et écrit `approval.json` à côté du
  bundle, lié à l'empreinte SHA-256 de ses octets finaux. Il affiche un résumé (relecteur et heure,
  voix que les apprenants liront sur chaque écran, `learners read on every screen: « Leçon validée par <NAME> » / "validated by <NAME>"`, SHA-256, nombre d'erreurs et
  d'avertissements, rappel qu'une modification rend l'approbation périmée), puis le chemin
  d'`approval.json` en dernière ligne. Un nom qui contient `@` ajoute `note: this is an e-mail address; learners will see it — prefer a name (--validated-by "Prénom Nom")` ; il n'est pas refusé. Il écrit aussi le reçu de relecture
  `reviews/<date>-<sha>.json` à côté du bundle (un élément par scène : empreinte, conséquence,
  ouverte ou non, et éventuellement l'avis de l'enseignant). `--opened` nomme les scènes lues et
  `--verdict ID=ok|to_fix` enregistre le jugement ; un identifiant ou une valeur inconnus sont refusés
  avant toute écriture. `approve` refuse aussi un avis `to_fix` : utilisez plutôt
  `receipt --decision returned`. Quand au moins un avis est fourni, le résumé compte les éléments
  `ok` et `to_fix`. La commande signale aussi les scènes `grading` non ouvertes. Un reçu n'est jamais écrasé : les mêmes
  octets décidés deux fois le même jour sont refusés.
  Chaque reçu ajoute aussi un événement `review_receipt` à `reviews/telemetry.jsonl`, à côté de lui,
  sous l'étiquette de rôle `reviewer`.
- `receipt --decision returned` sert à l'enseignant qui renvoie une leçon (le tableau de bord
  enseignant compose cette commande) : il n'écrit que le reçu, lié aux octets actuels, sans
  `approval.json` ni réécriture. `--decision approved` est refusé : utilisez `approve`.
- `pack` écrit un fichier à partir d'une leçon approuvée : `<bundle_id>.studium.zip` (`<nom>.studium.zip` pour une leçon créée par l'assistant puis approuvée par un enseignant dans VS Code, dont l'identifiant est `self-study-<nom>`), voir [Partager une leçon par votre plateforme de cours](../teach/share-through-your-course-platform.fr.md). `--scorm12` écrit aussi `<bundle_id>.scorm12.zip` à côté, un paquet SCORM 1.2 (un manifeste, une page, un petit script et le `.studium.zip` octet pour octet) à ajouter à une plateforme de cours comme une seule activité ; un refus n'écrit aucun des deux fichiers, et `--json` donne alors le chemin du paquet sous `scorm12`. Le paquet indique seulement à la plateforme que sa page a été ouverte (« terminé ») : ni note, ni temps, ni réponses, ni nom d'étudiant. Voir [Ou donner un paquet SCORM](../teach/share-through-your-course-platform.fr.md#ou-donner-un-paquet-scorm).
- `--lang` choisit la langue de ce qu'affichent `approve` et `receipt` : les lignes de résumé
  ci-dessus et leurs refus. Sans cette option, `STUDIUM_LANG` décide s'il vaut `fr` ou `en`, sinon
  le préfixe de `LC_ALL` ou de `LANG` (`fr_…` donne le français), sinon l'anglais. Les lignes citées
  ci-dessus sont les lignes anglaises ; avec `--lang fr`, `approve` commence par
  `Approuvée par <NAME> le <TIME>`, la voix devient `Les apprenants liront sur chaque écran : « Leçon validée par <NAME> » / “validated by <NAME>”`,
  la note sur une adresse électronique `note : c’est une adresse électronique ; les apprenants la verront — préférez un nom (--validated-by "Prénom Nom")`
  et un refus commence par `erreur :`. Les fichiers enregistrés (`lesson.json`, `approval.json`, le
  reçu) sont les mêmes octets dans les deux langues. Le tableau de bord enseignant ajoute
  `--lang fr` aux commandes qu'il compose sur sa page française. `passages`, `prepare`, `check` et
  `bundle` n'affichent que de l'anglais.

Code de sortie : `0` succès, `1` constats bloquants (ou citation introuvable), `2` erreur d'usage ou
de paquet. Avec `--json`, `check` affiche `{ok, findings, output, summary}`.

Les tutoriels [Autoformation à partir de références](../tutorials/self-study-from-references.fr.md)
et [De la littérature à un cours](../tutorials/literature-to-course.fr.md) déroulent un exemple
complet.

## bundle_lint.mjs

[tools/bundle_lint.mjs](../../tools/bundle_lint.mjs) vérifie ce que le schéma ne peut pas vérifier :
un seul choix correct par quiz, les gabarits `TODO` non remplis, les types de supports et les
relations de graphe connus, et qui détient la clé de réponse dans une leçon d'autoformation. Il ne
demande que Node.

```bash
node tools/bundle_lint.mjs                              # chaque lesson.json sous fixtures/
node tools/bundle_lint.mjs --root chemin/vers/bundles   # chaque lesson.json jusqu'à deux niveaux
node tools/bundle_lint.mjs chemin/vers/lesson.json      # les fichiers donnés
bash tools/bundle_lint.test.sh                          # les tests de contrat du linter
```

Chaque constat tient sur une ligne : `NIVEAU  fichier  code  message`, avec `ERROR`, `WARN` ou
`INFO`. Code de sortie `1` s'il y a au moins une `ERROR`, `0` sinon.

## bundle_validate.ts

[tools/bundle_validate.ts](../../tools/bundle_validate.ts) analyse chaque fichier avec le
[schéma du bundle de leçon](lesson-bundle.fr.md). C'est du TypeScript, lancé par le tsx de
l'espace de travail.

```bash
node_modules/.pnpm/node_modules/.bin/tsx tools/bundle_validate.ts chemin/vers/lesson.json [...]
```

Il affiche `OK <fichier>: N scenes` ou `FAIL <fichier>: <problèmes>` et sort avec `1` si un fichier
échoue.

## class_report.py

[tools/class_report.py](../../tools/class_report.py) donne à l'enseignant des chiffres de classe à
partir de la télémétrie consentie : concepts à reprendre, regroupements d'indices et d'erreurs de
calibration, achèvement. Il n'affiche jamais de ligne par apprenant ni de pseudonyme.

```bash
.venv/bin/python tools/class_report.py <dossier_run_ou_collecteur> [--min-learners 5] [--out DIR] [--bundle lesson.json]
```

| Option | Sens |
|---|---|
| `run_dir` | Dossier des flux de télémétrie par apprenant (`telemetry.jsonl`). |
| `--min-learners` | Seuil en apprenants distincts (5 par défaut), appliqué à chaque chiffre sur les apprenants dont il est calculé : les chiffres calculés sur moins d'apprenants sont tus. |
| `--out DIR` | Écrit aussi `class_report.md` et `class_report.json`. |
| `--bundle` | La leçon (un `lesson.json`, un dossier de leçon ou un bundle `.zip`), quand le dossier de télémétrie n'en contient pas (organisation durable de MCP). Sans elle, les lignes de concepts portent les identifiants de scène, et une ligne sur stderr le dit. |

Il suit les règles de l'outil MCP : la réussite ne compte que les réponses notées par une clé ou un
juge (un score par mots-clés est une tentative), la calibration n'utilise que les réponses que les
apprenants ont accompagnées d'une confiance (`null` s'il n'y en a aucune), et un temps manquant ne
compte pas comme zéro. Dans le Markdown, « withheld (fewer than k) » signale un chiffre sous le seuil
et « not measured » un chiffre auquel personne n'a contribué ; chaque ligne de concept du JSON porte
`n_measured` et `withheld_figures`, les noms des chiffres que le seuil a retenus.

Le seuil freine l'identification d'un individu ; ce n'est pas une garantie d'anonymat, puisqu'un
enseignant connaît sa classe. L'outil MCP `class_report` offre le même rapport avec un seuil qui ne
peut pas être abaissé (voir [Suivre une classe](../teach/follow-a-class.fr.md)).

## interaction_report.py

[tools/interaction_report.py](../../tools/interaction_report.py) décrit comment une classe a utilisé
l'interface à deux voies, à partir des événements d'interaction de la télémétrie consentie : la part
des actes réglés sans modèle, le délai des verdicts (95e centile), l'issue des propositions par
type (un type d'au moins 30 issues et de moins de 20 % d'acceptations est signalé), l'aide utilisée
par échelon et par scène, les contestations, les reprises et les scènes montrées deux fois après
elles, et les accusés de relecture. Il ne mesure pas l'apprentissage (c'est le rôle de
`class_report.py`).

```bash
.venv/bin/python tools/interaction_report.py <dossier_run> [--min-learners 5] [--out DIR] [--json]
.venv/bin/python tools/interaction_report.py <telemetry.jsonl> --single-stream
```

Il lit chaque `telemetry.jsonl` du dossier, refuse un flux sans événement `consent_granted` (compté
dans `refused_streams`), et tait le rapport entier sous le seuil de cinq apprenants distincts, ainsi
que chaque chiffre, type de proposition et scène calculés sur moins d'apprenants. `--min-learners`
peut relever le seuil, pas l'abaisser. `--out DIR` écrit `interaction_report.md` et
`interaction_report.json`. `--single-stream` lit un seul fichier sans seuil et ne sert qu'aux
apprenants synthétiques des bancs d'essai : le rapport précise alors que ses chiffres sont ceux
d'un seul apprenant.

## pytest_all.py

[tools/pytest_all.py](../../tools/pytest_all.py) lance toutes les suites de tests Python du dépôt,
un processus pytest par suite, et échoue si un fichier de test n'est atteint par aucune suite.

```bash
.venv/bin/python tools/pytest_all.py              # toutes les suites
.venv/bin/python tools/pytest_all.py -- -x -q     # les arguments suivants vont à chaque pytest
```

Il se termine par `N suites, M failing` et sort avec `1` si une suite échoue ou si un fichier de
test n'est pas couvert. `--root DIR` le dirige vers un autre checkout. Les autres commandes de test
sont dans [Tests](../develop/testing.fr.md).

## studium-mcp import

La seule commande de cette page qui ne se lance pas depuis le dépôt : `studium-mcp` vient de npm et n'a besoin que de Node.js 20 ou plus récent. `import` met dans votre bibliothèque un fichier de leçon qu'un enseignant a empaqueté (`<bundle_id>.studium.zip`, voir [Partager une leçon par votre plateforme de cours](../teach/share-through-your-course-platform.fr.md)), puis `play` le joue ([Jouer une leçon dans votre navigateur](../start/browser.fr.md#jouer-une-leçon-venue-dune-page-de-cours)).

```bash
npx -y studium-mcp import <fichier> [--yes] [--replace]
npx -y studium-mcp import --help
```

| Option | Effet |
|---|---|
| `fichier` | le fichier de leçon que vous avez téléchargé |
| `--yes` | ne pas demander : importer après avoir montré ce que contient le fichier ; nécessaire quand l'entrée standard n'est pas un terminal |
| `--replace` | remplacer une leçon différente qui a le même identifiant (`bundle_id`) dans votre bibliothèque |

À quoi s'attendre :

- Le fichier est d'abord vérifié et rien n'est écrit. La commande affiche le titre, le nombre d'étapes, l'approbation que le fichier enregistre (un enregistrement, pas une signature ; ou qu'aucune n'est enregistrée ; ou que la leçon a changé depuis son approbation), les 12 premiers caractères de l'empreinte de la leçon, le nombre de fichiers de l'archive qu'elle ignore quand il y en a, et le dossier de la bibliothèque où elle écrira. Elle demande ensuite `[y/N]`.
- Sans terminal sur l'entrée standard et sans `--yes`, elle n'écrit rien et le dit.
- Le résultat tient en une ligne : installée, déjà dans votre bibliothèque (rien n'a changé), ou mise à jour (l'enregistrement d'approbation ou les figures ont été mis à jour), puis `To play it: studium-mcp play`.
- En cas de conflit, elle dit ce que remplacer fait : les fichiers de l'ancienne version sont supprimés, votre progression est conservée parce qu'elle est enregistrée sous l'identifiant de la leçon, et les contributions de la classe du dossier `community/` sont conservées quand le dossier en a. Elle n'écrit rien sans `--replace`, puis redemande sauf avec `--yes`.
- Chaque refus du fichier tient en une ligne qui dit quoi faire. La commande n'affiche que de l'anglais, comme `play`. Le fichier est lu sur votre ordinateur ; aucun appel réseau n'est fait.
- La bibliothèque est `<STUDIUM_HOME>/library` (`~/.studium/library` par défaut), le dossier que lit `play` : voir [Configuration](configuration.fr.md).

Code de sortie : `0` importée ou déjà présente, `1` rien n'a été importé (refusée, déclinée ou personne à qui demander), `2` une erreur d'usage.

## studium-mcp moodle

Connecte Studium à votre propre compte Moodle pour que votre assistant puisse lire vos cours. Sans le plugin Studium sur le site, il ne fait que lire ; avec lui, votre assistant peut aussi publier une leçon et son test dans vos cours, masqués ([Publier une leçon et son test dans votre cours Moodle](../teach/publish-to-moodle.fr.md)). Comme `import`, il n'a besoin que de Node.js 20 ou plus récent. Le parcours complet, avec ce que Moodle voit et la façon de révoquer la clé, est dans [Connecter Studium à votre site Moodle](../teach/connect-a-moodle-site.fr.md).

```bash
npx -y studium-mcp moodle connect <site> [--no-browser] [--mobile]   # il faut un terminal ; --no-browser affiche l'adresse à ouvrir
npx -y studium-mcp moodle status [<site>] [--check]       # --check demande à chaque site si la clé fonctionne encore
npx -y studium-mcp moodle disconnect <site>               # supprime la copie de la clé ; sur une connexion par le plugin, révoque d'abord cette clé chez Moodle
```

`<site>` est `https://…`, ou `http://` pour `127.0.0.1` seulement. Sur un site qui a le plugin Studium, `connect` ouvre la page du plugin dans votre navigateur, affiche un code à comparer à celui de la page, et attend votre confirmation dix minutes au plus : rien n'est collé et la clé n'est dans aucune adresse. `--mobile` utilise à la place la connexion mobile de Moodle (lecture seule), même sur un tel site ; sans le plugin, c'est la seule voie, et elle vous demande de coller un lien à une invite masquée. Les deux demandent un terminal : `connect` refuse sans. La clé est enregistrée dans `<STUDIUM_HOME>/moodle/` (lisible par vous seul), jamais affichée, et valable 12 semaines par défaut. Par la connexion mobile, c'est la même que celle de votre application Moodle, et seul Moodle peut la révoquer ; par le plugin, c'est une clé du service propre du plugin, et `disconnect` la révoque chez Moodle, cette clé seule. `status` indique la voie d'un site qui passe par le plugin. La commande n'écrit qu'en anglais et n'appelle que le site que vous nommez. Code de sortie : `0` fait, `1` rien n'a été fait ou un `--check` a échoué, `2` une erreur d'usage.
