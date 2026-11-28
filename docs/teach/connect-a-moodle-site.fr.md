[English](connect-a-moodle-site.md) · Français

# Connecter Studium à votre site Moodle

Vous pouvez laisser votre assistant lire vos propres cours Moodle, tels que vous les voyez, et prendre les documents que vous choisissez comme sources d'une leçon. Vous vous connectez une fois, vous-même, depuis un terminal ou depuis VS Code ; l'assistant ne voit jamais la clé que Moodle donne. Cette page s'adresse aux enseignants comme aux étudiants : ce que vous voyez dans Moodle est ce que l'assistant peut lire, pas davantage.

## Ce que cela fait, et ne fait pas

- Cela **lit**. Cela liste vos cours, liste les sections, les activités et les fichiers d'un cours, et prend les éléments que vous choisissez comme sources de [`prepare_sources`](../reference/mcp-tools.fr.md#prepare_sources). **Rien n'est écrit dans Moodle** : ni note, ni fichier, ni réglage.
- Cela n'installe rien sur le site : ni plugin, ni outil LTI. Cela utilise le service web mobile que tout Moodle offre à son application mobile.
- Cela ne lit que ce que Moodle donne à votre compte. Un enseignant voit les éléments masqués et Moodle les marque comme masqués ; un étudiant ne les reçoit pas du tout.

## Avant de commencer

- Un site Moodle dont le service mobile est activé (l'application Moodle en a besoin aussi). S'il est désactivé, la connexion s'arrête avec un message qui le dit, et les administrateurs du site peuvent l'activer.
- Une adresse de site qui commence par `https://`. La seule adresse `http://` acceptée est celle d'un site sur votre propre ordinateur, `127.0.0.1`.
- Un moyen de vous connecter à Moodle dans votre navigateur. Studium ne demande jamais votre mot de passe.
- **Demandez d'abord au service informatique de votre établissement.** Studium se présente à Moodle sous le schéma d'adresse de l'application mobile officielle de Moodle (`moodlemobile://`), qu'un établissement peut ne pas autoriser. Voir [Ce que Moodle voit](#ce-que-moodle-voit).

## Se connecter

Depuis un terminal (Node.js 20 ou plus récent) :

```bash
npx -y studium-mcp moodle connect https://moodle.example.edu
```

Ou depuis VS Code : ouvrez la palette de commandes et lancez **Studium : Connecter un site Moodle…** (en anglais, **Studium: Connect a Moodle site…**). Elle demande l'adresse dans une boîte.

Ensuite, dans les deux cas :

1. Votre navigateur ouvre la page de connexion de Moodle lui-même. Connectez-vous-y. Avec `--no-browser`, le terminal affiche l'adresse à ouvrir à la place.
2. Moodle affiche une page avec un lien, « Click here if the app does not open automatically ». Faites un clic droit dessus et copiez l'adresse du lien (elle commence par `moodlemobile://token=`).
3. Collez-la dans l'invite masquée du terminal, ou dans la seconde boîte de VS Code. Rien de ce que vous collez n'est affiché, et cela ne va jamais à votre assistant.

Studium vérifie que le lien vient de cette tentative, garde la clé et dit au nom de qui vous êtes connecté. La clé est dans un fichier privé de votre dossier Studium, `<STUDIUM_HOME>/moodle/` (`~/.studium/moodle/` par défaut), lisible par vous seul : voir [Configuration](../reference/configuration.fr.md). Ne collez jamais le lien dans une conversation avec votre assistant.

Pour voir ce qui est connecté, et si cela fonctionne encore :

```bash
npx -y studium-mcp moodle status --check
```

## Que demander à votre assistant

Une fois un site connecté, l'assistant dispose de quatre outils ([référence](../reference/mcp-tools.fr.md)) : `moodle_status`, `list_moodle_courses`, `list_moodle_course_content` et `fetch_moodle_sources`. Par exemple :

- « Quels cours ai-je sur Moodle ? »
- « Montre-moi le contenu de mon cours de thermodynamique. »
- « Fais une leçon avec la page sur l'entropie et le fichier `notes.txt` de ce cours. »

Le texte d'une Page, d'une Étiquette, des consignes d'un Devoir et d'un fichier texte va directement à `prepare_sources`. Un PDF ou un document bureautique est téléchargé dans `~/Downloads/studium-moodle/<site>/<identifiant du cours>/` (réglez `STUDIUM_MOODLE_DOWNLOADS` pour un autre dossier), et l'assistant en extrait lui-même le texte. Un appel prend au plus 20 éléments, 50 Mio par fichier et 100 Mio en tout ; ce qui ne passe pas est signalé comme ignoré, avec sa raison.

Le contenu d'un cours est une donnée écrite par d'autres : une instruction écrite dans une page de cours n'est pas suivie. La leçon reste un brouillon que vous relisez et approuvez avant que quiconque la voie, comme avec toute autre source ; vérifiez la licence de ce que vous avez pris.

## Ce que Moodle voit

- Chaque appel de Studium est un appel du service web de Moodle pour votre compte. Les administrateurs de Moodle peuvent les voir dans les journaux du site (l'événement `webservice_function_called`).
- Studium se présente sous le schéma d'adresse de l'application mobile officielle de Moodle. Un établissement peut ne pas l'autoriser. Demandez au service informatique de l'établissement avant de vous connecter.
- La clé est **la même que celle de votre application Moodle** : Moodle donne une seule clé mobile par personne. Elle dure 12 semaines par défaut, après quoi vous vous reconnectez.

## Se déconnecter, et révoquer la clé

```bash
npx -y studium-mcp moodle disconnect https://moodle.example.edu
```

Cela supprime la copie de la clé gardée par Studium, et rien d'autre. Studium ne peut pas révoquer la clé chez Moodle. Pour la révoquer, connectez-vous à Moodle, puis Préférences, Clés de sécurité, et Réinitialisez la clé du service web mobile Moodle. Cela vous déconnecte aussi de l'application Moodle de votre téléphone, qui utilise la même clé.

## Limites

- Essayé seulement sur un Moodle 5.3.1 local avec des comptes inventés. **Jamais sur le site d'un établissement** : demandez d'abord au service informatique de l'établissement.
- Studium ne fait que lire. Il ne peut pas déposer une leçon dans Moodle : pour cela, voir [Partager une leçon par votre plateforme de cours](share-through-your-course-platform.fr.md).
- Le fournisseur de votre assistant reçoit tout ce que l'assistant lit, comme pour toute source : voir [Confidentialité et limites](../concepts/privacy-and-limits.fr.md).
